import { inject, Injectable } from '@angular/core';
import {
  catchError,
  concatMap,
  delay,
  from,
  map,
  Observable,
  of,
  switchMap,
  throwError,
  toArray,
  forkJoin,
} from 'rxjs';
import { Order, OrderItem, PaymentMethod, Rental, RequestKind } from '../models';
import { nowIso } from '../utils/date.utils';
import { buildDelivery } from '../utils/delivery.utils';
import { isPaymentOverdue } from '../utils/status.utils';
import {
  AnyRequest,
  assertTransition,
  FlowError,
  ownerIdOf,
  ownerLink,
} from '../utils/request.utils';
import {
  BaseApiService,
  BookingsApiService,
  DeliveriesApiService,
  OrdersApiService,
  ProductsApiService,
  RentalsApiService,
} from './api';
import { NotificationService } from './notification.service';
import { environment } from '../../../environments/environment';

/** مدة «المعالجة» في الدفع الوهمي. */
export const FAKE_PAYMENT_DELAY_MS = 1200;

/**
 * الدفع الوهمي: تأخير بسيط ثم نجاح. [الدليل: PaymentService + ملحق §6]
 * - يعيد قراءة الطلب ويرفض الدفع إذا انتهت المهلة حتى لو لم تتغير الحالة المخزّنة. [§6.3]
 * - الدفع عند الاستلام للشراء فقط: Confirmed دون paidAt. [§6.1]
 */
@Injectable({ providedIn: 'root' })
export class PaymentService {
  private readonly ordersApi = inject(OrdersApiService);
  private readonly rentalsApi = inject(RentalsApiService);
  private readonly bookingsApi = inject(BookingsApiService);
  private readonly deliveriesApi = inject(DeliveriesApiService);
  private readonly productsApi = inject(ProductsApiService);
  private readonly notifications = inject(NotificationService);

  /** الطرق المسموحة لكل نوع. */
  methodsFor(kind: RequestKind): PaymentMethod[] {
    return kind === 'order'
      ? ['Card', 'Wallet', 'Stripe', 'CashOnDelivery']
      : ['Card', 'Wallet', 'Stripe'];
  }

  pay(kind: RequestKind, id: string, method: PaymentMethod): Observable<AnyRequest> {
    if (
      environment.stripeTestPayments ||
      environment.stripePrimaryPayments ||
      method === 'Stripe' ||
      !this.methodsFor(kind).includes(method)
    ) {
      return throwError(() => new FlowError('METHOD_NOT_ALLOWED'));
    }
    const api = this.apiFor(kind);
    const cash = method === 'CashOnDelivery';
    const check = (current: AnyRequest) => {
      assertTransition(kind, current.status, 'Confirmed');
      if (isPaymentOverdue(current)) throw new FlowError('PAYMENT_EXPIRED');
      // زر الدفع معطّل حتى يوقّع العميل العقد، والخدمة تفرض ذلك أيضاً. [ملحق §7.1]
      if (kind === 'rental' && !(current as Rental).contract?.customerSignature) {
        throw new FlowError('NOT_SIGNED');
      }
    };

    const isPaidOrder = kind === 'order' && !cash;

    // الكمية المباعة تُزاد قبل paidAt: لو فشل حفظ الطلب نرجعها، ولا تُحرَّر كمية مدفوعة أبداً. [ملحق §5]
    // لو فشل addSold في منتصفه تبقى الكمية المضافة محجوزة (أكثر أماناً من بيع ما ليس موجوداً).
    const payOne = (current: AnyRequest) => {
      const items = isPaidOrder ? (current as Order).items : [];
      return this.addSold(items).pipe(
        // إعادة القراءة داخل patch: ربما تغيّرت الحالة أثناء «المعالجة».
        switchMap(() =>
          api
            .patch(
              current.id,
              {
                status: 'Confirmed',
                paymentMethod: method,
                ...(cash ? {} : { paidAt: nowIso() }),
              },
              check,
            )
            .pipe(catchError((err: unknown) => this.rollbackSold<AnyRequest>(items, err))),
        ),
      );
    };

    return api.getById(id).pipe(
      // صفحة دفع واحدة لكل طلبات الباقة: كلها تُفحص ثم تُدفع معاً. [ملحق §9]
      switchMap((first) =>
        first.bundleId
          ? api
              .getAll({ bundleId: first.bundleId })
              .pipe(map((list) => (list.some((r) => r.id === first.id) ? list : [first, ...list])))
          : of([first]),
      ),
      map((list) => {
        list.forEach(check);
        return list;
      }),
      delay(cash ? 0 : FAKE_PAYMENT_DELAY_MS),
      switchMap((list) => from(list).pipe(concatMap(payOne), toArray())),
      switchMap((list) => this.requestDelivery(kind, list)),
      map((list) => list.find((r) => r.id === id) ?? list[0]),
      switchMap((paid) =>
        this.notifications
          .send(ownerIdOf(kind, paid), 'PaymentReceived', ownerLink(kind), { id: paid.id })
          .pipe(map(() => paid)),
      ),
    );
  }

  /**
   * بعد التأكيد تُنشأ مهمة توصيل واحدة (الباقة رحلة واحدة) وتصل لكل شركات التوصيل المناسبة. أول من يقبل تأخذها.
   * الحجوزات لا توصيل لها.
   */
  private requestDelivery(kind: RequestKind, list: AnyRequest[]): Observable<AnyRequest[]> {
    if (kind === 'booking') return of(list);
    return this.deliveriesApi.create(buildDelivery(kind, list as (Order | Rental)[])).pipe(
      switchMap((d) =>
        d.candidateIds.length
          ? forkJoin(
              d.candidateIds.map((companyId) =>
                this.notifications.send(companyId, 'DeliveryRequested', '/delivery/requests', {
                  id: d.id,
                }),
              ),
            )
          : of([]),
      ),
      map(() => list),
    );
  }

  /** دفع المبلغ المستحق بعد إرجاع متأخر أو ضرر، قبل Completed. [ملحق §7.3] */
  payDue(id: string, method: PaymentMethod): Observable<Rental> {
    if (environment.stripeTestPayments || environment.stripePrimaryPayments ||
        method === 'Stripe' || !this.methodsFor('rental').includes(method)) {
      return throwError(() => new FlowError('METHOD_NOT_ALLOWED'));
    }
    const check = (r: Rental) => {
      if (r.status !== 'Returned' || !(r.amountDue ?? 0) || r.duePaidAt) {
        throw new FlowError('INVALID_TRANSITION');
      }
    };
    return this.rentalsApi.getById(id).pipe(
      map((r) => {
        check(r);
        return r;
      }),
      delay(FAKE_PAYMENT_DELAY_MS),
      switchMap(() => this.rentalsApi.patch(id, { duePaidAt: nowIso() }, check)),
      switchMap((paid) =>
        this.notifications
          .send(paid.companyId, 'PaymentReceived', ownerLink('rental'), { id: paid.id })
          .pipe(map(() => paid)),
      ),
    );
  }

  /** الدفع عند الاستلام: الشركة تؤكد استلام المبلغ عند التسليم. الكمية أولاً ثم paidAt، كما في pay. [§6.1] */
  recordCashReceived(order: Order): Observable<Order> {
    return this.addSold(order.items).pipe(
      switchMap(() =>
        this.ordersApi
          .patch(order.id, { paidAt: nowIso() })
          .pipe(catchError((err: unknown) => this.rollbackSold<Order>(order.items, err))),
      ),
    );
  }

  /** يُرجع الكمية المضافة بعد فشل حفظ الطلب، ثم يعيد الخطأ الأصلي. */
  private rollbackSold<T>(items: OrderItem[], err: unknown): Observable<T> {
    return this.addSold(items, -1).pipe(
      catchError(() => of(undefined)),
      switchMap(() => throwError(() => err)),
    );
  }

  /** يزيد soldQuantity بعد قراءة المنتج من جديد، منتجاً بعد الآخر. [ملحق §5] */
  addSold(items: OrderItem[], sign: 1 | -1 = 1): Observable<void> {
    if (!items.length) return of(undefined);
    return from(items).pipe(
      concatMap((item) =>
        this.productsApi.getById(item.productId).pipe(
          switchMap((p) =>
            this.productsApi.patch(p.id, {
              soldQuantity: Math.max(0, p.soldQuantity + sign * item.quantity),
            }),
          ),
        ),
      ),
      toArray(),
      map(() => undefined),
    );
  }

  private apiFor(kind: RequestKind): BaseApiService<AnyRequest> {
    const apis = { order: this.ordersApi, rental: this.rentalsApi, booking: this.bookingsApi };
    return apis[kind] as unknown as BaseApiService<AnyRequest>;
  }
}
