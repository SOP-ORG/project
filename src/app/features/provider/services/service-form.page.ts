import { Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormArray,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { Category, EventType, ServiceItem, ServiceType } from '../../../core/models';
import { HasUnsavedChanges } from '../../../core/guards/unsaved-changes.guard';
import { CategoriesApiService, ServicesApiService } from '../../../core/services/api';
import { AuthService } from '../../../core/services/auth.service';
import { ListingService, ServiceInput } from '../../../core/services/listing.service';
import { ToastService } from '../../../core/services/toast.service';
import { flowErrorKey } from '../../../core/utils/request.utils';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { VoiceFillDirective } from '../../../shared/components/voice-fill/voice-fill.directive';
import { ImageUploaderComponent } from '../../../shared/components/image-uploader/image-uploader.component';
import { CategoryNamePipe } from '../../../shared/pipes/category-name.pipe';
import { positivePriceValidator, timeRangeValidator } from '../../../shared/validators';
import { scrollToFirstInvalid } from '../../../core/utils/form-focus.utils';
import { PricingAdvisorComponent } from '../../../shared/components/pricing-advisor/pricing-advisor.component';

type PricingModel = ServiceItem['pricingModel'];

/** يقسم نصاً مفصولاً بفواصل (عربية أو إنجليزية) إلى قائمة نظيفة. */
export function splitList(text: string): string[] {
  return text
    .split(/[,،\n]/)
    .map((x) => x.trim())
    .filter(Boolean);
}

/** حقول خاصة بالنوع: سعة القاعة إلزامية للقاعة، والحد الأدنى إلزامي للتموين، ويوم عمل واحد على الأقل. */
export function serviceTypeValidator(group: AbstractControl): ValidationErrors | null {
  const type = group.get('type')?.value as ServiceType;
  const int = (k: string) => {
    const v = group.get(k)?.value;
    return v !== null && v !== '' && Number.isInteger(Number(v)) && Number(v) >= 1;
  };
  const errors: ValidationErrors = {};
  if (type === 'venue' && !int('maxGuests')) errors['maxGuestsRequired'] = true;
  if (type === 'catering' && !int('minOrder')) errors['minOrderRequired'] = true;
  if (!(group.get('workingDays')?.value as number[] | undefined)?.length)
    errors['noWorkingDays'] = true;
  return Object.keys(errors).length ? errors : null;
}

const text = (max: number, required = false) =>
  new FormControl('', {
    nonNullable: true,
    validators: required
      ? [Validators.required, Validators.pattern(/\S/), Validators.maxLength(max)]
      : Validators.maxLength(max),
  });
const price = () =>
  new FormControl<number | null>(null, [
    Validators.required,
    positivePriceValidator,
    Validators.max(100000),
  ]);

const tierGroup = () =>
  new FormGroup({ name: text(60, true), price: price(), features: text(500) });
const menuGroup = () =>
  new FormGroup({ name: text(60, true), pricePerPerson: price(), items: text(500) });

/**
 * إضافة أو تعديل خدمة أو قاعة أو تموين. الحقول تتغير حسب النوع. [الدليل: ServiceFormPage + ملحق §6.2، §8]
 */
@Component({
  selector: 'app-service-form-page',
  imports: [
    VoiceFillDirective,
    PricingAdvisorComponent,
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    TranslatePipe,
    CategoryNamePipe,
    ImageUploaderComponent,
    EmptyStateComponent,
  ],
  templateUrl: './service-form.page.html',
  styleUrls: ['../../owner/listing-form.scss', './service-form.page.scss'],
})
export class ServiceFormPage implements OnInit, HasUnsavedChanges {
  private readonly auth = inject(AuthService);
  private readonly listings = inject(ListingService);
  private readonly servicesApi = inject(ServicesApiService);
  private readonly categoriesApi = inject(CategoriesApiService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  /** من المسار /:id/edit. */
  readonly id = input<string>();

  private readonly allCategories = signal<Category[]>([]);
  protected readonly notFound = signal(false);
  protected readonly saving = signal(false);
  protected readonly activeStage = signal(0);
  protected readonly stages = [
    'listing.basics',
    'listing.pricing',
    'catalog.tiers',
    'listing.schedule',
    'listing.images',
  ] as const;
  private saved = false;

  protected readonly types: ServiceType[] = ['service', 'venue', 'catering'];
  protected readonly eventTypeOptions: EventType[] = [
    'Wedding',
    'Conference',
    'Exhibition',
    'Birthday',
    'Graduation',
    'Other',
  ];
  protected readonly models: PricingModel[] = ['perBooking', 'perHour', 'perPerson'];
  /** 0 = الأحد. الأسماء من Intl حسب لغة الصفحة. */
  protected readonly days = [0, 1, 2, 3, 4, 5, 6].map((d) => ({
    value: d,
    label: new Intl.DateTimeFormat(document.documentElement.lang || 'ar', {
      weekday: 'long',
    }).format(new Date(2023, 0, 1 + d)),
  }));

  protected readonly form = new FormGroup(
    {
      name: text(100, true),
      description: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required, Validators.minLength(10), Validators.maxLength(2000)],
      }),
      type: new FormControl<ServiceType>('service', { nonNullable: true }),
      categoryId: new FormControl('', { nonNullable: true, validators: Validators.required }),
      pricingModel: new FormControl<PricingModel>('perBooking', { nonNullable: true }),
      basePrice: price(),
      capacity: new FormControl(1, {
        nonNullable: true,
        validators: [
          Validators.required,
          Validators.min(1),
          Validators.max(100),
          Validators.pattern(/^\d+$/),
        ],
      }),
      maxGuests: new FormControl<number | null>(null, [
        Validators.min(1),
        Validators.pattern(/^\d+$/),
      ]),
      minOrder: new FormControl<number | null>(null, [
        Validators.min(1),
        Validators.pattern(/^\d+$/),
      ]),
      amenities: text(500),
      /** أنواع الفعاليات المناسبة للقاعة (اختياري؛ فارغ = كل الأنواع). */
      eventTypes: new FormControl<EventType[]>([], { nonNullable: true }),
      coveredAreas: text(500),
      workingDays: new FormControl<number[]>([0, 1, 2, 3, 4], { nonNullable: true }),
      openTime: new FormControl('09:00', { nonNullable: true, validators: Validators.required }),
      closeTime: new FormControl('22:00', { nonNullable: true, validators: Validators.required }),
      paymentDeadlineHours: new FormControl(24, {
        nonNullable: true,
        validators: [
          Validators.required,
          Validators.min(1),
          Validators.max(72),
          Validators.pattern(/^\d+$/),
        ],
      }),
      bookingTerms: text(2000),
      tiers: new FormArray<ReturnType<typeof tierGroup>>([]),
      menu: new FormArray<ReturnType<typeof menuGroup>>([]),
      images: new FormControl<string[]>([], { nonNullable: true }),
    },
    { validators: [serviceTypeValidator, timeRangeValidator('openTime', 'closeTime')] },
  );

  protected readonly type = toSignal(this.form.controls.type.valueChanges, {
    initialValue: this.form.controls.type.value,
  });
  protected readonly categories = computed(() =>
    this.allCategories().filter((c) => c.appliesTo === this.type()),
  );
  protected readonly editing = computed(() => !!this.id());

  ngOnInit(): void {
    this.categoriesApi
      .getAll()
      .subscribe((list) => this.allCategories.set(list.filter((c) => c.appliesTo !== 'product')));
    // تغيير النوع يُفرغ التصنيف لأن تصنيفات كل نوع مختلفة.
    this.form.controls.type.valueChanges.subscribe((type) => {
      const current = this.allCategories().find(
        (c) => c.id === this.form.controls.categoryId.value,
      );
      if (current && current.appliesTo !== type) this.form.controls.categoryId.setValue('');
    });

    const id = this.id();
    if (!id) return;
    this.servicesApi.getById(id).subscribe({
      next: (s) => {
        if (s.providerId !== this.auth.currentUser()?.id) {
          this.notFound.set(true);
          return;
        }
        s.tiers.forEach(() => this.tiers.push(tierGroup()));
        (s.menu ?? []).forEach(() => this.menu.push(menuGroup()));
        this.form.reset({
          ...s,
          maxGuests: s.maxGuests ?? null,
          minOrder: s.minOrder ?? null,
          amenities: (s.amenities ?? []).join('، '),
          eventTypes: s.eventTypes ?? [],
          coveredAreas: s.coveredAreas.join('، '),
          bookingTerms: s.bookingTerms ?? '',
          tiers: s.tiers.map((t) => ({ ...t, features: t.features.join('، ') })),
          menu: (s.menu ?? []).map((m) => ({ ...m, items: m.items.join('، ') })),
        });
      },
      error: () => this.notFound.set(true),
    });
  }

  hasUnsavedChanges(): boolean {
    return this.form.dirty && !this.saved;
  }

  protected get tiers() {
    return this.form.controls.tiers;
  }

  protected get menu() {
    return this.form.controls.menu;
  }

  protected addTier(): void {
    this.tiers.push(tierGroup());
  }

  protected addMenu(): void {
    this.menu.push(menuGroup());
  }

  protected removeAt(list: FormArray, i: number): void {
    list.removeAt(i);
    this.form.markAsDirty();
  }

  protected hasDay(d: number): boolean {
    return this.form.controls.workingDays.value.includes(d);
  }

  protected toggleDay(d: number, on: boolean): void {
    const days = this.form.controls.workingDays.value.filter((x) => x !== d);
    this.form.controls.workingDays.setValue(on ? [...days, d].sort() : days);
    this.form.markAsDirty();
  }

  protected setImages(list: string[]): void {
    this.form.controls.images.setValue(list);
    this.form.markAsDirty();
  }

  protected selectStage(index: number): void {
    this.activeStage.set(index);
  }

  protected submit(): void {
    const me = this.auth.currentUser();
    if (!me) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.toast.error('validation.fixErrors');
      scrollToFirstInvalid();
      return;
    }
    const input = this.toInput();
    const id = this.id();
    this.saving.set(true);
    const save$ = id
      ? this.listings.updateService(id, me.id, input)
      : this.listings.createService(me.id, input);
    save$.subscribe({
      next: () => {
        this.saved = true;
        this.toast.success(id ? 'listing.updated' : 'listing.created');
        void this.router.navigateByUrl('/provider/services');
      },
      error: (err: unknown) => {
        this.saving.set(false);
        this.toast.error(flowErrorKey(err));
      },
    });
  }

  /** حقول القاعة والتموين تُحفظ فقط للنوع المناسب. */
  private toInput(): ServiceInput {
    const v = this.form.getRawValue();
    return {
      name: v.name.trim(),
      description: v.description.trim(),
      categoryId: v.categoryId,
      type: v.type,
      images: v.images,
      pricingModel: v.pricingModel,
      basePrice: Number(v.basePrice),
      capacity: Number(v.capacity),
      maxGuests: v.type === 'venue' ? Number(v.maxGuests) : undefined,
      minOrder: v.type === 'catering' ? Number(v.minOrder) : undefined,
      amenities: v.type === 'venue' ? splitList(v.amenities) : undefined,
      eventTypes: v.type === 'venue' && v.eventTypes.length ? v.eventTypes : undefined,
      menu:
        v.type === 'catering'
          ? v.menu.map((m) => ({
              name: m.name.trim(),
              pricePerPerson: Number(m.pricePerPerson),
              items: splitList(m.items),
            }))
          : undefined,
      tiers: v.tiers.map((t) => ({
        name: t.name.trim(),
        price: Number(t.price),
        features: splitList(t.features),
      })),
      coveredAreas: splitList(v.coveredAreas),
      workingDays: v.workingDays,
      openTime: v.openTime,
      closeTime: v.closeTime,
      paymentDeadlineHours: Number(v.paymentDeadlineHours),
      bookingTerms: v.bookingTerms.trim() || undefined,
    };
  }
}
