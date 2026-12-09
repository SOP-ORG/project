import { Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { catchError, forkJoin, map, Observable, of, switchMap, tap } from 'rxjs';
import { Booking, Order, Rental, RequestKind, RequestStatus } from '../../core/models';
import { silentContext } from '../../core/http/http-context';
import { bundleStatus } from '../../core/services/package.service';
import {
  BaseApiService,
  BookingsApiService,
  OrdersApiService,
  ProductsApiService,
  RentalsApiService,
  ServicesApiService,
} from '../../core/services/api';
import { AuthService } from '../../core/services/auth.service';
import { PaymentService } from '../../core/services/payment.service';
import { BookingChangeService, pendingChange } from '../../core/services/booking-change.service';
import { chatLink } from '../../core/services/chat.service';
import { RequestFlowService } from '../../core/services/request-flow.service';
import { ToastService } from '../../core/services/toast.service';
import { AnyRequest, bookingEndMoment, flowErrorKey } from '../../core/utils/request.utils';
import { isOpen, isPaymentOverdue } from '../../core/utils/status.utils';
import { openApproveDialog } from '../../shared/components/approve-dialog/approve-dialog.component';
import { openContractDialog } from '../../shared/components/contract/contract.component';
import { openConfirmDialog } from '../../shared/components/confirm-dialog/confirm-dialog.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { PaymentCountdownComponent } from '../../shared/components/payment-countdown/payment-countdown.component';
import { StatusBadgeComponent } from '../../shared/components/status-badge/status-badge.component';
import { LocalDatePipe } from '../../shared/pipes/local-date.pipe';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { openReviewDialog } from './review-dialog/review-dialog.component';
import { DeliveryTrackerComponent } from '../../shared/components/delivery-tracker/delivery-tracker.component';
import { openReselectDialog } from './reselect-dialog.component';
import { openEarlyReturnDialog } from './rental-dialogs/early-return-dialog.component';
import { openReturnDialog } from './rental-dialogs/return-dialog.component';

import { Delivery } from '../../core/models';
import { DeliveryService } from '../../core/services/delivery.service';
import { isReselectExpired } from '../../core/utils/delivery.utils';

export type Perspective = 'customer' | 'owner';
type Filter = 'open' | 'all';

/** عنصر معروض: الطلب + عنوانه (اسم المنتج أو الخدمة) + مهلة الدفع الافتراضية للموافقة. */
interface Row {
  r: AnyRequest;
  title: string;
  defaultHours: number;
  /** رمز QR المنتج (للتأجير): يُمسح عند التسليم والإرجاع. */
  qrCode?: string;
}

/**
 * قائمة الطلبات: مكوّن واحد للعميل (طلباتي، تأجيراتي، حجوزاتي) وللمالك (طلبات الشراء، التأجيرات، الحجوزات).
 * يقرأ kind و perspective من route.data. عند التحميل يطبّق الإلغاء الكسول. [الدليل §2 + ملحق §2]
 * التأجير: العقد والتسليم بـ QR والإرجاع المبكر والاستلام مع تسوية التأمين. [ملحق §7]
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
    DeliveryTrackerComponent,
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
  private readonly payments = inject(PaymentService);
  private readonly deliveryService = inject(DeliveryService);
  private readonly bookingChanges = inject(BookingChangeService);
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
  protected readonly deliveries = signal<Delivery[]>([]);
  /** الطلبات التي عكس العميل حالتها الافتراضية (مفتوح للنشطة، مغلق للمنتهية). */
  protected readonly tracking = signal<Set<string>>(new Set());

  protected trackingOpen(id: string, d: Delivery): boolean {
    const active = d.status !== 'Delivered' && d.status !== 'Cancelled';
    return active !== this.tracking().has(id);
  }

  protected toggleTracking(id: string): void {
    this.tracking.update((s) => {
      const n = new Set(s);
      if (!n.delete(id)) n.add(id);
      return n;
    });
  }
  protected readonly isOwner = computed(() => this.perspective() === 'owner');

  ngOnInit(): void {
    const user = this.auth.currentUser();
    if (!user) return;
    const kind = this.kind();
    const field = this.isOwner() ? (kind === 'booking' ? 'providerId' : 'companyId') : 'customerId';
    // الإلغاء الكسول لمهلة اختيار شركة بديلة يسبق قراءة الطلبات، فتظهر حالتها المحدثة.
    const deliveries$: Observable<Delivery[]> =
      kind === 'booking'
        ? of([])
        : (this.isOwner()
            ? this.deliveryService.forOwner(user.id)
            : this.deliveryService.forCustomer(user.id)
          ).pipe(catchError(() => of([] as Delivery[])));
    deliveries$
      .pipe(
        tap((list) => this.deliveries.set(list)),
        switchMap(() => this.api(kind).getAll({ [field]: user.id })),
        // تعديل حجز لم يُدفع فرقه يتراجع أولاً، ثم الإلغاء الكسول. [ملحق §8]
        switchMap((list) =>
          kind === 'booking'
            ? (this.bookingChanges.revertOverdue(list as Booking[]) as Observable<AnyRequest[]>)
            : of(list),
        ),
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

  protected chatLink(r: AnyRequest): string {
    return chatLink(this.kind(), r.id);
  }

  /** تعديل حجز بفرق موجب لم يُدفع بعد. [ملحق §8] */
  protected unpaidChange(r: AnyRequest) {
    if (this.kind() !== 'booking') return null;
    const c = pendingChange(r as Booking);
    return c && c.extraCost > 0 ? c : null;
  }

  /** طلبات الباقة الواحدة: عددها وحالتها المعروضة (أبطأ حالة). [ملحق §9] */
  protected bundleOf(r: AnyRequest): { count: number; status: RequestStatus } | null {
    if (!r.bundleId) return null;
    const members = this.rows().filter((x) => x.r.bundleId === r.bundleId);
    return { count: members.length, status: bundleStatus(members.map((x) => x.r.status)) };
  }

  protected showCountdown(r: AnyRequest): boolean {
    return r.status === 'AwaitingPayment' && !!r.paymentDeadline && !isPaymentOverdue(r);
  }

  protected canCancel(r: AnyRequest): boolean {
    return !this.isOwner() && (r.status === 'Pending' || r.status === 'AwaitingPayment');
  }

  /** رحلة التوصيل الأحدث لهذا الطلب (توصيل أو استلام)، وللاستلام لمعرفة هل طُلب. */
  protected deliveryOf(
    r: AnyRequest,
    purpose: 'delivery' | 'pickup' = 'delivery',
  ): Delivery | null {
    return (
      this.deliveries()
        .filter((d) => d.purpose === purpose && d.requestIds.includes(r.id))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0] ?? null
    );
  }

  protected canReselect(r: AnyRequest): boolean {
    const d = this.deliveryOf(r);
    return !this.isOwner() && d?.status === 'Rejected' && !isReselectExpired(d);
  }

  /** استلام التأجير بعد التسليم: يطلبه المالك من شركة التوصيل نفسها. */
  protected canRequestPickup(r: AnyRequest): boolean {
    return (
      this.isOwner() &&
      this.kind() === 'rental' &&
      (r.status === 'Delivered' || r.status === 'EarlyReturnRequested') &&
      this.deliveryOf(r)?.status === 'Delivered' &&
      !this.deliveryOf(r, 'pickup')
    );
  }

  protected reselect(row: Row): void {
    const d = this.deliveryOf(row.r);
    const me = this.auth.currentUser();
    if (!d || !me) return;
    openReselectDialog(this.dialog, d).subscribe((companyId) => {
      if (!companyId) return;
      this.busyId.set(row.r.id);
      this.deliveryService.reselect(d.id, me.id, companyId).subscribe({
        next: () => this.afterDeliveryAction('delivery.reselected'),
        error: (err: unknown) => {
          this.busyId.set(null);
          this.toast.error(flowErrorKey(err));
        },
      });
    });
  }

  protected requestPickup(row: Row): void {
    const d = this.deliveryOf(row.r);
    const me = this.auth.currentUser();
    if (!d || !me) return;
    this.busyId.set(row.r.id);
    this.deliveryService.requestPickup(d.id, me.id).subscribe({
      next: () => this.afterDeliveryAction('delivery.pickupRequested'),
      error: (err: unknown) => {
        this.busyId.set(null);
        this.toast.error(flowErrorKey(err));
      },
    });
  }

  private afterDeliveryAction(successKey: string): void {
    this.busyId.set(null);
    this.toast.success(successKey);
    this.ngOnInit();
  }

  protected canComplete(r: AnyRequest): boolean {
    if (!this.isOwner()) return false;
    if (this.kind() === 'order') return r.status === 'Delivered' && !!r.paidAt;
    if (this.kind() === 'booking')
      return r.status === 'Confirmed' && bookingEndMoment(r as Booking) <= new Date();
    return r.status === 'Returned' && !this.hasUnpaidDue(r);
  }

  /** مبلغ مستحق بعد الإرجاع لم يُدفع بعد. [ملحق §7.3] */
  protected hasUnpaidDue(r: AnyRequest): boolean {
    const x = r as Rental;
    return this.kind() === 'rental' && (x.amountDue ?? 0) > 0 && !x.duePaidAt;
  }

  protected canRequestEarly(r: AnyRequest): boolean {
    const x = r as Rental;
    return (
      !this.isOwner() &&
      this.kind() === 'rental' &&
      r.status === 'Delivered' &&
      x.endDate > x.startDate
    );
  }

  protected canReceive(r: AnyRequest): boolean {
    return (
      this.isOwner() &&
      this.kind() === 'rental' &&
      (r.status === 'Delivered' || r.status === 'EarlyReturnRequested')
    );
  }

  protected canReview(r: AnyRequest): boolean {
    if (this.isOwner() || r.status !== 'Completed') return false;
    // تقييم واحد لكل باقة: يظهر على أول طلب مكتمل منها فقط. [ملحق §9]
    if (!r.bundleId) return true;
    const first = this.rows()
      .map((x) => x.r)
      .filter((x) => x.bundleId === r.bundleId && x.status === 'Completed')
      .sort((a, b) => a.id.localeCompare(b.id))[0];
    return first?.id === r.id;
  }

  protected review(row: Row): void {
    const me = this.auth.currentUser();
    if (!me) return;
    openReviewDialog(this.dialog, {
      kind: this.kind(),
      request: row.r,
      customerId: me.id,
      title: row.title,
    });
  }

  protected viewContract(row: Row): void {
    openContractDialog(this.dialog, row.r as Rental, row.title);
  }

  protected requestEarly(row: Row): void {
    openEarlyReturnDialog(this.dialog, row.r as Rental).subscribe(
      (date) =>
        date &&
        this.run(row, this.flow.requestEarlyReturn(row.r.id, date), 'rentalFlow.earlyRequested'),
    );
  }

  protected rejectEarly(row: Row): void {
    openConfirmDialog(this.dialog, {
      title: 'rentalFlow.rejectEarlyTitle',
      message: 'rentalFlow.rejectEarlyMessage',
      confirmText: 'rentalFlow.rejectEarly',
      danger: true,
    }).subscribe(
      (ok) =>
        ok && this.run(row, this.flow.rejectEarlyReturn(row.r.id), 'rentalFlow.earlyRejected'),
    );
  }

  protected receive(row: Row): void {
    openReturnDialog(this.dialog, this.dialogData(row)).subscribe(
      (check) =>
        check && this.run(row, this.flow.receiveReturn(row.r.id, check), 'rentalFlow.returned'),
    );
  }

  protected payDue(row: Row): void {
    openConfirmDialog(this.dialog, {
      title: 'rentalFlow.payDueTitle',
      message: 'rentalFlow.payDueMessage',
      confirmText: 'pay.confirm',
    }).subscribe(
      (ok) => ok && this.run(row, this.payments.payDue(row.r.id, 'Card'), 'rentalFlow.duePaid'),
    );
  }

  private dialogData(row: Row) {
    return { rental: row.r as Rental, title: row.title, qrCode: row.qrCode ?? '' };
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

  protected complete(row: Row): void {
    this.run(row, this.flow.complete(this.kind(), row.r.id), 'requests.completed');
  }

  private run(row: Row, action$: Observable<AnyRequest>, successKey: string): void {
    this.busyId.set(row.r.id);
    action$.subscribe({
      next: (updated) => {
        this.replace([updated]);
        this.busyId.set(null);
        this.toast.success(successKey);
        // الإجراء على طلب من باقة يشمل كل طلباتها، فنعيد قراءتها كلها. [ملحق §9]
        if (updated.bundleId) {
          this.api(this.kind())
            .getAll({ bundleId: updated.bundleId }, { context: silentContext() })
            .subscribe((list) => this.replace(list));
        }
      },
      error: (err: unknown) => {
        this.busyId.set(null);
        this.toast.error(flowErrorKey(err));
      },
    });
  }

  // ===== داخلي =====

  private replace(updated: AnyRequest[]): void {
    this.rows.update((rows) =>
      rows.map((x) => {
        const u = updated.find((r) => r.id === x.r.id);
        return u ? { ...x, r: u } : x;
      }),
    );
  }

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
          ? this.productsApi
              .getById(id)
              .pipe(
                map((p) => ({ id, name: p.name, hours: 24, qr: p.qrCode as string | undefined })),
              )
          : this.servicesApi.getById(id).pipe(
              map((s) => ({
                id,
                name: s.name,
                hours: s.paymentDeadlineHours || 24,
                qr: undefined,
              })),
            ),
      )
      .map((lookup$) => lookup$.pipe(catchError(() => of(null)))); // عنصر محذوف لا يوقف القائمة، ويظهر «—».
    return forkJoin(lookups).pipe(
      map((found) => {
        const byId = new Map(found.filter((f) => f !== null).map((f) => [f.id, f]));
        return list.map((r) => {
          const f = byId.get(
            kind === 'rental' ? (r as Rental).productId : (r as Booking).serviceId,
          );
          return { r, title: f?.name ?? '—', defaultHours: f?.hours ?? 24, qrCode: f?.qr };
        });
      }),
    );
  }

  private api(kind: RequestKind): BaseApiService<AnyRequest> {
    const apis = { order: this.ordersApi, rental: this.rentalsApi, booking: this.bookingsApi };
    return apis[kind] as unknown as BaseApiService<AnyRequest>;
  }
}
