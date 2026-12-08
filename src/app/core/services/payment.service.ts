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
} from 'rxjs';
import { Order, OrderItem, PaymentMethod, RequestKind } from '../models';
import { nowIso } from '../utils/date.utils';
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
  OrdersApiService,
  ProductsApiService,
  RentalsApiService,
} from './api';
import { NotificationService } from './notification.service';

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
  private readonly productsApi = inject(ProductsApiService);
  private readonly notifications = inject(NotificationService);

  /** الطرق المسموحة لكل نوع. */
  methodsFor(kind: RequestKind): PaymentMethod[] {
    return kind === 'order' ? ['Card', 'Wallet', 'CashOnDelivery'] : ['Card', 'Wallet'];
  }

  pay(kind: RequestKind, id: string, method: PaymentMethod): Observable<AnyRequest> {
    if (!this.methodsFor(kind).includes(method)) {
      return throwError(() => new FlowError('METHOD_NOT_ALLOWED'));
    }
    const api = this.apiFor(kind);
    const cash = method === 'CashOnDelivery';
    const check = (current: AnyRequest) => {
      assertTransition(kind, current.status, 'Confirmed');
      if (isPaymentOverdue(current)) throw new FlowError('PAYMENT_EXPIRED');
    };

    const isPaidOrder = kind === 'order' && !cash;

    return api.getById(id).pipe(
      map((current) => {
        check(current);
        return current;
      }),
      delay(cash ? 0 : FAKE_PAYMENT_DELAY_MS),
      // الكمية المباعة تُزاد قبل paidAt: لو فشل حفظ الطلب نرجعها، ولا تُحرَّر كمية مدفوعة أبداً. [ملحق §5]
      switchMap((current) => {
        const items = isPaidOrder ? (current as Order).items : [];
        return this.addSold(items).pipe(
          // إعادة القراءة داخل patch: ربما تغيّرت الحالة أثناء «المعالجة».
          // لو فشل addSold في منتصفه تبقى الكمية المضافة محجوزة (أكثر أماناً من بيع ما ليس موجوداً).
          switchMap(() =>
            api
              .patch(
                id,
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
      }),
      switchMap((paid) =>
        this.notifications
          .send(ownerIdOf(kind, paid), 'PaymentReceived', ownerLink(kind), { id: paid.id })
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
        this.productsApi
          .getById(item.productId)
          .pipe(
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
