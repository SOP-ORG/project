import { Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { catchError, forkJoin, map, Observable, of } from 'rxjs';
import { User } from '../../../core/models';
import { silentContext } from '../../../core/http/http-context';
import { AccountAdminService, AccountEdit } from '../../../core/services/account-admin.service';
import {
  BookingsApiService,
  OrdersApiService,
  ProductsApiService,
  RentalsApiService,
  ReviewsApiService,
  ServicesApiService,
  UsersApiService,
} from '../../../core/services/api';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';
import { PHONE_PATTERN } from '../../../core/utils/account.utils';
import { flowErrorKey } from '../../../core/utils/request.utils';
import { openConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge.component';
import { CityNamePipe } from '../../../shared/pipes/city-name.pipe';
import { LocalDatePipe } from '../../../shared/pipes/local-date.pipe';
import { initials, ROLE_ICONS, ROLE_TONES } from './user-display';

/** رقم في ملخص نشاط الحساب. */
interface Activity {
  key: string;
  icon: string;
  value: number;
}

const BUSINESS_ROLES = ['Company', 'ServiceProvider', 'DeliveryCompany'];

/**
 * تفاصيل مستخدم للأدمن: بياناته ونشاطه وعناوينه، وتعديل الاسم والهاتف والملف التجاري،
 * وتعليق الحساب أو إعادة تفعيله. البريد مربوط بتسجيل الدخول فلا يُعدَّل، وحساب الأدمن للعرض فقط.
 * [الدليل #52: Manage Users]
 */
@Component({
  selector: 'app-admin-user-detail-page',
  imports: [
    RouterLink,
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatIconModule,
    TranslatePipe,
    LocalDatePipe,
    CityNamePipe,
    StatusBadgeComponent,
    EmptyStateComponent,
  ],
  templateUrl: './user-detail.page.html',
  styleUrl: './user-detail.page.scss',
})
export class UserDetailPage implements OnInit {
  private readonly usersApi = inject(UsersApiService);
  private readonly ordersApi = inject(OrdersApiService);
  private readonly rentalsApi = inject(RentalsApiService);
  private readonly bookingsApi = inject(BookingsApiService);
  private readonly productsApi = inject(ProductsApiService);
  private readonly servicesApi = inject(ServicesApiService);
  private readonly reviewsApi = inject(ReviewsApiService);
  private readonly accounts = inject(AccountAdminService);
  private readonly auth = inject(AuthService);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(ToastService);

  readonly id = input.required<string>();

  protected readonly user = signal<User | null>(null);
  protected readonly notFound = signal(false);
  protected readonly busy = signal(false);
  protected readonly activity = signal<Activity[] | null>(null);
  protected readonly initials = initials;
  protected readonly roleIcons = ROLE_ICONS;
  protected readonly roleTones = ROLE_TONES;

  protected readonly isBusiness = computed(() => {
    const u = this.user();
    return !!u?.business && BUSINESS_ROLES.includes(u.role);
  });
  /** حساب أدمن أو حسابك: للعرض فقط. */
  protected readonly readOnly = computed(() => {
    const u = this.user();
    return !u || u.role === 'Admin' || u.id === this.auth.currentUser()?.id;
  });
  /** ملف عام يمكن فتحه: شركة أو مزوّد معتمد. */
  protected readonly publicProfile = computed(() => {
    const u = this.user();
    return (
      !!u?.business &&
      u.status === 'Approved' &&
      (u.role === 'Company' || u.role === 'ServiceProvider')
    );
  });

  private readonly required = [Validators.required, Validators.pattern(/\S/)];
  protected readonly form = new FormGroup({
    fullName: new FormControl('', {
      nonNullable: true,
      validators: [...this.required, Validators.maxLength(80)],
    }),
    phone: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern(PHONE_PATTERN)],
    }),
    businessName: new FormControl('', { nonNullable: true }),
    city: new FormControl('', { nonNullable: true }),
    location: new FormControl('', { nonNullable: true }),
    website: new FormControl('', { nonNullable: true }),
    description: new FormControl('', { nonNullable: true }),
  });

  ngOnInit(): void {
    this.usersApi.getById(this.id()).subscribe({
      next: (u) => {
        this.show(u);
        this.loadActivity(u);
      },
      error: () => this.notFound.set(true),
    });
  }

  private show(u: User): void {
    this.user.set(u);
    const c = this.form.controls;
    c.businessName.setValidators(
      this.isBusiness() ? [...this.required, Validators.maxLength(100)] : [],
    );
    this.form.reset({
      fullName: u.fullName,
      phone: u.phone,
      businessName: u.business?.name ?? '',
      city: u.business?.city ?? '',
      location: u.business?.location ?? '',
      website: u.business?.website ?? '',
      description: u.business?.description ?? '',
    });
    if (this.readOnly()) this.form.disable();
    else this.form.enable();
  }

  /** أرقام النشاط حسب الدور. خطأ في أي مصدر يُخفي الملخص بدل أرقام ناقصة. */
  private loadActivity(u: User): void {
    const opts = { context: silentContext() };
    const count = <T>(src: Observable<T[]>, key: string, icon: string) =>
      src.pipe(map((list): Activity => ({ key, icon, value: list.length })));
    let sources: Observable<Activity>[] = [];
    if (u.role === 'Customer') {
      sources = [
        count(
          this.ordersApi.getAll({ customerId: u.id }, opts),
          'adminUser.orders',
          'shopping_bag',
        ),
        count(
          this.rentalsApi.getAll({ customerId: u.id }, opts),
          'adminUser.rentals',
          'event_repeat',
        ),
        count(this.bookingsApi.getAll({ customerId: u.id }, opts), 'adminUser.bookings', 'event'),
        count(this.reviewsApi.getAll({ customerId: u.id }, opts), 'adminUser.reviews', 'star'),
      ];
    } else if (u.role === 'Company') {
      sources = [
        count(
          this.productsApi.getAll({ companyId: u.id }, opts),
          'adminUser.products',
          'inventory_2',
        ),
        count(
          this.ordersApi.getAll({ companyId: u.id }, opts),
          'adminUser.ordersReceived',
          'shopping_bag',
        ),
        count(
          this.rentalsApi.getAll({ companyId: u.id }, opts),
          'adminUser.rentalsReceived',
          'event_repeat',
        ),
      ];
    } else if (u.role === 'ServiceProvider') {
      sources = [
        count(
          this.servicesApi.getAll({ providerId: u.id }, opts),
          'adminUser.services',
          'design_services',
        ),
        count(
          this.bookingsApi.getAll({ providerId: u.id }, opts),
          'adminUser.bookingsReceived',
          'event',
        ),
      ];
    }
    if (!sources.length) {
      this.activity.set([]);
      return;
    }
    forkJoin(sources)
      .pipe(catchError(() => of(null)))
      .subscribe((list) => this.activity.set(list));
  }

  protected save(): void {
    const u = this.user();
    if (!u || this.readOnly()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.toast.error('validation.fixErrors');
      return;
    }
    const v = this.form.getRawValue();
    const edit: AccountEdit = { fullName: v.fullName, phone: v.phone };
    if (this.isBusiness()) {
      edit.business = {
        name: v.businessName,
        city: v.city,
        location: v.location,
        website: v.website,
        description: v.description,
      };
    }
    this.busy.set(true);
    this.accounts.updateDetails(u.id, edit).subscribe({
      next: (updated) => {
        this.busy.set(false);
        this.show(updated);
        this.toast.success('adminUser.saved');
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.toast.error(flowErrorKey(err));
      },
    });
  }

  protected suspend(): void {
    const u = this.user();
    if (!u) return;
    openConfirmDialog(this.dialog, {
      title: 'admin.suspendTitle',
      message: 'admin.suspendMessage',
      confirmText: 'admin.suspend',
      danger: true,
    }).subscribe((ok) => ok && this.run(this.accounts.suspend(u), 'admin.suspended'));
  }

  protected reactivate(): void {
    const u = this.user();
    if (u) this.run(this.accounts.reactivate(u), 'admin.approved');
  }

  private run(action$: Observable<User>, successKey: string): void {
    this.busy.set(true);
    action$.subscribe({
      next: (updated) => {
        this.busy.set(false);
        this.user.set(updated);
        this.toast.success(successKey);
      },
      error: () => {
        this.busy.set(false);
        this.toast.error('errors.generic');
      },
    });
  }
}
