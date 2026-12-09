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
  isReselectExpired,
  maxSize,
  RESELECT_HOURS,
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

  // ---------- القوائم (مع إلغاء كسول لمهلة اختيار البديلة) ----------

  forCompany(companyId: string): Observable<Delivery[]> {
    return this.load({ deliveryCompanyId: companyId });
  }

  forWorker(workerId: string): Observable<Delivery[]> {
    return this.load({ workerId });
  }

  forCustomer(customerId: string): Observable<Delivery[]> {
    return this.load({ customerId });
  }

  forOwner(ownerId: string): Observable<Delivery[]> {
    return this.load({ ownerId });
  }

  private load(query: Record<string, string>): Observable<Delivery[]> {
    return this.api.getAll(query).pipe(
      map((list) => [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt))),
      switchMap((list) => this.cancelExpired(list)),
    );
  }

  /** الشركات المسموحة لرحلة: المشتركة بين كل منتجاتها (لاختيار بديلة بعد الرفض). */
  allowedCompanyIds(d: Delivery): Observable<string[]> {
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
      map((products) => commonCompanyIds(products.map((p) => p.deliveryCompanyIds ?? []))),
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
   * قبول الشركة: يُحدَّد الحجم المطلوب من منتجات المهمة، ثم تُبثّ لعمال الشركة الصالحين.
   * أول عامل يقبل تُسند له (claim) وتختفي عن الباقين.
   */
  accept(id: string, companyId: string): Observable<Delivery> {
    return this.api.getById(id).pipe(
      switchMap((d) => this.sizeOf(d)),
      switchMap((requiredSize) => {
        const changes: Partial<Delivery> = { requiredSize };
        return this.step(id, 'Accepted', companyId, changes);
      }),
      // قبول الاستلام (الإرجاع) لا يخص العميل: يُبثّ للعمال مباشرة.
      switchMap((d) =>
        d.purpose === 'delivery' ? this.notifyCustomer(d, 'DeliveryAccepted') : of(d),
      ),
      switchMap((d) => this.broadcast(d)),
    );
  }

  /** الرفض بسبب إلزامي. يُفتح للعميل اختيار شركة بديلة. */
  reject(id: string, companyId: string, reason: string): Observable<Delivery> {
    const why = reason.trim();
    if (!why) return throwError(() => new FlowError('INVALID_DELIVERY'));
    const changes: Partial<Delivery> = {
      rejectReason: why,
      reselectUntil: new Date(Date.now() + RESELECT_HOURS * 3_600_000).toISOString(),
    };
    return this.step(id, 'Rejected', companyId, changes, (d) => {
      if (d.purpose !== 'delivery') throw new FlowError('INVALID_DELIVERY');
      changes.rejectedBy = [...new Set([...d.rejectedBy, d.deliveryCompanyId])];
    }).pipe(
      switchMap((d) => this.notifyCustomer(d, 'DeliveryRejected', { reason: why })),
      switchMap((d) =>
        this.notifications
          .send(d.ownerId, 'DeliveryRejected', ownerLink(d.kind), { id: d.requestIds[0] })
          .pipe(map(() => d)),
      ),
    );
  }

  // ---------- العامل ----------

  /** المهام المتاحة للعامل: مقبولة من شركته، بلا عامل، ومركبته تكفي حجمها. */
  available(worker: User): Observable<Delivery[]> {
    const companyId = worker.worker?.deliveryCompanyId;
    if (!companyId || !worker.worker?.active) return of([]);
    return this.api
      .getAll({ deliveryCompanyId: companyId })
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
        const hand$ =
          d.purpose === 'delivery'
            ? from(d.requestIds).pipe(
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

  // ---------- العميل ----------

  /**
   * اختيار شركة بديلة بعد الرفض. الرسم يُحسب من منطقة الشركة (لا يُؤخذ من الواجهة).
   * فرق الرسم: يُدفع الآن إن زاد (دفع وهمي)، ويُرد إن نقص.
   */
  reselect(id: string, customerId: string, companyId: string): Observable<Delivery> {
    return this.api.getById(id).pipe(
      switchMap((d) => {
        if (d.customerId !== customerId) return throwError(() => new FlowError('NOT_ALLOWED'));
        if (d.status !== 'Rejected') return throwError(() => new FlowError('INVALID_DELIVERY'));
        if (isReselectExpired(d)) return throwError(() => new FlowError('RESELECT_EXPIRED'));
        if (d.rejectedBy.includes(companyId)) {
          return throwError(() => new FlowError('DELIVERY_NOT_ALLOWED'));
        }
        return forkJoin({
          company: this.usersApi.getById(companyId),
          requests: this.requestsOf(d),
        }).pipe(
          switchMap(({ company, requests }) =>
            forkJoin(
              requests.flatMap((r) =>
                d.kind === 'order'
                  ? (r as Order).items.map((i) => this.productsApi.getById(i.productId))
                  : [this.productsApi.getById((r as Rental).productId)],
              ),
            ).pipe(
              map((products) => {
                const allowed = commonCompanyIds(products.map((p) => p.deliveryCompanyIds ?? []));
                const fee = zoneFee(company.business?.deliveryZones, d.city);
                if (
                  company.role !== 'DeliveryCompany' ||
                  company.status !== 'Approved' ||
                  !allowed.includes(company.id) ||
                  fee === null
                ) {
                  throw new FlowError('DELIVERY_NOT_ALLOWED');
                }
                return { fee, requests };
              }),
            ),
          ),
          switchMap(({ fee, requests }) => {
            const diff = feeDifference(d.fee, fee);
            const body: Partial<Delivery> = {
              status: 'Requested',
              deliveryCompanyId: companyId,
              fee,
              workerId: undefined,
              rejectReason: undefined,
              reselectUntil: undefined,
              feeAdjustment: roundMoney((d.feeAdjustment ?? 0) + diff),
            };
            const pay$ = diff > 0 ? of(null).pipe(delay(FAKE_PAYMENT_DELAY_MS)) : of(null);
            return pay$.pipe(
              switchMap(() => this.applyNewFee(d, requests, companyId, fee, diff)),
              switchMap(() =>
                this.api.patch(id, body, (cur) => {
                  if (cur.status !== 'Rejected') throw new FlowError('INVALID_DELIVERY');
                  body.history = appendHistory(cur, 'Requested');
                }),
              ),
              switchMap((updated) =>
                forkJoin([
                  this.notifications.send(companyId, 'DeliveryRequested', '/delivery/requests', {
                    id: updated.id,
                  }),
                  diff < 0
                    ? this.notifications.send(
                        customerId,
                        'RefundIssued',
                        customerLink(updated.kind),
                        { id: updated.requestIds[0], amount: String(-diff) },
                      )
                    : of(null),
                ]).pipe(map(() => updated)),
              ),
            );
          }),
        );
      }),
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
          .send(p.deliveryCompanyId, 'DeliveryRequested', '/delivery/requests', {
            id: p.id,
            result: 'pickup',
          })
          .pipe(map(() => p)),
      ),
    );
  }

  // ---------- داخلي ----------

  /** انتقال بعد التحقق أن الشركة هي صاحبة المهمة. */
  private step(
    id: string,
    to: DeliveryStatus,
    companyId: string,
    changes: Partial<Delivery> = {},
    extra?: (cur: Delivery) => void,
  ): Observable<Delivery> {
    const body: Partial<Delivery> = { ...changes, status: to };
    return this.api.patch(id, body, (cur) => {
      if (cur.deliveryCompanyId !== companyId) throw new FlowError('NOT_ALLOWED');
      assertDeliveryTransition(cur.status, to);
      extra?.(cur);
      body.history = appendHistory(cur, to);
    });
  }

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

  // ---------- الإلغاء الكسول بعد انتهاء مهلة البديلة ----------

  private cancelExpired(list: Delivery[]): Observable<Delivery[]> {
    const due = list.filter((d) => isReselectExpired(d));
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
          if (cur.status !== 'Rejected') throw new FlowError('INVALID_DELIVERY');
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
