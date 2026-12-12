import { CityNamePipe } from '../../../shared/pipes/city-name.pipe';
import { LocalDatePipe } from '../../../shared/pipes/local-date.pipe';
import { ImageFallbackDirective } from '../../../shared/directives/image-fallback.directive';
import { DetailIconComponent } from '../../../shared/components/detail-icon/detail-icon.component';
import {
  LatLng,
  LocationPickerComponent,
} from '../../../shared/components/location-picker/location-picker.component';
import { Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatRadioModule } from '@angular/material/radio';
import { MatSelectModule } from '@angular/material/select';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { switchMap } from 'rxjs';
import { Address, Package, Product, RequestKind, ServiceItem, User } from '../../../core/models';
import { DeliveryService } from '../../../core/services/delivery.service';
import { commonCompanyIds, DeliveryQuote, JORDAN_CITIES } from '../../../core/utils/delivery.utils';
import { DeliveryPickerComponent } from '../../../shared/components/delivery-picker/delivery-picker.component';
import { UsersApiService } from '../../../core/services/api';
import { AuthService } from '../../../core/services/auth.service';
import {
  PackageQuote,
  PackageService,
  packageKind,
  quoteRentPackage,
  quoteSalePackage,
  quoteServicePackage,
} from '../../../core/services/package.service';
import { ToastService } from '../../../core/services/toast.service';
import { addDays, todayLocal } from '../../../core/utils/date.utils';
import { customerLink, flowErrorKey } from '../../../core/utils/request.utils';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';
import {
  dateRangeValidator,
  futureDateValidator,
  timeRangeValidator,
} from '../../../shared/validators';
import { scrollToFirstInvalid } from '../../../core/utils/form-focus.utils';

/**
 * نموذج طلب الباقة المباشر (لا يمر بالسلة). المدخلات حسب نوع الباقة:
 * شركة بيع: العنوان. شركة تأجير: التواريخ والعنوان. مزوّد: التاريخ والأوقات والضيوف. [ملحق §9]
 */
@Component({
  selector: 'app-package-request-page',
  imports: [
    CityNamePipe,
    LocalDatePipe,
    ImageFallbackDirective,
    DetailIconComponent,
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatInputModule,
    MatRadioModule,
    MatSelectModule,
    TranslatePipe,
    LocationPickerComponent,
    MoneyPipe,
    EmptyStateComponent,
    DeliveryPickerComponent,
  ],
  templateUrl: './package-request.page.html',
  styleUrls: [
    '../detail-page.scss',
    '../detail-fields.scss',
    '../request-form.scss',
    './package-request.page.scss',
  ],
})
export class PackageRequestPage implements OnInit {
  protected readonly location = signal<LatLng | null>(null);
  protected readonly cities = JORDAN_CITIES;
  private readonly packages = inject(PackageService);
  private readonly auth = inject(AuthService);
  private readonly usersApi = inject(UsersApiService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly delivery = inject(DeliveryService);

  readonly id = input.required<string>();

  protected readonly pkg = signal<Package | null>(null);
  protected readonly kind = computed<RequestKind | null>(() =>
    this.pkg() ? packageKind(this.pkg()!) : null,
  );
  protected readonly notFound = signal(false);
  protected readonly sending = signal(false);
  private readonly products = signal<Product[]>([]);
  private readonly services = signal<ServiceItem[]>([]);

  protected readonly today = todayLocal();
  protected readonly tomorrow = addDays(this.today, 1);

  protected readonly addresses = computed<Address[]>(
    () => this.auth.currentUser()?.addresses ?? [],
  );
  protected readonly showAddressForm = signal(false);
  protected readonly savingAddress = signal(false);

  protected readonly form = new FormGroup(
    {
      addressId: new FormControl(this.addresses()[0]?.id ?? '', { nonNullable: true }),
      startDate: new FormControl(this.tomorrow, {
        nonNullable: true,
        validators: futureDateValidator(1),
      }),
      endDate: new FormControl(this.tomorrow, { nonNullable: true }),
      date: new FormControl(this.today, { nonNullable: true, validators: futureDateValidator(0) }),
      startTime: new FormControl('18:00', { nonNullable: true }),
      endTime: new FormControl('22:00', { nonNullable: true }),
      guests: new FormControl(1, { nonNullable: true }),
      location: new FormControl('', { nonNullable: true, validators: Validators.maxLength(200) }),
      notes: new FormControl('', { nonNullable: true, validators: Validators.maxLength(500) }),
    },
    {
      validators: [
        dateRangeValidator('startDate', 'endDate'),
        timeRangeValidator('startTime', 'endTime'),
      ],
    },
  );

  protected readonly addressForm = new FormGroup({
    label: new FormControl('', { nonNullable: true, validators: Validators.required }),
    city: new FormControl('', { nonNullable: true, validators: Validators.required }),
    street: new FormControl('', { nonNullable: true, validators: Validators.required }),
  });

  protected readonly companies = signal<User[]>([]);
  protected readonly offer = signal<DeliveryQuote | null>(null);
  /** التركيب اختياري في الباقات الشرائية (إجباري في التأجير). */
  protected readonly setup = signal(false);
  protected readonly hasSetupItems = computed(() =>
    this.products().some((x) => (x.setupFee ?? 0) > 0),
  );
  /** الشركات المسموحة لكل منتجات الباقة معاً: رحلة واحدة. */
  protected readonly allowedIds = computed(() =>
    commonCompanyIds(this.products().map((x) => x.deliveryCompanyIds ?? [])),
  );
  private readonly addressIdValue = signal('');
  protected readonly city = computed(
    () => this.addresses().find((a) => a.id === this.addressIdValue())?.city ?? '',
  );

  private readonly value = toSignal(this.form.valueChanges, {
    initialValue: this.form.getRawValue(),
  });

  /** السعر المعروض قبل الإرسال، بنفس دوال الخدمة. */
  protected readonly quote = computed<PackageQuote | null>(() => {
    const p = this.pkg();
    const v = this.value();
    if (!p) return null;
    try {
      const extras = { deliveryFee: this.offer()?.fee ?? 0, setup: this.setup() };
      if (this.kind() === 'order') return quoteSalePackage(p, this.products(), extras);
      if (this.kind() === 'rental') {
        if (!v.startDate || !v.endDate || v.endDate < v.startDate) return null;
        return quoteRentPackage(p, this.products(), v.startDate, v.endDate, extras);
      }
      if (!v.startTime || !v.endTime) return null;
      return quoteServicePackage(p, this.services(), {
        startTime: v.startTime,
        endTime: v.endTime,
        guests: Number(v.guests) || 0,
      });
    } catch {
      return null; // بند حُذف من الكتالوج
    }
  });

  ngOnInit(): void {
    this.delivery.companies().subscribe((list) => this.companies.set(list));
    this.addressIdValue.set(this.form.controls.addressId.value);
    this.form.controls.addressId.valueChanges.subscribe((id) => this.addressIdValue.set(id));
    this.packages
      .getById(this.id())
      .pipe(switchMap((p) => (this.pkg.set(p), this.packages.itemsOf(p))))
      .subscribe({
        next: ({ products, services }) => {
          const p = this.pkg()!;
          if (!p.active || products.length + services.length < p.items.length) {
            this.notFound.set(true);
            return;
          }
          this.products.set(products);
          this.services.set(services);
          this.setupFor(p);
        },
        error: () => this.notFound.set(true),
      });
  }

  /** الحقول غير المستخدمة لهذا النوع تُعطَّل حتى لا تمنع الإرسال. */
  private setupFor(p: Package): void {
    const c = this.form.controls;
    const kind = packageKind(p);
    if (kind === 'booking') {
      c.addressId.disable();
      c.startDate.disable();
      c.endDate.disable();
      c.guests.setValidators([
        Validators.required,
        Validators.min(1),
        Validators.max(p.attendees),
        Validators.pattern(/^\d+$/),
      ]);
      c.guests.setValue(Math.min(p.attendees, 50));
    } else {
      c.addressId.setValidators(Validators.required);
      for (const k of ['date', 'startTime', 'endTime', 'guests', 'location', 'notes'] as const)
        c[k].disable();
      if (kind === 'order') {
        c.startDate.disable();
        c.endDate.disable();
      }
    }
    this.form.updateValueAndValidity();
  }

  protected saveAddress(): void {
    const user = this.auth.currentUser();
    if (!user || this.addressForm.invalid) return;
    const v = this.addressForm.getRawValue();
    const address: Address = {
      id: crypto.randomUUID(),
      label: v.label.trim(),
      city: v.city.trim(),
      street: v.street.trim(),
      ...(this.location() ?? {}),
    };
    this.savingAddress.set(true);
    this.usersApi.patch(user.id, { addresses: [...(user.addresses ?? []), address] }).subscribe({
      next: (updated) => {
        this.auth.setCurrentUser(updated);
        this.form.controls.addressId.setValue(address.id);
        this.addressForm.reset();
        this.location.set(null);
        this.showAddressForm.set(false);
        this.savingAddress.set(false);
      },
      error: () => this.savingAddress.set(false),
    });
  }

  protected readonly sumPositive = (n: number): boolean => n > 0;
  protected setupTotal(): number {
    return this.quote()?.setup.reduce((a, b) => a + b, 0) ?? 0;
  }

  protected choose(offer: DeliveryQuote | null): void {
    this.offer.set(offer);
  }

  protected submit(): void {
    const user = this.auth.currentUser();
    const p = this.pkg();
    if (!user || !p) return;
    if (packageKind(p) !== 'booking' && !this.offer()) {
      this.toast.error('errors.flow.NO_DELIVERY_COMPANY');
      return;
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.toast.error('validation.fixErrors');
      scrollToFirstInvalid();
      return;
    }
    const v = this.form.getRawValue();
    const kind = packageKind(p);
    this.sending.set(true);
    this.packages
      .request(p, user.id, {
        ...(kind !== 'booking'
          ? {
              addressId: v.addressId,
              deliveryCandidateIds: this.offer()!.candidateIds,
              deliveryCity: this.city(),
              deliveryFee: this.offer()!.fee,
              setup: this.setup(),
            }
          : {}),
        ...(kind === 'rental' ? { startDate: v.startDate, endDate: v.endDate } : {}),
        ...(kind === 'booking'
          ? {
              date: v.date,
              startTime: v.startTime,
              endTime: v.endTime,
              guests: Number(v.guests),
              location: v.location,
              notes: v.notes,
            }
          : {}),
      })
      .subscribe({
        next: () => {
          this.toast.success('packages.sent');
          void this.router.navigateByUrl(customerLink(kind));
        },
        error: (err: unknown) => {
          this.sending.set(false);
          this.toast.error(flowErrorKey(err));
        },
      });
  }
}
