import { inject, Injectable } from '@angular/core';
import {
  catchError,
  concatMap,
  delay,
  forkJoin,
  from,
  map,
  Observable,
  of,
  switchMap,
  throwError,
  toArray,
} from 'rxjs';
import {
  Address,
  ConditionCheck,
  Delivery,
  DeliverySize,
  DeliveryStatus,
  Order,
  Rental,
  User,
} from '../models';
import { nowIso } from '../utils/date.utils';
import {
  appendHistory,
  assertDeliveryTransition,
  buildPickup,
  commonCompanyIds,
  feeDifference,
  isEligibleWorker,
  isAcceptExpired,
  maxSize,
  zoneFee,
} from '../utils/delivery.utils';
import { roundMoney } from '../utils/money.utils';
import { customerLink, FlowError, ownerLink } from '../utils/request.utils';
import {
  BaseApiService,
  DeliveriesApiService,
  OrdersApiService,
  ProductsApiService,
  RentalsApiService,
  UsersApiService,
} from './api';
import { ApiOptions } from './api/base-api.service';
import { NotificationService } from './notification.service';
import { FAKE_PAYMENT_DELAY_MS, PaymentService } from './payment.service';
import { RequestFlowService } from './request-flow.service';

/** ما يُسجّله العامل عند التسليم. فحص الحالة والتوقيع للتأجير فقط. */
export interface DeliveryProof {
  companySignature?: string;
  conditionCheckOut?: ConditionCheck;
  setupDone: boolean;
  /** صورة إثبات التسليم (إلزامية) والتركيب (إلزامية إن طُلب)، تُلتقط بالكاميرا مباشرة. */
  proofPhoto: string;
  setupPhoto?: string;
  note?: string;
}

type DeliveredRequest = Order | Rental;

/** ما تحتاجه شاشات التوصيل لعرض مهمة: الأطراف والعنوان والبنود. */
export interface DeliveryDetails {
  owner?: User;
  customer?: User;
  worker?: User;
  address?: Address;
  /** أسماء البنود مع الكميات. */
  items: string[];
}

/**
 * دورة التوصيل بعد الدفع: قبول شركة التوصيل أو رفضها، تعيين العامل، الاستلام، الطريق، التسليم.
 * التسليم يُحدّث الطلب (Delivered) عبر RequestFlowService، فلا تُكتب حالة الطلب هنا مباشرة.
 * الرفض: يختار العميل شركة بديلة خلال RESELECT_HOURS، وإلا يُلغى الطلب ويُسترد المبلغ كله.
 */
@Injectable({ providedIn: 'root' })
export class DeliveryService {
  private readonly api = inject(DeliveriesApiService);
  private readonly usersApi = inject(UsersApiService);
  private readonly ordersApi = inject(OrdersApiService);
  private readonly rentalsApi = inject(RentalsApiService);
  private readonly productsApi = inject(ProductsApiService);
  private readonly notifications = inject(NotificationService);
  private readonly payments = inject(PaymentService);
  private readonly flow = inject(RequestFlowService);

  /** شركات التوصيل المعتمدة (للاختيار عند الطلب وفي نموذج المنتج). */
  companies(): Observable<User[]> {
    return this.usersApi
      .getAll({ role: 'DeliveryCompany' })
      .pipe(map((list) => list.filter((u) => u.status === 'Approved')));
  }

  // ---------- القوائم (مع إلغاء كسول لمهلة القبول) ----------

  /** المهام التي وصلت الشركة: المعروضة عليها (لم يقبلها أحد) وما قبلته هي. */
  // options: silentContext() للتحديث الدوري في الخلفية، فلا يظهر خطأ شبكة عابر كل مرة.
  forCompany(companyId: string, options: ApiOptions = {}): Observable<Delivery[]> {
    return this.load(
      {},
      (d) =>
        d.deliveryCompanyId
          ? d.deliveryCompanyId === companyId
          : d.candidateIds?.includes(companyId),
      options,
    );
  }

  forWorker(workerId: string, options: ApiOptions = {}): Observable<Delivery[]> {
    return this.load({ workerId }, undefined, options);
  }

  forCustomer(customerId: string, options: ApiOptions = {}): Observable<Delivery[]> {
    return this.load({ customerId }, undefined, options);
  }

  forOwner(ownerId: string, options: ApiOptions = {}): Observable<Delivery[]> {
    return this.load({ ownerId }, undefined, options);
  }

  private load(
    query: Record<string, string>,
    keep: (d: Delivery) => boolean = () => true,
    options: ApiOptions = {},
  ): Observable<Delivery[]> {
    return this.api.getAll(query, options).pipe(
      map((list) => list.filter(keep)),
      map((list) => [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt))),
      switchMap((list) => this.cancelExpired(list)),
    );
  }

  /** تفاصيل المهام للعرض: يجلب الأطراف والطلبات مرة واحدة لكل معرّف. غير المتاح يُترك فارغاً. */
  details(list: Delivery[]): Observable<Map<string, DeliveryDetails>> {
    if (!list.length) return of(new Map());
    const userIds = [
      ...new Set(list.flatMap((d) => [d.ownerId, d.customerId, d.workerId ?? ''].filter(Boolean))),
    ];
    const users$ = forkJoin(
      userIds.map((id) =>
        this.usersApi.getById(id).pipe(catchError(() => of(null as User | null))),
      ),
    );
    const items$ = forkJoin(
      list.map((d) =>
        this.requestsOf(d).pipe(
          switchMap((requests) =>
            d.kind === 'order'
              ? of(
                  requests.flatMap((r) =>
                    (r as Order).items.map((i) => `${i.name} × ${i.quantity}`),
                  ),
                )
              : forkJoin(
                  requests.map((r) =>
                    this.productsApi
                      .getById((r as Rental).productId)
                      .pipe(map((p) => `${p.name} × ${(r as Rental).quantity}`)),
                  ),
                ),
          ),
          catchError(() => of([] as string[])),
        ),
      ),
    );
    return forkJoin({ users: users$, items: items$ }).pipe(
      map(({ users, items }) => {
        const byId = new Map(users.filter((u): u is User => !!u).map((u) => [u.id, u]));
        return new Map(
          list.map((d, i) => {
            const customer = byId.get(d.customerId);
            return [
              d.id,
              {
                owner: byId.get(d.ownerId),
                customer,
                worker: d.workerId ? byId.get(d.workerId) : undefined,
                address: customer?.addresses?.find((a) => a.id === d.addressId),
                items: items[i],
              } satisfies DeliveryDetails,
            ];
          }),
        );
      }),
    );
  }

  // ---------- شركة التوصيل ----------

  /**
   * أول شركة توصيل تقبل تأخذ المهمة وتختفي عن الباقين (MockAPI بلا قفل، فنعيد القراءة بعد الكتابة).
   * رسم الشركة القابلة هو رسم منطقتها: إن كان أقل مما دفعه العميل يُرد له الفرق.
   * بعدها تُبثّ لعمال الشركة الصالحين، وأول عامل يقبل تُسند إليه.
   */
  accept(id: string, companyId: string): Observable<Delivery> {
    return forkJoin({ d: this.api.getById(id), company: this.usersApi.getById(companyId) }).pipe(
      switchMap(({ d, company }) => {
        if (d.status !== 'Requested' || d.deliveryCompanyId) {
          return throwError(() => new FlowError('ALREADY_TAKEN'));
        }
        if (
          company.role !== 'DeliveryCompany' ||
          company.status !== 'Approved' ||
          !d.candidateIds.includes(companyId)
        ) {
          return throwError(() => new FlowError('NOT_ALLOWED'));
        }
        const fee =
          d.purpose === 'delivery' ? zoneFee(company.business?.deliveryZones, d.city) : d.fee;
        if (fee === null) return throwError(() => new FlowError('DELIVERY_NOT_ALLOWED'));
        return forkJoin({ size: this.sizeOf(d), requests: this.requestsOf(d) }).pipe(
          map(({ size, requests }) => ({ d, fee, size, requests })),
        );
      }),
      switchMap(({ d, fee, size, requests }) => {
        const diff = d.purpose === 'delivery' ? feeDifference(d.fee, fee) : 0;
        const body: Partial<Delivery> = {
          status: 'Accepted',
          deliveryCompanyId: companyId,
          requiredSize: size,
          fee,
          ...(diff !== 0 ? { feeAdjustment: roundMoney((d.feeAdjustment ?? 0) + diff) } : {}),
        };
        return this.api
          .patch(id, body, (cur) => {
            if (cur.status !== 'Requested' || cur.deliveryCompanyId) {
              throw new FlowError('ALREADY_TAKEN');
            }
            body.history = appendHistory(cur, 'Accepted');
          })
          .pipe(
            switchMap(() => this.api.getById(id)),
            switchMap((cur) =>
              cur.deliveryCompanyId === companyId
                ? of(cur)
                : throwError(() => new FlowError('ALREADY_TAKEN')),
            ),
            switchMap((cur) =>
              cur.purpose === 'delivery'
                ? this.applyNewFee(cur, requests, companyId, fee, diff).pipe(map(() => cur))
                : of(cur),
            ),
            switchMap((cur) =>
              diff < 0
                ? this.notifications
                    .send(cur.customerId, 'RefundIssued', customerLink(cur.kind), {
                      id: cur.requestIds[0],
                      amount: String(-diff),
                    })
                    .pipe(map(() => cur))
                : of(cur),
            ),
          );
      }),
      // قبول الاستلام (الإرجاع) لا يخص العميل: يُبثّ للعمال مباشرة.
      switchMap((d) =>
        d.purpose === 'delivery' ? this.notifyCustomer(d, 'DeliveryAccepted') : of(d),
      ),
      switchMap((d) => this.broadcast(d)),
    );
  }

  // ---------- العامل ----------

  /** المهام المتاحة للعامل: مقبولة من شركته، بلا عامل، ومركبته تكفي حجمها. */
  available(worker: User, options: ApiOptions = {}): Observable<Delivery[]> {
    const companyId = worker.worker?.deliveryCompanyId;
    if (!companyId || !worker.worker?.active) return of([]);
    return this.api
      .getAll({ deliveryCompanyId: companyId }, options)
      .pipe(
        map((list) =>
          list
            .filter((d) => d.status === 'Accepted' && !d.workerId && isEligibleWorker(worker, d))
            .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
        ),
      );
  }

  /**
   * أول عامل يقبل تُسند إليه المهمة. MockAPI بلا قفل، فبعد الكتابة نعيد القراءة
   * ونتأكد أن العامل المسجَّل هو أنا، وإلا فقد سبقني غيري.
   */
  claim(id: string, worker: User): Observable<Delivery> {
    const changes: Partial<Delivery> = {};
    return this.api
      .patch(id, changes, (cur) => {
        if (cur.status !== 'Accepted' || cur.workerId) throw new FlowError('ALREADY_TAKEN');
        if (!isEligibleWorker(worker, cur)) throw new FlowError('VEHICLE_TOO_SMALL');
        Object.assign(changes, {
          status: 'Assigned' as const,
          workerId: worker.id,
          history: appendHistory(cur, 'Assigned'),
        });
      })
      .pipe(
        switchMap(() => this.api.getById(id)),
        switchMap((d) => {
          if (d.workerId !== worker.id) return throwError(() => new FlowError('ALREADY_TAKEN'));
          return this.notifyCustomer(d, 'DeliveryAssigned', { result: 'claimed' });
        }),
      );
  }

  pickUp(id: string, workerId: string): Observable<Delivery> {
    return this.stepByWorker(id, 'PickedUp', workerId).pipe(
      switchMap((d) =>
        d.purpose === 'delivery'
          ? this.notifyCustomer(d, 'DeliveryPickedUp', { result: 'fromOwner' })
          : of(d),
      ),
    );
  }

  startRoute(id: string, workerId: string): Observable<Delivery> {
    return this.stepByWorker(id, 'OnTheWay', workerId);
  }

  /**
   * التسليم. delivery: يُحدّث الطلبات إلى Delivered (مع توقيع وفحص التأجير، واستلام النقد للدفع عند الاستلام).
   * pickup: يُسلَّم الإرجاع لصاحب المنتج، ويتابع هو الفحص وتسوية التأمين كالمعتاد.
   */
  complete(id: string, workerId: string, proof: DeliveryProof): Observable<Delivery> {
    return this.api.getById(id).pipe(
      switchMap((d) => {
        if (d.workerId !== workerId) return throwError(() => new FlowError('NOT_ALLOWED'));
        assertDeliveryTransition(d.status, 'Delivered');
        if (d.setupRequired && d.purpose === 'delivery' && !proof.setupDone) {
          return throwError(() => new FlowError('SETUP_REQUIRED'));
        }
        const needsSetupPhoto = d.setupRequired && d.purpose === 'delivery';
        if (!proof.proofPhoto || (needsSetupPhoto && !proof.setupPhoto)) {
          return throwError(() => new FlowError('PROOF_REQUIRED'));
        }
        // طلب سُلِّم في محاولة سابقة انقطعت قبل إغلاق المهمة: لا نعيد تسليمه، ونكمل الإغلاق.
        const hand$ =
          d.purpose === 'delivery'
            ? this.requestsOf(d).pipe(
                map((reqs) => reqs.filter((r) => r.status !== 'Delivered').map((r) => r.id)),
                switchMap((ids) => from(ids)),
                concatMap((rid) =>
                  this.flow.markDelivered(
                    d.kind,
                    rid,
                    d.kind === 'rental'
                      ? {
                          companySignature: proof.companySignature ?? '',
                          conditionCheckOut: proof.conditionCheckOut ?? { notes: '', images: [] },
                        }
                      : undefined,
                  ),
                ),
                toArray(),
              )
            : of([]);
        return hand$.pipe(map(() => d));
      }),
      switchMap(() => {
        const body: Partial<Delivery> = {
          status: 'Delivered',
          deliveredAt: nowIso(),
          setupDone: proof.setupDone,
          proofPhoto: proof.proofPhoto,
          ...(proof.setupPhoto ? { setupPhoto: proof.setupPhoto } : {}),
          ...(proof.note?.trim() ? { note: proof.note.trim() } : {}),
        };
        return this.api.patch(id, body, (cur) => {
          assertDeliveryTransition(cur.status, 'Delivered');
          body.history = appendHistory(cur, 'Delivered');
        });
      }),
      switchMap((d) =>
        d.purpose === 'pickup'
          ? this.notifications
              .send(d.ownerId, 'DeliveryPickedUp', ownerLink(d.kind), {
                id: d.requestIds[0],
                result: 'toOwner',
              })
              .pipe(map(() => d))
          : of(d),
      ),
    );
  }

  // ---------- صاحب المنتج ----------

  /** طلب استلام الإرجاع: لنفس شركة التوصيل، ولطلبات تأجير مُسلَّمة فقط. */
  requestPickup(deliveryId: string, ownerId: string): Observable<Delivery> {
    return this.api.getById(deliveryId).pipe(
      switchMap((d) => {
        if (d.ownerId !== ownerId) return throwError(() => new FlowError('NOT_ALLOWED'));
        if (d.purpose !== 'delivery' || d.kind !== 'rental' || d.status !== 'Delivered') {
          return throwError(() => new FlowError('INVALID_DELIVERY'));
        }
        return forkJoin({
          open: this.api.getAll({ ownerId }),
          requests: this.requestsOf(d),
        }).pipe(
          switchMap(({ open, requests }) => {
            const returnable = requests.every(
              (r) => r.status === 'Delivered' || r.status === 'EarlyReturnRequested',
            );
            const exists = open.some(
              (x) =>
                x.purpose === 'pickup' &&
                x.status !== 'Cancelled' &&
                x.requestIds.some((rid) => d.requestIds.includes(rid)),
            );
            if (!returnable || exists) return throwError(() => new FlowError('INVALID_DELIVERY'));
            return this.api.create(buildPickup(d));
          }),
        );
      }),
      switchMap((p) =>
        this.notifications
          .send(p.deliveryCompanyId!, 'DeliveryRequested', '/delivery/requests', {
            id: p.id,
            result: 'pickup',
          })
          .pipe(map(() => p)),
      ),
    );
  }

  // ---------- داخلي ----------

  private stepByWorker(id: string, to: DeliveryStatus, workerId: string): Observable<Delivery> {
    const body: Partial<Delivery> = { status: to };
    return this.api.patch(id, body, (cur) => {
      if (cur.workerId !== workerId) throw new FlowError('NOT_ALLOWED');
      assertDeliveryTransition(cur.status, to);
      body.history = appendHistory(cur, to);
    });
  }

  /** أكبر حجم بين منتجات المهمة (طلبات الشراء من بنودها، والتأجير من منتجه). */
  private sizeOf(d: Delivery): Observable<DeliverySize> {
    if (d.requiredSize) return of(d.requiredSize);
    return this.requestsOf(d).pipe(
      switchMap((requests) =>
        forkJoin(
          requests.flatMap((r) =>
            d.kind === 'order'
              ? (r as Order).items.map((i) => this.productsApi.getById(i.productId))
              : [this.productsApi.getById((r as Rental).productId)],
          ),
        ),
      ),
      map((products) => maxSize(products)),
    );
  }

  /** إشعار كل عمال الشركة الصالحين (مركبتهم تكفي) بمهمة متاحة. */
  private broadcast(d: Delivery): Observable<Delivery> {
    return this.usersApi.getAll({ role: 'DeliveryWorker' }).pipe(
      switchMap((workers) => {
        const eligible = workers.filter((w) => isEligibleWorker(w, d));
        return eligible.length
          ? forkJoin(
              eligible.map((w) =>
                this.notifications.send(w.id, 'DeliveryAvailable', '/worker', {
                  id: d.id,
                  result: d.purpose,
                }),
              ),
            )
          : of([]);
      }),
      map(() => d),
    );
  }

  private requestsOf(d: Delivery): Observable<DeliveredRequest[]> {
    const api = (d.kind === 'order'
      ? this.ordersApi
      : this.rentalsApi) as unknown as BaseApiService<DeliveredRequest>;
    return forkJoin(d.requestIds.map((rid) => api.getById(rid)));
  }

  /** الرسم الجديد على أول طلب (الباقة تحمل الرسم مرة واحدة)، والشركة الجديدة على كل الطلبات. */
  private applyNewFee(
    d: Delivery,
    requests: DeliveredRequest[],
    companyId: string,
    fee: number,
    diff: number,
  ): Observable<unknown> {
    const api = (d.kind === 'order'
      ? this.ordersApi
      : this.rentalsApi) as unknown as BaseApiService<DeliveredRequest>;
    return from(requests).pipe(
      concatMap((r, index) =>
        api.patch(r.id, {
          deliveryCompanyId: companyId,
          ...(index === 0 ? { deliveryFee: fee, totalCost: roundMoney(r.totalCost + diff) } : {}),
        }),
      ),
      toArray(),
    );
  }

  private notifyCustomer(
    d: Delivery,
    type: Parameters<NotificationService['send']>[1],
    params: Record<string, string> = {},
  ): Observable<Delivery> {
    return this.notifications
      .send(d.customerId, type, customerLink(d.kind), { id: d.requestIds[0], ...params })
      .pipe(map(() => d));
  }

  // ---------- الإلغاء الكسول بعد انتهاء مهلة القبول ----------

  private cancelExpired(list: Delivery[]): Observable<Delivery[]> {
    const due = list.filter((d) => isAcceptExpired(d));
    if (!due.length) return of(list);
    return from(due).pipe(
      concatMap((d) => this.cancelWithRefund(d).pipe(catchError(() => of(d)))),
      toArray(),
      map((changed) => list.map((d) => changed.find((c) => c.id === d.id) ?? d)),
    );
  }

  /** يلغي الطلبات المدفوعة ويسترد المبلغ كله ويحرّر الكمية المباعة، ثم يلغي المهمة. */
  private cancelWithRefund(d: Delivery): Observable<Delivery> {
    return this.requestsOf(d).pipe(
      switchMap((requests) =>
        from(requests).pipe(
          concatMap((r) => this.cancelRequest(d, r)),
          toArray(),
        ),
      ),
      switchMap(() => {
        const body: Partial<Delivery> = { status: 'Cancelled' };
        return this.api.patch(d.id, body, (cur) => {
          if (cur.status !== 'Requested') throw new FlowError('INVALID_DELIVERY');
          body.history = appendHistory(cur, 'Cancelled');
        });
      }),
    );
  }

  private cancelRequest(d: Delivery, r: DeliveredRequest): Observable<unknown> {
    const api = (d.kind === 'order'
      ? this.ordersApi
      : this.rentalsApi) as unknown as BaseApiService<DeliveredRequest>;
    const paid = !!r.paidAt;
    return api
      .patch(
        r.id,
        {
          status: 'Cancelled',
          cancelReason: 'noDeliveryCompany',
          ...(paid ? { refundAmount: r.totalCost } : {}),
        },
        (cur) => {
          if (cur.status !== 'Confirmed') throw new FlowError('INVALID_TRANSITION');
        },
      )
      .pipe(
        switchMap((updated) =>
          d.kind === 'order' && paid
            ? this.payments.addSold((updated as Order).items, -1).pipe(map(() => updated))
            : of(updated),
        ),
        switchMap((updated) =>
          forkJoin([
            paid
              ? this.notifications.send(d.customerId, 'RefundIssued', customerLink(d.kind), {
                  id: r.id,
                  amount: String(r.totalCost),
                })
              : of(null),
            this.notifications.send(d.customerId, 'DeliveryCancelled', customerLink(d.kind), {
              id: r.id,
            }),
            this.notifications.send(d.ownerId, 'DeliveryCancelled', ownerLink(d.kind), {
              id: r.id,
            }),
          ]).pipe(map(() => updated)),
        ),
      );
  }
}
