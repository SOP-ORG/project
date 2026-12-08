import { Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { catchError, forkJoin, map, Observable, of, switchMap } from 'rxjs';
import { Booking, Order, Rental, RequestKind } from '../../core/models';
import {
  BaseApiService,
  BookingsApiService,
  OrdersApiService,
  ProductsApiService,
  RentalsApiService,
  ServicesApiService,
} from '../../core/services/api';
import { AuthService } from '../../core/services/auth.service';
import { RequestFlowService } from '../../core/services/request-flow.service';
import { ToastService } from '../../core/services/toast.service';
import { AnyRequest, bookingEndMoment, flowErrorKey } from '../../core/utils/request.utils';
import { isOpen, isPaymentOverdue } from '../../core/utils/status.utils';
import { openApproveDialog } from '../../shared/components/approve-dialog/approve-dialog.component';
import { openConfirmDialog } from '../../shared/components/confirm-dialog/confirm-dialog.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { PaymentCountdownComponent } from '../../shared/components/payment-countdown/payment-countdown.component';
import { StatusBadgeComponent } from '../../shared/components/status-badge/status-badge.component';
import { LocalDatePipe } from '../../shared/pipes/local-date.pipe';
import { MoneyPipe } from '../../shared/pipes/money.pipe';

export type Perspective = 'customer' | 'owner';
type Filter = 'open' | 'all';

/** عنصر معروض: الطلب + عنوانه (اسم المنتج أو الخدمة) + مهلة الدفع الافتراضية للموافقة. */
interface Row {
  r: AnyRequest;
  title: string;
  defaultHours: number;
}

/**
 * قائمة الطلبات: مكوّن واحد للعميل (طلباتي، تأجيراتي، حجوزاتي) وللمالك (طلبات الشراء، التأجيرات، الحجوزات).
 * يقرأ kind و perspective من route.data. عند التحميل يطبّق الإلغاء الكسول. [الدليل §2 + ملحق §2]
 * صفحات التفاصيل والدردشة والعقد و QR: المرحلة 3.
 */
@Component({
  selector: 'app-request-list-page',
  imports: [
    RouterLink,
    MatButtonModule,
    MatButtonToggleModule,
    MatIconModule,
    TranslatePipe,
    MoneyPipe,
    LocalDatePipe,
    StatusBadgeComponent,
    PaymentCountdownComponent,
    EmptyStateComponent,
  ],
  templateUrl: './request-list.page.html',
  styleUrl: '../owner/owner-list.scss',
})
export class RequestListPage implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly flow = inject(RequestFlowService);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(ToastService);
  private readonly ordersApi = inject(OrdersApiService);
  private readonly rentalsApi = inject(RentalsApiService);
  private readonly bookingsApi = inject(BookingsApiService);
  private readonly productsApi = inject(ProductsApiService);
  private readonly servicesApi = inject(ServicesApiService);

  readonly kind = input<RequestKind>('order');
  readonly perspective = input<Perspective>('customer');

  protected readonly rows = signal<Row[]>([]);
  protected readonly loaded = signal(false);
  protected readonly busyId = signal<string | null>(null);
  protected readonly filter = signal<Filter>('open');

  protected readonly visible = computed(() => {
    const list = this.filter() === 'open' ? this.rows().filter((x) => isOpen(x.r)) : this.rows();
    return [...list].sort((a, b) => b.r.createdAt.localeCompare(a.r.createdAt));
  });
  protected readonly isOwner = computed(() => this.perspective() === 'owner');

  ngOnInit(): void {
    const user = this.auth.currentUser();
    if (!user) return;
    const kind = this.kind();
    const field = this.isOwner() ? (kind === 'booking' ? 'providerId' : 'companyId') : 'customerId';
    this.api(kind)
      .getAll({ [field]: user.id })
      .pipe(
        switchMap((list) => this.flow.applyLazyTransitions(kind, list)),
        switchMap((list) => this.withTitles(kind, list)),
      )
      .subscribe({
        next: (rows) => {
          this.rows.set(rows);
          this.loaded.set(true);
        },
        // بدون هذا تبقى الصفحة في التحميل للأبد عند أي خطأ شبكة (الـ Toast يعرضه الـ interceptor).
        error: () => this.loaded.set(true),
      });
  }

  // ===== أدوات للقالب =====

  protected asOrder(r: AnyRequest): Order {
    return r as Order;
  }
  protected asRental(r: AnyRequest): Rental {
    return r as Rental;
  }
  protected asBooking(r: AnyRequest): Booking {
    return r as Booking;
  }

  protected showCountdown(r: AnyRequest): boolean {
    return r.status === 'AwaitingPayment' && !!r.paymentDeadline && !isPaymentOverdue(r);
  }

  protected canCancel(r: AnyRequest): boolean {
    return !this.isOwner() && (r.status === 'Pending' || r.status === 'AwaitingPayment');
  }

  protected canDeliver(r: AnyRequest): boolean {
    return this.isOwner() && this.kind() !== 'booking' && r.status === 'Confirmed';
  }

  protected canComplete(r: AnyRequest): boolean {
    if (!this.isOwner()) return false;
    if (this.kind() === 'order') return r.status === 'Delivered' && !!r.paidAt;
    if (this.kind() === 'booking')
      return r.status === 'Confirmed' && bookingEndMoment(r as Booking) <= new Date();
    return false;
  }

  /** دفع عند الاستلام لم يُحصَّل بعد. */
  protected isCashPending(r: AnyRequest): boolean {
    return r.status === 'Confirmed' && r.paymentMethod === 'CashOnDelivery' && !r.paidAt;
  }

  // ===== الإجراءات =====

  protected approve(row: Row): void {
    openApproveDialog(this.dialog, { mode: 'approve', defaultHours: row.defaultHours }).subscribe(
      (res) => {
        if (res?.mode === 'approve')
          this.run(row, this.flow.approve(this.kind(), row.r.id, res.hours), 'requests.approved');
      },
    );
  }

  protected reject(row: Row): void {
    openApproveDialog(this.dialog, { mode: 'reject' }).subscribe((res) => {
      if (res?.mode === 'reject')
        this.run(row, this.flow.reject(this.kind(), row.r.id, res.reason), 'requests.rejected');
    });
  }

  protected cancel(row: Row): void {
    openConfirmDialog(this.dialog, {
      title: 'requests.cancelTitle',
      message: 'requests.cancelMessage',
      confirmText: 'requests.cancel',
      danger: true,
    }).subscribe(
      (ok) =>
        ok &&
        this.run(row, this.flow.cancelByCustomer(this.kind(), row.r.id), 'requests.cancelled'),
    );
  }

  protected deliver(row: Row): void {
    const kind = this.kind() as 'order' | 'rental';
    const cash = this.isCashPending(row.r);
    openConfirmDialog(this.dialog, {
      title: 'requests.deliverTitle',
      message: cash ? 'requests.deliverCashMessage' : 'requests.deliverMessage',
      confirmText: 'requests.deliver',
    }).subscribe(
      (ok) => ok && this.run(row, this.flow.markDelivered(kind, row.r.id), 'requests.delivered'),
    );
  }

  protected complete(row: Row): void {
    this.run(row, this.flow.complete(this.kind(), row.r.id), 'requests.completed');
  }

  private run(row: Row, action$: Observable<AnyRequest>, successKey: string): void {
    this.busyId.set(row.r.id);
    action$.subscribe({
      next: (updated) => {
        this.rows.update((rows) =>
          rows.map((x) => (x.r.id === updated.id ? { ...x, r: updated } : x)),
        );
        this.busyId.set(null);
        this.toast.success(successKey);
      },
      error: (err: unknown) => {
        this.busyId.set(null);
        this.toast.error(flowErrorKey(err));
      },
    });
  }

  // ===== داخلي =====

  /** يضيف اسم المنتج أو الخدمة لكل طلب (بجلب كل معرّف مرة واحدة). */
  private withTitles(kind: RequestKind, list: AnyRequest[]): Observable<Row[]> {
    if (!list.length) return of([]);
    if (kind === 'order') {
      return of(
        list.map((r) => ({
          r,
          title: (r as Order).items.map((i) => `${i.name} × ${i.quantity}`).join('، '),
          defaultHours: 24,
        })),
      );
    }
    const ids = [
      ...new Set(
        list.map((r) => (kind === 'rental' ? (r as Rental).productId : (r as Booking).serviceId)),
      ),
    ];
    const lookups = ids
      .map((id) =>
        kind === 'rental'
          ? this.productsApi.getById(id).pipe(map((p) => ({ id, name: p.name, hours: 24 })))
          : this.servicesApi
              .getById(id)
              .pipe(map((s) => ({ id, name: s.name, hours: s.paymentDeadlineHours || 24 }))),
      )
      .map((lookup$) => lookup$.pipe(catchError(() => of(null)))); // عنصر محذوف لا يوقف القائمة، ويظهر «—».
    return forkJoin(lookups).pipe(
      map((found) => {
        const byId = new Map(found.filter((f) => f !== null).map((f) => [f.id, f]));
        return list.map((r) => {
          const f = byId.get(
            kind === 'rental' ? (r as Rental).productId : (r as Booking).serviceId,
          );
          return { r, title: f?.name ?? '—', defaultHours: f?.hours ?? 24 };
        });
      }),
    );
  }

  private api(kind: RequestKind): BaseApiService<AnyRequest> {
    const apis = { order: this.ordersApi, rental: this.rentalsApi, booking: this.bookingsApi };
    return apis[kind] as unknown as BaseApiService<AnyRequest>;
  }
}
