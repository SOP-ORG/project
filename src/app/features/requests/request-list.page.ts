import { Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { catchError, forkJoin, map, Observable, of, switchMap, tap } from 'rxjs';
import { Booking, Order, Rental, RequestKind, RequestStatus, User } from '../../core/models';
import { silentContext } from '../../core/http/http-context';
import { liveRefresh } from '../../core/utils/live-refresh';
import { bundleStatus } from '../../core/services/package.service';
import {
  BaseApiService,
  BookingsApiService,
  OrdersApiService,
  ProductsApiService,
  RentalsApiService,
  ServicesApiService,
  UsersApiService,
} from '../../core/services/api';
import { AuthService } from '../../core/services/auth.service';
import { BookingChangeService, pendingChange } from '../../core/services/booking-change.service';
import { availableForPeriod } from '../../core/services/availability.service';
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
import { openEarlyReturnDialog } from './rental-dialogs/early-return-dialog.component';
import { openReturnDialog } from './rental-dialogs/return-dialog.component';

import { Delivery } from '../../core/models';
import { companyPreviewRentals } from '../company/company-preview-rentals';
import { productDisplayName } from '../company/products/sample-product-display';
import { DeliveryService } from '../../core/services/delivery.service';
import { daysInclusive } from '../../core/utils/date.utils';
import { ImageFallbackDirective } from '../../shared/directives/image-fallback.directive';
import { CityNamePipe } from '../../shared/pipes/city-name.pipe';
import { costLines } from './request-detail.utils';

export type Perspective = 'customer' | 'owner';
type Filter = 'open' | 'all';

/** عنصر معروض: الطلب + عنوانه (اسم المنتج أو الخدمة) + مهلة الدفع الافتراضية للموافقة. */
interface Row {
  r: AnyRequest;
  title: string;
  defaultHours: number;
  /** رمز QR المنتج (للتأجير): يُمسح عند التسليم والإرجاع. */
  qrCode?: string;
  /** Available stock for this rental's dates, checked when the company loads its request list. */
  availableQuantity?: number;
}

/**
 * مع id في المسار (me/orders/:id ...) تصبح الصفحة صفحة تفاصيل طلب واحد بنفس إجراءاته. [الدليل #15، #35]
 *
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
    ImageFallbackDirective,
    CityNamePipe,
  ],
  templateUrl: './request-list.page.html',
  styleUrls: ['../owner/owner-list.scss', './request-detail.scss'],
})
export class RequestListPage implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly flow = inject(RequestFlowService);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly deliveryService = inject(DeliveryService);
  private readonly bookingChanges = inject(BookingChangeService);
  private readonly ordersApi = inject(OrdersApiService);
  private readonly rentalsApi = inject(RentalsApiService);
  private readonly bookingsApi = inject(BookingsApiService);
  private readonly productsApi = inject(ProductsApiService);
  private readonly servicesApi = inject(ServicesApiService);
  private readonly usersApi = inject(UsersApiService);

  readonly kind = input<RequestKind>('order');
  readonly perspective = input<Perspective>('customer');
  /** معرّف الطلب من المسار: وجوده يعني صفحة التفاصيل. */
  readonly id = input<string>();

  protected readonly detail = computed(() => !!this.id());
  /** الطرف الآخر في صفحة التفاصيل: الشركة أو المزوّد للعميل، والعميل للمالك. */
  protected readonly counterpart = signal<User | null>(null);
  /** العميل صاحب الطلب (لعنوان التوصيل). */
  protected readonly customer = signal<User | null>(null);
  protected readonly costLines = costLines;
  protected readonly daysInclusive = daysInclusive;

  protected readonly isCompanyOwner = computed(
    () => this.isOwner() && this.auth.currentUser()?.role === 'Company',
  );
  protected readonly previewRentals = companyPreviewRentals();
  protected readonly showPreview = signal(true);
  protected readonly rows = signal<Row[]>([]);
  protected readonly loaded = signal(false);
  protected readonly busyId = signal<string | null>(null);
  protected readonly filter = signal<Filter>('open');

  protected readonly visible = computed(() => {
    const id = this.id();
    if (id) return this.rows().filter((x) => x.r.id === id);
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

  constructor() {
    // الطرف الآخر يغيّر الحالة (دفع العميل، تسليم العامل)، فنحدّثها دون تحديث الصفحة.
    liveRefresh(() => this.refresh());
  }

  /** تحديث صامت للحالات. طلب جديد أو محذوف يعيد التحميل الكامل. */
  private refresh(): void {
    const user = this.auth.currentUser();
    if (!user || !this.loaded() || this.busyId()) return;
    const kind = this.kind();
    const opts = { context: silentContext() };
    const field = this.isOwner() ? (kind === 'booking' ? 'providerId' : 'companyId') : 'customerId';
    const deliveries$: Observable<Delivery[] | null> =
      kind === 'booking'
        ? of(null)
        : this.isOwner()
          ? this.deliveryService.forOwner(user.id, opts)
          : this.deliveryService.forCustomer(user.id, opts);
    forkJoin([deliveries$, this.api(kind).getAll({ [field]: user.id }, opts)])
      .pipe(catchError(() => of(null)))
      .subscribe((res) => {
        if (!res || this.busyId()) return;
        const [deliveries, list] = res;
        if (deliveries) this.deliveries.set(deliveries);
        const known = new Set(this.rows().map((x) => x.r.id));
        if (list.length !== known.size || list.some((r) => !known.has(r.id))) {
          this.ngOnInit();
          return;
        }
        this.withTitles(kind, list).subscribe((rows) => this.rows.set(rows));
      });
  }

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
          this.loadParties();
        },
        // بدون هذا تبقى الصفحة في التحميل للأبد عند أي خطأ شبكة (الـ Toast يعرضه الـ interceptor).
        error: () => this.loaded.set(true),
      });
  }

  /** صفحة التفاصيل: بيانات الطرف الآخر والعميل (العنوان). مرة واحدة. */
  private loadParties(): void {
    const row = this.visible()[0];
    const me = this.auth.currentUser();
    if (!this.detail() || !row || !me || this.counterpart()) return;
    const opts = { context: silentContext() };
    const get = (id: string) => this.usersApi.getById(id, opts).pipe(catchError(() => of(null)));
    if (this.isOwner()) {
      get(row.r.customerId).subscribe((u) => {
        this.customer.set(u);
        this.counterpart.set(u);
      });
    } else {
      this.customer.set(me);
      get(this.ownerId(row.r)).subscribe((u) => this.counterpart.set(u));
    }
  }

  /** العودة من صفحة التفاصيل إلى قائمتها (/me/orders/5 → /me/orders). */
  protected listUrl(): string {
    return this.router.url.split(/[?#]/)[0].replace(/\/[^/]+$/, '');
  }

  protected ownerId(r: AnyRequest): string {
    return this.kind() === 'booking' ? (r as Booking).providerId : (r as Order).companyId;
  }

  /** عنوان التوصيل كما في حساب العميل (قد يكون حُذف بعد الطلب). */
  protected addressOf(r: AnyRequest) {
    if (this.kind() === 'booking') return null;
    const id = (r as Order).addressId;
    return this.customer()?.addresses?.find((a) => a.id === id) ?? null;
  }

  /** رابط صفحة العنصر المطلوب: المنتج أو الخدمة حسب نوعها. */
  protected itemLink(r: AnyRequest): unknown[] {
    if (this.kind() === 'rental') return ['/products', (r as Rental).productId];
    const b = r as Booking;
    const base =
      b.serviceType === 'venue'
        ? '/venues'
        : b.serviceType === 'catering'
          ? '/catering'
          : '/services';
    return [base, b.serviceId];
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
  /**
   * الطلب نفسه سُلِّم (بتوقيع الطرفين) لكن مهمة التوصيل لم تُغلق بعد (محاولة انقطعت):
   * نعرض المرحلة الأخيرة «تم التسليم» كما يراها العميل في الطلب.
   */
  protected trackedDelivery(r: AnyRequest, d: Delivery): Delivery {
    const handed = ['Delivered', 'EarlyReturnRequested', 'Returned', 'Completed'].includes(
      r.status,
    );
    if (!handed || d.purpose !== 'delivery' || d.status === 'Delivered' || d.status === 'Cancelled')
      return d;
    return { ...d, status: 'Delivered' };
  }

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
    void this.router.navigate(['/pay', 'rental', row.r.id], { queryParams: { purpose: 'due' } });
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
    openApproveDialog(this.dialog, {
      mode: 'approve',
      defaultHours: row.defaultHours,
      customerId: row.r.customerId,
    }).subscribe((res) => {
      if (res?.mode === 'approve')
        this.run(row, this.flow.approve(this.kind(), row.r.id, res.hours), 'requests.approved');
    });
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
        this.refreshRentalAvailability();
        this.busyId.set(null);
        this.toast.success(successKey);
        // الإجراء على طلب من باقة يشمل كل طلباتها، فنعيد قراءتها كلها. [ملحق §9]
        if (updated.bundleId) {
          this.api(this.kind())
            .getAll({ bundleId: updated.bundleId }, { context: silentContext() })
            .subscribe((list) => {
              this.replace(list);
              this.refreshRentalAvailability();
            });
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

  private refreshRentalAvailability(): void {
    if (!this.isOwner() || this.kind() !== 'rental') return;
    this.withTitles('rental', this.rows().map((x) => x.r)).subscribe((rows) =>
      this.rows.set(rows),
    );
  }

  /** يضيف اسم المنتج أو الخدمة لكل طلب (بجلب كل معرّف مرة واحدة). */
  private withTitles(kind: RequestKind, list: AnyRequest[]): Observable<Row[]> {
    if (!list.length) return of([]);
    if (kind === 'order') {
      return of(
        list.map((r) => ({
          r,
          title: (r as Order).items
            .map((item) => {
              const name = this.isCompanyOwner() ? productDisplayName(item.name) : item.name;
              return `${name} × ${item.quantity}`;
            })
            .join(this.isCompanyOwner() ? ', ' : '، '),
          defaultHours: 24,
        })),
      );
    }
    const ids = [
      ...new Set(
        list.map((r) => (kind === 'rental' ? (r as Rental).productId : (r as Booking).serviceId)),
      ),
    ];
    if (kind === 'rental' && this.isOwner()) {
      const lookups = ids
        .map((id) => {
          const rental = list.find((r) => (r as Rental).productId === id) as Rental;
          return forkJoin({
            product: this.productsApi.getById(id),
            rentals: this.rentalsApi.getAll({ productId: id }),
            orders: this.ordersApi.getAll({ companyId: rental.companyId }),
          }).pipe(
            map((data) => ({ id, ...data })),
            catchError(() => of(null)),
          );
        });
      return forkJoin(lookups).pipe(
        map((found) => {
          const byId = new Map(found.filter((f) => f !== null).map((f) => [f.id, f]));
          return list.map((item) => {
            const r = item as Rental;
            const f = byId.get(r.productId);
            return {
              r: item,
              title:
                (this.isCompanyOwner() && f
                  ? productDisplayName(f.product.name)
                  : f?.product.name) ?? '—',
              defaultHours: 24,
              qrCode: f?.product.qrCode,
              availableQuantity: f
                ? availableForPeriod(
                    f.product,
                    f.rentals,
                    f.orders,
                    r.startDate,
                    r.endDate,
                    { excludeRentalId: r.id },
                  )
                : undefined,
            };
          });
        }),
      );
    }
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
          return {
            r,
            title: (this.isCompanyOwner() && f ? productDisplayName(f.name) : f?.name) ?? '—',
            defaultHours: f?.hours ?? 24,
            qrCode: f?.qr,
          };
        });
      }),
    );
  }

  private api(kind: RequestKind): BaseApiService<AnyRequest> {
    const apis = { order: this.ordersApi, rental: this.rentalsApi, booking: this.bookingsApi };
    return apis[kind] as unknown as BaseApiService<AnyRequest>;
  }
}
