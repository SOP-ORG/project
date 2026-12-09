import { inject, Injectable } from '@angular/core';
import {
  catchError,
  concatMap,
  forkJoin,
  from,
  map,
  mergeMap,
  Observable,
  of,
  switchMap,
  throwError,
  toArray,
} from 'rxjs';
import {
  Address,
  Booking,
  ConditionCheck,
  Order,
  Rental,
  RentalPricingSnapshot,
  RequestKind,
  RequestStatus,
} from '../models';
import { hoursUntil, nowIso, todayLocal } from '../utils/date.utils';
import { commonCompanyIds } from '../utils/delivery.utils';
import { roundMoney } from '../utils/money.utils';
import { isPaymentOverdue } from '../utils/status.utils';
import {
  AnyRequest,
  assertTransition,
  bookingEndMoment,
  customerLink,
  FlowError,
  ownerIdOf,
  ownerLink,
  startMomentOf,
} from '../utils/request.utils';
import {
  BaseApiService,
  BookingsApiService,
  OrdersApiService,
  ProductsApiService,
  RentalsApiService,
  ServicesApiService,
} from './api';
import { availableForPeriod, availableForSale, isSlotAvailable } from './availability.service';
import { CompanyGroup } from './cart.service';
import { NotificationService } from './notification.service';
import { PaymentService } from './payment.service';
import {
  calculateEarlyReturn,
  calculateLateFee,
  calculateOrderCost,
  calculateRentalCost,
  DamageGrade,
  pricingSnapshotOf,
  settleDeposit,
} from './pricing.service';

/** طلب الشراء المعلّق بلا ردّ من الشركة ينتهي بعد 72 ساعة. [ملحق §2] */
export const ORDER_PENDING_TTL_HOURS = 72;
/** الحد الأدنى للوقت المتبقي للدفع قبل لحظة البداية. [ملحق §6.2] */
export const MIN_PAYMENT_WINDOW_HOURS = 1;
/** الحجز يكتمل تلقائياً بعد 3 أيام من نهايته. [ملحق §2] */
export const AUTO_COMPLETE_DAYS = 3;

/** المهلة الفعلية = أقرب الوقتين: المدة المختارة أو لحظة البداية. [ملحق §6.2] */
/** مهلة دفع طلب الشراء الذي لا ينتظر موافقة. */
export const ORDER_PAYMENT_HOURS = 24;

export function computePaymentDeadline(
  start: Date | null,
  hours: number,
  now: Date = new Date(),
): string {
  const chosen = new Date(now.getTime() + hours * 3_600_000);
  if (!start) return chosen.toISOString();
  if (hoursUntil(start, now) < MIN_PAYMENT_WINDOW_HOURS) throw new FlowError('NOT_ENOUGH_TIME');
  return (start < chosen ? start : chosen).toISOString();
}

/** ما يجب أن يحدث للطلب عند التحميل (الإلغاء الكسول والإكمال التلقائي)، أو null. [ملحق §2] */
export function lazyTransitionFor(
  kind: RequestKind,
  r: AnyRequest,
  now: Date = new Date(),
): { status: RequestStatus; cancelReason?: string } | null {
  if (isPaymentOverdue(r, now)) return { status: 'Expired', cancelReason: 'paymentTimeout' };
  if (r.status === 'Pending') {
    const start = startMomentOf(kind, r);
    const expired = start
      ? start <= now
      : hoursUntil(new Date(r.createdAt), now) <= -ORDER_PENDING_TTL_HOURS;
    if (expired) return { status: 'Expired', cancelReason: 'ownerNoResponse' };
  }
  if (kind === 'booking' && r.status === 'Confirmed') {
    const b = r as Booking;
    const unpaidChange = b.changes?.some((c) => !c.paid && !c.reverted);
    const end = bookingEndMoment(b);
    if (!unpaidChange && hoursUntil(end, now) <= -AUTO_COMPLETE_DAYS * 24)
      return { status: 'Completed' };
  }
  return null;
}

/** عرض التوصيل لرحلة: الرسم والشركات التي سيصلها الطلب بعد الدفع. المفتاح: Shipment.key. */
export interface DeliveryChoice {
  fee: number;
  candidateIds: string[];
}
export type DeliveryChoices = Record<string, DeliveryChoice>;

export interface SubmitResult {
  orders: Order[];
  rentals: Rental[];
  /** مفاتيح بنود السلة التي أُنشئ طلبها (تُحذف من السلة حتى لو فشل غيرها). */
  submittedKeys: string[];
  /** عدد الطلبات التي فشل إنشاؤها. */
  failed: number;
}

/** ما تُدخله الشركة عند التسليم بعد مسح QR. [ملحق §7.1] */
export interface RentalDelivery {
  companySignature: string;
  conditionCheckOut: ConditionCheck;
}

/** فحص الإرجاع: الدرجة، والسبب والصور إلزامية لغير «سليمة». [ملحق §7.4] */
export interface ReturnCheck {
  grade: DamageGrade;
  reason: string;
  notes: string;
  images: string[];
}

export type NewBooking = Omit<Booking, 'id' | 'status' | 'createdAt' | 'changes'>;

/**
 * كل تغييرات الحالة في مكان واحد، مع الإشعار المناسب لكل تغيير.
 * الصفحات تستدعي هذه الخدمة ولا تكتب الحالة بنفسها. [الدليل: RequestFlowService + ملحق §2]
 */
@Injectable({ providedIn: 'root' })
export class RequestFlowService {
  private readonly ordersApi = inject(OrdersApiService);
  private readonly rentalsApi = inject(RentalsApiService);
  private readonly bookingsApi = inject(BookingsApiService);
  private readonly productsApi = inject(ProductsApiService);
  private readonly servicesApi = inject(ServicesApiService);
  private readonly notifications = inject(NotificationService);
  private readonly payments = inject(PaymentService);

  // ---------- العميل ----------

  /**
   * إرسال السلة: كل مشتريات شركة = Order واحد، وكل تأجير = Rental مستقل. [الدليل §7]
   * لا يحجز شيئاً (Pending)، والفحص الحاسم عند موافقة الشركة. [ملحق §1]
   */
  submitCart(
    customerId: string,
    address: Address,
    groups: CompanyGroup[],
    choices: DeliveryChoices,
  ): Observable<SubmitResult> {
    const createdAt = nowIso();
    const addressId = address.id;
    // كل رحلة لها شركة توصيل مسموحة لكل منتجاتها، وإلا لا يُنشأ شيء. [دورة التوصيل]
    const pick = (key: string, allowedLists: string[][]): DeliveryChoice => {
      const c = choices[key];
      if (!c) throw new FlowError('NO_DELIVERY_COMPANY');
      const allowed = commonCompanyIds(allowedLists);
      if (!c.candidateIds.length || !c.candidateIds.every((id) => allowed.includes(id))) {
        throw new FlowError('DELIVERY_NOT_ALLOWED');
      }
      return c;
    };
    try {
      groups.forEach((g) => {
        if (g.buy.length)
          pick(
            `order:${g.companyId}`,
            g.buy.map((i) => i.deliveryCompanyIds),
          );
        g.rent.forEach((i) => pick(`rental:${i.key}`, [i.deliveryCompanyIds]));
      });
    } catch (e) {
      return throwError(() => e);
    }
    type Created = { keys: string[]; order?: Order; rental?: Rental } | null;

    const orders$ = groups
      .filter((g) => g.buy.length)
      .map((g): Observable<Created> => {
        const choice = choices[`order:${g.companyId}`];
        const cost = calculateOrderCost(
          g.buy.map((i) => ({
            unitPrice: i.unitPrice,
            quantity: i.quantity,
            setupFee: i.setup ? i.setupFee : 0,
          })),
          choice.fee,
        );
        return this.ordersApi
          .create({
            customerId,
            companyId: g.companyId,
            items: g.buy.map((i) => ({
              productId: i.productId,
              name: i.name,
              quantity: i.quantity,
              unitPrice: i.unitPrice,
              ...(i.setup && i.setupFee > 0 ? { setupFee: i.setupFee } : {}),
            })),
            addressId,
            deliveryCandidateIds: choice.candidateIds,
            deliveryCity: address.city,
            deliveryFee: cost.deliveryFee,
            setupFee: cost.setupFee,
            totalCost: cost.total,
            // الشراء لا يحتاج موافقة الشركة: يذهب مباشرة للدفع بمهلة ثابتة.
            status: 'AwaitingPayment',
            paymentDeadline: computePaymentDeadline(null, ORDER_PAYMENT_HOURS),
            createdAt,
          })
          .pipe(map((order) => ({ keys: g.buy.map((i) => i.key), order })));
      });
    const rentals$ = groups
      .flatMap((g) => g.rent)
      .map((i): Observable<Created> => {
        const choice = choices[`rental:${i.key}`];
        const cost = calculateRentalCost(
          i.pricing,
          i.startDate,
          i.endDate,
          i.quantity,
          choice.fee,
          i.setupFee,
        );
        return this.rentalsApi
          .create({
            customerId,
            companyId: i.companyId,
            productId: i.productId,
            startDate: i.startDate,
            endDate: i.endDate,
            quantity: i.quantity,
            rentalCost: cost.rentalCost,
            deposit: cost.deposit,
            deliveryCandidateIds: choice.candidateIds,
            deliveryCity: address.city,
            deliveryFee: cost.deliveryFee,
            setupFee: cost.setupFee,
            totalCost: cost.total,
            addressId,
            status: 'Pending',
            pricing: i.pricing,
            createdAt,
          })
          .pipe(map((rental) => ({ keys: [i.key], rental })));
      });

    // اثنان في الوقت نفسه حتى لا نتجاوز حد طلبات MockAPI.
    // فشل طلب لا يوقف البقية: ما أُنشئ يُحذف من السلة، فلا يتكرر عند إعادة الإرسال.
    return from([...orders$, ...rentals$]).pipe(
      mergeMap((req$) => req$.pipe(catchError(() => of<Created>(null))), 2),
      toArray(),
      switchMap((results) => {
        const created = results.filter((x): x is NonNullable<Created> => x !== null);
        const orders = created.flatMap((c) => (c.order ? [c.order] : []));
        const rentals = created.flatMap((c) => (c.rental ? [c.rental] : []));
        const notes = [
          ...orders.map((o) => this.notifyOwner('order', o, 'RequestReceived')),
          ...rentals.map((r) => this.notifyOwner('rental', r, 'RequestReceived')),
        ].map((n$) => n$.pipe(catchError(() => of(null))));
        return (notes.length ? forkJoin(notes) : of([])).pipe(
          map(() => ({
            orders,
            rentals,
            submittedKeys: created.flatMap((c) => c.keys),
            failed: results.length - created.length,
          })),
        );
      }),
    );
  }

  /** حجز خدمة أو قاعة أو تموين بنموذج مباشر (لا يمر بالسلة). */
  createBooking(data: NewBooking): Observable<Booking> {
    return this.bookingsApi
      .create({ ...data, status: 'Pending', changes: [], createdAt: nowIso() })
      .pipe(switchMap((b) => this.notifyOwner('booking', b, 'RequestReceived').pipe(map(() => b))));
  }

  /** العميل يلغي قبل الدفع. في الباقة يُلغى كل طلبات الكتلة معاً. [ملحق §9] */
  cancelByCustomer(kind: RequestKind, id: string): Observable<AnyRequest> {
    const check = (current: AnyRequest) => {
      if (current.status !== 'Pending' && current.status !== 'AwaitingPayment') {
        throw new FlowError('INVALID_TRANSITION');
      }
    };
    return this.forBundle(kind, id, check, (r) =>
      this.transition(kind, r.id, 'Cancelled', { cancelReason: 'customer' }, check),
    ).pipe(switchMap((r) => this.notifyOwner(kind, r, 'RequestCancelled')));
  }

  // ---------- المالك ----------

  /**
   * الموافقة: فحص التوفّر (مع استثناء الطلب نفسه) ثم بدء مهلة الدفع.
   * التوفّر يُفحص مرة ثانية هنا لأن طلباً آخر ربما دُفع في هذه الأثناء.
   */
  approve(kind: RequestKind, id: string, deadlineHours: number): Observable<AnyRequest> {
    return this.read(kind, id).pipe(
      switchMap((first) => this.bundleOf(kind, first)),
      // الباقة تُقبل كلها أو لا تُقبل: كل البنود تُفحص قبل أي كتابة. [ملحق §9]
      switchMap((list) => {
        list.forEach((r) => assertTransition(kind, r.status, 'AwaitingPayment'));
        return from(list).pipe(
          concatMap((r) => this.checkAvailability(kind, r)),
          toArray(),
          map(() => list),
        );
      }),
      switchMap((list) => {
        // مهلة واحدة للكتلة، محسوبة من أقرب بداية فيها.
        const starts = list
          .map((r) => startMomentOf(kind, r))
          .filter((d): d is Date => d !== null)
          .map((d) => d.getTime());
        const earliest = starts.length ? new Date(Math.min(...starts)) : null;
        const paymentDeadline = computePaymentDeadline(earliest, deadlineHours);
        return from(list).pipe(
          concatMap((r) =>
            this.contractFor(kind, r).pipe(
              switchMap((contract) =>
                this.transition(kind, r.id, 'AwaitingPayment', {
                  paymentDeadline,
                  ...(contract ? { contract } : {}),
                }),
              ),
            ),
          ),
          toArray(),
        );
      }),
      switchMap((list) => this.notifyCustomer(kind, pick(list, id), 'RequestApproved')),
    );
  }

  /** الرفض بسبب إلزامي. في الباقة تُرفض الكتلة كلها. [ملحق §9] */
  reject(kind: RequestKind, id: string, reason: string): Observable<AnyRequest> {
    return this.forBundle(
      kind,
      id,
      (r) => assertTransition(kind, r.status, 'Rejected'),
      (r) => this.transition(kind, r.id, 'Rejected', { rejectReason: reason }),
    ).pipe(switchMap((r) => this.notifyCustomer(kind, r, 'RequestRejected', { reason })));
  }

  /**
   * التسليم (شراء وتأجير). في الدفع عند الاستلام تؤكد الشركة استلام المبلغ في الخطوة نفسها. [ملحق §2، §6.1]
   * التأجير: بعد مسح QR توقّع الشركة العقد ويُحفظ فحص الحالة عند التسليم. [ملحق §7.1]
   */
  markDelivered(
    kind: 'order' | 'rental',
    id: string,
    delivery?: RentalDelivery,
  ): Observable<AnyRequest> {
    if (kind === 'rental' && !delivery?.companySignature) {
      return throwError(() => new FlowError('NOT_SIGNED'));
    }
    // patch يدمج changes بعد check، فالعقد يُكمَّل من السجل المقروء حتى لا يضيع توقيع العميل.
    const changes: Partial<Rental> = { status: 'Delivered' };
    return this.api(kind)
      .patch(id, changes as Partial<AnyRequest>, (current) => {
        assertTransition(kind, current.status, 'Delivered');
        if (kind !== 'rental') return;
        const r = current as Rental;
        if (!r.contract?.customerSignature) throw new FlowError('NOT_SIGNED');
        changes.conditionCheckOut = delivery!.conditionCheckOut;
        changes.contract = {
          ...r.contract,
          companySignature: delivery!.companySignature,
          signedAt: nowIso(),
        };
      })
      .pipe(
        switchMap((r) =>
          kind === 'order' && !r.paidAt ? this.payments.recordCashReceived(r as Order) : of(r),
        ),
        switchMap((r) => this.notifyCustomer(kind, r, 'Delivered')),
      );
  }

  // ---------- دورة التأجير [ملحق §7] ----------

  /** العميل يوقّع العقد قبل الدفع. لا يوقّع إلا في AwaitingPayment وعلى عقد موجود. [ملحق §7.1] */
  signContract(id: string, signature: string): Observable<Rental> {
    // في الكتلة يوقّع مرة واحدة، ويُحفظ توقيعه في عقد كل تأجير فيها. [ملحق §7.1]
    const check = (r: AnyRequest) => {
      if (r.status !== 'AwaitingPayment' || !(r as Rental).contract)
        throw new FlowError('INVALID_TRANSITION');
    };
    return this.forBundle('rental', id, check, (one) => {
      const changes: Partial<Rental> = {};
      return this.rentalsApi.patch(one.id, changes, (r) => {
        check(r);
        changes.contract = { ...r.contract!, customerSignature: signature };
      });
    }) as Observable<Rental>;
  }

  /**
   * طلب إرجاع مبكر: مسموح في Delivered فقط، والتاريخ بين اليوم (أو البداية) وما قبل endDate.
   * المدة المحتسبة تنتهي في requestedReturnDate. [ملحق §7.2]
   */
  requestEarlyReturn(id: string, date: string, today: string = todayLocal()): Observable<Rental> {
    return this.rentalsApi
      .patch(id, { status: 'EarlyReturnRequested', requestedReturnDate: date }, (r) => {
        assertTransition('rental', r.status, 'EarlyReturnRequested');
        const min = today > r.startDate ? today : r.startDate;
        if (date < min || date >= r.endDate) throw new FlowError('INVALID_DATE');
      })
      .pipe(
        switchMap((r) =>
          this.notifications
            .send(r.companyId, 'ReturnRequested', ownerLink('rental'), { id: r.id, date })
            .pipe(map(() => r)),
        ),
      );
  }

  /** الشركة تلغي طلب الإرجاع المبكر إن لم يسلّم العميل، فيعود Delivered. [ملحق §7.2، §12.2] */
  rejectEarlyReturn(id: string): Observable<Rental> {
    return this.rentalsApi
      .patch(id, { status: 'Delivered', requestedReturnDate: undefined }, (r) =>
        assertTransition('rental', r.status, 'Delivered'),
      )
      .pipe(
        switchMap((r) =>
          this.notifications
            .send(r.customerId, 'ReturnRequested', customerLink('rental'), {
              id: r.id,
              result: 'rejected',
            })
            .pipe(map(() => r)),
        ),
      );
  }

  /**
   * استلام الإرجاع (عادي أو مبكر أو متأخر) مع فحص الحالة وتسوية التأمين. [الدليل §5 + ملحق §7.2–7.4]
   * الحالة Returned لا تحجز كمية، فتتحرر تلقائياً.
   */
  receiveReturn(id: string, check: ReturnCheck, today: string = todayLocal()): Observable<Rental> {
    if (check.grade !== 'none' && (!check.reason.trim() || !check.images.length)) {
      return throwError(() => new FlowError('DAMAGE_DETAILS_REQUIRED'));
    }
    return this.rentalsApi.getById(id).pipe(
      switchMap((r) => this.pricingOf(r).pipe(map((pricing) => ({ r, pricing })))),
      switchMap(({ r, pricing }) => {
        const changes: Partial<Rental> = { status: 'Returned' };
        return this.rentalsApi.patch(id, changes, (current) => {
          assertTransition('rental', current.status, 'Returned');
          const early = current.status === 'EarlyReturnRequested' && !!current.requestedReturnDate;
          const quote = early
            ? calculateEarlyReturn(
                pricing,
                current.startDate,
                current.endDate,
                current.quantity,
                current.requestedReturnDate!,
              )
            : null;
          const lateFee = early
            ? 0
            : calculateLateFee(pricing, current.endDate, today, current.quantity);
          const s = settleDeposit(current.deposit, check.grade, lateFee);
          Object.assign(changes, {
            actualReturnDate: today,
            earlyReturnFee: quote?.fee ?? 0,
            refundAmount: quote?.refund ?? 0,
            lateFee,
            damageGrade: check.grade,
            damageReason: check.grade === 'none' ? undefined : check.reason.trim(),
            damageDeduction: s.damageDeduction,
            depositRefunded: s.depositRefunded,
            amountDue: s.amountDue,
            conditionCheckIn: { notes: check.notes, images: check.images },
          } satisfies Partial<Rental>);
        });
      }),
      switchMap((r) => this.notifyReturned(r)),
    );
  }

  /** إشعارات الاستلام: Returned، ثم RefundIssued بالمبلغ المسترد، و PaymentDue إن بقي مبلغ. */
  private notifyReturned(r: Rental): Observable<Rental> {
    const link = customerLink('rental');
    const refund = roundMoney((r.refundAmount ?? 0) + (r.depositRefunded ?? 0));
    const sends = [this.notifications.send(r.customerId, 'Returned', link, { id: r.id })];
    if (refund > 0) {
      sends.push(
        this.notifications.send(r.customerId, 'RefundIssued', link, {
          id: r.id,
          amount: String(refund),
        }),
      );
    }
    if ((r.amountDue ?? 0) > 0) {
      sends.push(
        this.notifications.send(r.customerId, 'PaymentDue', link, {
          id: r.id,
          amount: String(r.amountDue),
        }),
      );
    }
    return forkJoin(sends).pipe(map(() => r));
  }

  /** العقد يُنشأ مع الموافقة على التأجير: شروط الشركة في المنتج. التكلفة تُقرأ من السجل نفسه. [ملحق §7.1] */
  private contractFor(kind: RequestKind, r: AnyRequest): Observable<Rental['contract'] | null> {
    if (kind !== 'rental') return of(null);
    return this.productsApi
      .getById((r as Rental).productId)
      .pipe(map((p) => ({ terms: p.rentalTerms?.trim() ?? '' })));
  }

  /** النسخة الثابتة من الأسعار، أو أسعار المنتج الحالية للتأجيرات القديمة بلا نسخة. */
  private pricingOf(r: Rental): Observable<RentalPricingSnapshot> {
    return r.pricing
      ? of(r.pricing)
      : this.productsApi.getById(r.productId).pipe(map(pricingSnapshotOf));
  }

  /** الإكمال. الشراء يحتاج paidAt، والحجز يحتاج انتهاء موعده. [ملحق §2] */
  complete(kind: RequestKind, id: string): Observable<AnyRequest> {
    return this.transition(kind, id, 'Completed', {}, (current) => {
      if (kind === 'order' && !current.paidAt) throw new FlowError('NOT_PAID');
      // مبلغ مستحق بعد إرجاع متأخر أو ضرر يُدفع قبل الإكمال. [ملحق §7.3]
      const rental = current as Rental;
      if (kind === 'rental' && (rental.amountDue ?? 0) > 0 && !rental.duePaidAt) {
        throw new FlowError('NOT_PAID');
      }
      if (kind === 'booking' && bookingEndMoment(current as Booking) > new Date()) {
        throw new FlowError('TOO_EARLY');
      }
    }).pipe(switchMap((r) => this.notifyCustomer(kind, r, 'Completed')));
  }

  // ---------- النظام ----------

  /**
   * الإلغاء الكسول والإكمال التلقائي عند تحميل أي قائمة طلبات. [الدليل §2 + ملحق §2]
   * يرجع القائمة نفسها بعد استبدال ما تغيّر. أي فشل في طلب واحد لا يوقف البقية.
   */
  applyLazyTransitions<T extends AnyRequest>(
    kind: RequestKind,
    list: T[],
    now: Date = new Date(),
  ): Observable<T[]> {
    const due = list
      .map((r) => ({ r, change: lazyTransitionFor(kind, r, now) }))
      .filter((x) => x.change !== null);
    if (!due.length) return of(list);

    return from(due).pipe(
      mergeMap(({ r, change }) => {
        const { status, cancelReason } = change!;
        return this.api(kind)
          .patch(r.id, { status, ...(cancelReason ? { cancelReason } : {}) }, (current) => {
            // لا نكتب إذا تغيّرت الحالة على الخادم (دفع العميل للتو مثلاً).
            if (
              current.status !== r.status ||
              lazyTransitionFor(kind, current, now)?.status !== status
            ) {
              throw new FlowError('INVALID_TRANSITION');
            }
          })
          .pipe(
            switchMap((updated) =>
              status === 'Expired'
                ? forkJoin([
                    this.notifications.send(updated.customerId, 'Expired', customerLink(kind), {
                      id: updated.id,
                    }),
                    this.notifications.send(ownerIdOf(kind, updated), 'Expired', ownerLink(kind), {
                      id: updated.id,
                    }),
                  ]).pipe(map(() => updated as T))
                : this.notifyCustomer(kind, updated, 'Completed').pipe(map(() => updated as T)),
            ),
            catchError(() => of(r)),
          );
      }, 2),
      toArray(),
      map((changed) => list.map((r) => changed.find((c) => c.id === r.id) ?? r)),
    );
  }

  // ---------- داخلي ----------

  /** فحص التوفّر للموافقة. يرمي NOT_AVAILABLE إن لم تكفِ الكمية أو الوقت. */
  private checkAvailability(kind: RequestKind, r: AnyRequest): Observable<void> {
    const fail = () => throwError(() => new FlowError('NOT_AVAILABLE'));

    if (kind === 'booking') {
      const b = r as Booking;
      return forkJoin({
        service: this.servicesApi.getById(b.serviceId),
        bookings: this.bookingsApi.getAll({ serviceId: b.serviceId }),
      }).pipe(
        switchMap(({ service, bookings }) =>
          isSlotAvailable(service, bookings, b.date, b.startTime, b.endTime, {
            excludeBookingId: b.id,
          })
            ? of(undefined)
            : fail(),
        ),
      );
    }

    if (kind === 'rental') {
      const rental = r as Rental;
      return forkJoin({
        product: this.productsApi.getById(rental.productId),
        rentals: this.rentalsApi.getAll({ productId: rental.productId }),
        orders: this.ordersApi.getAll({ companyId: rental.companyId }),
      }).pipe(
        switchMap(({ product, rentals, orders }) =>
          availableForPeriod(product, rentals, orders, rental.startDate, rental.endDate, {
            excludeRentalId: rental.id,
          }) >= rental.quantity
            ? of(undefined)
            : fail(),
        ),
      );
    }

    const order = r as Order;
    return forkJoin({
      orders: this.ordersApi.getAll({ companyId: order.companyId }),
      checks: forkJoin(
        order.items.map((item) =>
          forkJoin({
            item: of(item),
            product: this.productsApi.getById(item.productId),
            rentals: this.rentalsApi.getAll({ productId: item.productId }),
          }),
        ),
      ),
    }).pipe(
      switchMap(({ orders, checks }) =>
        checks.every(
          ({ item, product, rentals }) =>
            availableForSale(product, rentals, orders, { excludeOrderId: order.id }) >=
            item.quantity,
        )
          ? of(undefined)
          : fail(),
      ),
    );
  }

  /** انتقال آمن: إعادة قراءة + فحص المصفوفة + شرط إضافي، ثم حفظ السجل كاملاً. */
  private transition(
    kind: RequestKind,
    id: string,
    to: RequestStatus,
    changes: Partial<Order & Rental & Booking> = {},
    extraCheck?: (current: AnyRequest) => void,
  ): Observable<AnyRequest> {
    return this.api(kind).patch(
      id,
      { ...changes, status: to } as Partial<AnyRequest>,
      (current) => {
        assertTransition(kind, current.status, to);
        extraCheck?.(current);
      },
    );
  }

  private read(kind: RequestKind, id: string): Observable<AnyRequest> {
    return this.api(kind).getById(id);
  }

  /** طلبات الكتلة (باقة أو RFQ) التي ينتمي إليها الطلب، أو الطلب وحده. [ملحق §9] */
  private bundleOf(kind: RequestKind, r: AnyRequest): Observable<AnyRequest[]> {
    if (!r.bundleId) return of([r]);
    return this.api(kind)
      .getAll({ bundleId: r.bundleId })
      .pipe(map((list) => (list.some((x) => x.id === r.id) ? list : [r, ...list])));
  }

  /**
   * ينفّذ العملية على كل طلبات الكتلة، بعد فحصها كلها أولاً حتى لا يتغير بعضها دون بعض.
   * يرجع الطلب المطلوب نفسه بعد التحديث.
   */
  private forBundle(
    kind: RequestKind,
    id: string,
    check: (r: AnyRequest) => void,
    run: (r: AnyRequest) => Observable<AnyRequest>,
  ): Observable<AnyRequest> {
    return this.read(kind, id).pipe(
      switchMap((first) => this.bundleOf(kind, first)),
      switchMap((list) => {
        list.forEach(check);
        return from(list).pipe(concatMap(run), toArray());
      }),
      map((list) => pick(list, id)),
    );
  }

  private notifyCustomer(
    kind: RequestKind,
    r: AnyRequest,
    type: Parameters<NotificationService['send']>[1],
    params: Record<string, string> = {},
  ): Observable<AnyRequest> {
    return this.notifications
      .send(r.customerId, type, customerLink(kind), { id: r.id, ...params })
      .pipe(map(() => r));
  }

  private notifyOwner(
    kind: RequestKind,
    r: AnyRequest,
    type: Parameters<NotificationService['send']>[1],
  ): Observable<AnyRequest> {
    return this.notifications
      .send(ownerIdOf(kind, r), type, ownerLink(kind), { id: r.id })
      .pipe(map(() => r));
  }

  private api(kind: RequestKind): BaseApiService<AnyRequest> {
    const apis = { order: this.ordersApi, rental: this.rentalsApi, booking: this.bookingsApi };
    return apis[kind] as unknown as BaseApiService<AnyRequest>;
  }
}

/** الطلب نفسه من قائمة الكتلة. */
function pick(list: AnyRequest[], id: string): AnyRequest {
  return list.find((r) => r.id === id) ?? list[0];
}
