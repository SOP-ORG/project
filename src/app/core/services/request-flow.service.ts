import { inject, Injectable } from '@angular/core';
import {
  catchError,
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
import { Booking, Order, Rental, RequestKind, RequestStatus } from '../models';
import { hoursUntil, nowIso } from '../utils/date.utils';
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
import { calculateOrderCost, calculateRentalCost } from './pricing.service';

/** طلب الشراء المعلّق بلا ردّ من الشركة ينتهي بعد 72 ساعة. [ملحق §2] */
export const ORDER_PENDING_TTL_HOURS = 72;
/** الحد الأدنى للوقت المتبقي للدفع قبل لحظة البداية. [ملحق §6.2] */
export const MIN_PAYMENT_WINDOW_HOURS = 1;
/** الحجز يكتمل تلقائياً بعد 3 أيام من نهايته. [ملحق §2] */
export const AUTO_COMPLETE_DAYS = 3;

/** المهلة الفعلية = أقرب الوقتين: المدة المختارة أو لحظة البداية. [ملحق §6.2] */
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

export interface SubmitResult {
  orders: Order[];
  rentals: Rental[];
  /** مفاتيح بنود السلة التي أُنشئ طلبها (تُحذف من السلة حتى لو فشل غيرها). */
  submittedKeys: string[];
  /** عدد الطلبات التي فشل إنشاؤها. */
  failed: number;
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
    addressId: string,
    groups: CompanyGroup[],
  ): Observable<SubmitResult> {
    const createdAt = nowIso();
    type Created = { keys: string[]; order?: Order; rental?: Rental } | null;

    const orders$ = groups
      .filter((g) => g.buy.length)
      .map((g): Observable<Created> => {
        const cost = calculateOrderCost(g.buy);
        return this.ordersApi
          .create({
            customerId,
            companyId: g.companyId,
            items: g.buy.map((i) => ({
              productId: i.productId,
              name: i.name,
              quantity: i.quantity,
              unitPrice: i.unitPrice,
            })),
            addressId,
            deliveryFee: cost.deliveryFee,
            totalCost: cost.total,
            status: 'Pending',
            createdAt,
          })
          .pipe(map((order) => ({ keys: g.buy.map((i) => i.key), order })));
      });
    const rentals$ = groups
      .flatMap((g) => g.rent)
      .map((i): Observable<Created> => {
        const cost = calculateRentalCost(
          i.pricing,
          i.startDate,
          i.endDate,
          i.quantity,
          i.deliveryFee,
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
            deliveryFee: cost.deliveryFee,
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

  /** العميل يلغي قبل الدفع. */
  cancelByCustomer(kind: RequestKind, id: string): Observable<AnyRequest> {
    return this.transition(kind, id, 'Cancelled', { cancelReason: 'customer' }, (current) => {
      if (current.status !== 'Pending' && current.status !== 'AwaitingPayment') {
        throw new FlowError('INVALID_TRANSITION');
      }
    }).pipe(switchMap((r) => this.notifyOwner(kind, r, 'RequestCancelled')));
  }

  // ---------- المالك ----------

  /**
   * الموافقة: فحص التوفّر (مع استثناء الطلب نفسه) ثم بدء مهلة الدفع.
   * التوفّر يُفحص مرة ثانية هنا لأن طلباً آخر ربما دُفع في هذه الأثناء.
   */
  approve(kind: RequestKind, id: string, deadlineHours: number): Observable<AnyRequest> {
    return this.read(kind, id).pipe(
      switchMap((current) => {
        assertTransition(kind, current.status, 'AwaitingPayment');
        return this.checkAvailability(kind, current).pipe(map(() => current));
      }),
      switchMap((current) => {
        const paymentDeadline = computePaymentDeadline(startMomentOf(kind, current), deadlineHours);
        return this.transition(kind, id, 'AwaitingPayment', { paymentDeadline });
      }),
      switchMap((r) => this.notifyCustomer(kind, r, 'RequestApproved')),
    );
  }

  /** الرفض بسبب إلزامي. */
  reject(kind: RequestKind, id: string, reason: string): Observable<AnyRequest> {
    return this.transition(kind, id, 'Rejected', { rejectReason: reason }).pipe(
      switchMap((r) => this.notifyCustomer(kind, r, 'RequestRejected', { reason })),
    );
  }

  /**
   * التسليم (شراء وتأجير). في الدفع عند الاستلام تؤكد الشركة استلام المبلغ في الخطوة نفسها. [ملحق §2، §6.1]
   * مسح QR والعقد وفحص الحالة للتأجير: المرحلة 3.
   */
  markDelivered(kind: 'order' | 'rental', id: string): Observable<AnyRequest> {
    return this.transition(kind, id, 'Delivered').pipe(
      switchMap((r) =>
        kind === 'order' && !r.paidAt ? this.payments.recordCashReceived(r as Order) : of(r),
      ),
      switchMap((r) => this.notifyCustomer(kind, r, 'Delivered')),
    );
  }

  /** الإكمال. الشراء يحتاج paidAt، والحجز يحتاج انتهاء موعده. [ملحق §2] */
  complete(kind: RequestKind, id: string): Observable<AnyRequest> {
    return this.transition(kind, id, 'Completed', {}, (current) => {
      if (kind === 'order' && !current.paidAt) throw new FlowError('NOT_PAID');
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
