import { Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormArray,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  ValidatorFn,
  Validators,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { EventType, Package, Product, ServiceItem } from '../../../core/models';
import { HasUnsavedChanges } from '../../../core/guards/unsaved-changes.guard';
import { AuthService } from '../../../core/services/auth.service';
import { ListingService } from '../../../core/services/listing.service';
import {
  companyItemsValue,
  PackageInput,
  PackageService,
} from '../../../core/services/package.service';
import { ToastService } from '../../../core/services/toast.service';
import { roundMoney } from '../../../core/utils/money.utils';
import { flowErrorKey } from '../../../core/utils/request.utils';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ImageUploaderComponent } from '../../../shared/components/image-uploader/image-uploader.component';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';
import { positivePriceValidator } from '../../../shared/validators';
import { scrollToFirstInvalid } from '../../../core/utils/form-focus.utils';
import { PackageBuilderComponent } from './package-builder.component';
import {
  normalizePackageDraft,
  PackageCandidate,
  PackageDraft,
} from '../../../core/utils/ai-package.utils';
import { dailyRateOf } from '../../../core/services/pricing.service';

type OwnerRole = Package['ownerRole'];
type ItemGroup = FormGroup<{ itemId: FormControl<string>; quantity: FormControl<number> }>;

/** سعر باقة الشركة لا يتجاوز مجموع أسعار بنودها منفردة. [ملحق §9] */
export function packagePriceValidator(maxValue: () => number | null): ValidatorFn {
  return (group: AbstractControl): ValidationErrors | null => {
    const max = maxValue();
    const price = Number(group.get('price')?.value);
    if (max === null || !price) return null;
    return price > max ? { priceTooHigh: { max } } : null;
  };
}

/** البند لا يتكرر في الباقة الواحدة. */
export function uniqueItemsValidator(items: AbstractControl): ValidationErrors | null {
  const ids = (items.value as { itemId: string }[]).map((i) => i.itemId).filter(Boolean);
  return new Set(ids).size === ids.length ? null : { duplicateItem: true };
}

/**
 * باني الباقات للشركة والمزوّد. البنود من عناصر المالك نفسه، والسعر الإجمالي
 * يُقارَن بمجموع البنود. الصفحة تعرف الدور من AuthService. [الدليل: ManagePackagesPage + ملحق §9]
 */
@Component({
  selector: 'app-package-form-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    MatSlideToggleModule,
    TranslatePipe,
    MoneyPipe,
    ImageUploaderComponent,
    EmptyStateComponent,
    PackageBuilderComponent,
  ],
  templateUrl: './package-form.page.html',
  styleUrl: '../listing-form.scss',
})
export class PackageFormPage implements OnInit, HasUnsavedChanges {
  protected readonly dailyRate = dailyRateOf;
  private readonly auth = inject(AuthService);
  private readonly packages = inject(PackageService);
  private readonly listings = inject(ListingService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  readonly id = input<string>();

  protected readonly role = computed<OwnerRole>(() =>
    this.auth.currentUser()?.role === 'ServiceProvider' ? 'ServiceProvider' : 'Company',
  );
  protected readonly isCompany = computed(() => this.role() === 'Company');
  protected readonly listLink = computed(() =>
    this.isCompany() ? '/company/packages' : '/provider/packages',
  );
  protected readonly editing = computed(() => !!this.id());

  protected readonly products = signal<Product[]>([]);
  protected readonly services = signal<ServiceItem[]>([]);
  protected readonly notFound = signal(false);
  protected readonly saving = signal(false);
  private saved = false;

  protected readonly eventTypes: EventType[] = [
    'Wedding',
    'Conference',
    'Exhibition',
    'Birthday',
    'Graduation',
    'Other',
  ];

  protected readonly form = new FormGroup({
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern(/\S/), Validators.maxLength(100)],
    }),
    description: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(10), Validators.maxLength(2000)],
    }),
    eventType: new FormControl<EventType>('Wedding', { nonNullable: true }),
    attendees: new FormControl(50, {
      nonNullable: true,
      validators: [
        Validators.required,
        Validators.min(1),
        Validators.max(5000),
        Validators.pattern(/^\d+$/),
      ],
    }),
    offerType: new FormControl<'sale' | 'rent'>('rent', { nonNullable: true }),
    price: new FormControl<number | null>(null, [
      Validators.required,
      positivePriceValidator,
      Validators.max(1000000),
    ]),
    active: new FormControl(true, { nonNullable: true }),
    items: new FormArray<ItemGroup>([], {
      validators: [Validators.required, uniqueItemsValidator],
    }),
    images: new FormControl<string[]>([], { nonNullable: true }),
  });

  private readonly value = toSignal(this.form.valueChanges, {
    initialValue: this.form.getRawValue(),
  });

  /** المنتجات المناسبة لنوع العرض المختار. */
  protected readonly productChoices = computed(() => {
    const offer = this.value().offerType;
    return this.products().filter((p) =>
      offer === 'rent' ? p.offerType !== 'sale' : p.offerType !== 'rent',
    );
  });

  protected readonly aiCandidates = computed<PackageCandidate[]>(() =>
    this.isCompany()
      ? this.productChoices()
          .map((p) => ({
            itemId: p.id,
            itemType: 'product' as const,
            name: p.name,
            unitPrice: (this.value().offerType === 'rent' ? dailyRateOf(p) : p.salePrice) ?? 0,
            quantityLimit: Math.max(0, p.totalQuantity - p.soldQuantity),
          }))
          .filter((p) => p.quantityLimit > 0 && p.unitPrice > 0)
      : this.services().map((s) => ({
          itemId: s.id,
          itemType: 'service' as const,
          name: s.name,
          unitPrice: s.basePrice,
          quantityLimit: 1,
        })),
  );

  protected applyAiDraft(draft: PackageDraft): void {
    const d = normalizePackageDraft(draft, this.aiCandidates());
    if (!d.items.length) return;
    this.items.clear();
    d.items.forEach((i) => {
      this.addItem();
      this.items.at(this.items.length - 1).setValue({ itemId: i.itemId, quantity: i.quantity });
    });
    this.form.patchValue({ name: d.name, description: d.description, price: d.price });
    this.form.markAsDirty();
    this.form.updateValueAndValidity();
  }

  /** مجموع البنود منفردة: سقف السعر للشركة، ومرجع للمزوّد (السعر الأساسي لكل خدمة). */
  protected readonly itemsValue = computed(() => {
    const v = this.value();
    const items = (v.items ?? [])
      .filter((i) => i?.itemId)
      .map((i) => ({ itemId: i!.itemId!, quantity: Number(i!.quantity) || 0 }));
    if (this.isCompany()) {
      return companyItemsValue(
        { items: items as Package['items'], offerType: v.offerType },
        this.products(),
      );
    }
    return roundMoney(
      items.reduce(
        (sum, i) => sum + (this.services().find((s) => s.id === i.itemId)?.basePrice ?? 0),
        0,
      ),
    );
  });

  constructor() {
    this.form.addValidators(
      packagePriceValidator(() => (this.isCompany() ? this.itemsValue() : null)),
    );
  }

  ngOnInit(): void {
    const me = this.auth.currentUser();
    if (!me) return;
    if (this.isCompany()) {
      this.listings.myProducts(me.id).subscribe((list) => {
        this.products.set(list);
        this.form.updateValueAndValidity();
      });
    } else {
      this.form.controls.offerType.disable();
      this.listings.myServices(me.id).subscribe((list) => {
        this.services.set(list);
        this.form.updateValueAndValidity();
      });
    }

    // تغيير نوع العرض يُسقط البنود التي لا تناسبه.
    this.form.controls.offerType.valueChanges.subscribe((offer) => {
      const ok = (id: string) => {
        const p = this.products().find((x) => x.id === id);
        return !p || (offer === 'rent' ? p.offerType !== 'sale' : p.offerType !== 'rent');
      };
      for (let i = this.items.length - 1; i >= 0; i--) {
        if (!ok(this.items.at(i).controls.itemId.value)) this.items.removeAt(i);
      }
    });

    const id = this.id();
    if (!id) {
      this.addItem();
      return;
    }
    this.packages.getById(id).subscribe({
      next: (p) => {
        if (p.ownerId !== me.id) {
          this.notFound.set(true);
          return;
        }
        p.items.forEach(() => this.addItem());
        this.form.reset({
          ...p,
          eventType: p.eventType as EventType,
          offerType: p.offerType ?? 'rent',
          items: p.items.map((i) => ({ itemId: i.itemId, quantity: i.quantity })),
        });
      },
      error: () => this.notFound.set(true),
    });
  }

  hasUnsavedChanges(): boolean {
    return this.form.dirty && !this.saved;
  }

  protected get items() {
    return this.form.controls.items;
  }

  protected addItem(): void {
    this.items.push(
      new FormGroup({
        itemId: new FormControl('', { nonNullable: true, validators: Validators.required }),
        quantity: new FormControl(1, {
          nonNullable: true,
          validators: [Validators.required, Validators.min(1), Validators.pattern(/^\d+$/)],
        }),
      }),
    );
  }

  protected removeItem(i: number): void {
    this.items.removeAt(i);
    this.form.markAsDirty();
  }

  protected setImages(list: string[]): void {
    this.form.controls.images.setValue(list);
    this.form.markAsDirty();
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
      ? this.packages.update(id, me.id, this.role(), input)
      : this.packages.create(me.id, this.role(), input);
    save$.subscribe({
      next: () => {
        this.saved = true;
        this.toast.success(id ? 'listing.updated' : 'listing.created');
        void this.router.navigateByUrl(this.listLink());
      },
      error: (err: unknown) => {
        this.saving.set(false);
        this.toast.error(flowErrorKey(err));
      },
    });
  }

  private toInput(): PackageInput {
    const v = this.form.getRawValue();
    const nameOf = (id: string) =>
      this.products().find((p) => p.id === id)?.name ??
      this.services().find((s) => s.id === id)?.name ??
      '';
    return {
      name: v.name.trim(),
      description: v.description.trim(),
      images: v.images,
      eventType: v.eventType,
      attendees: Number(v.attendees),
      offerType: this.isCompany() ? v.offerType : undefined,
      items: v.items.map((i) => ({
        itemType: this.isCompany() ? 'product' : 'service',
        itemId: i.itemId,
        name: nameOf(i.itemId),
        // المزوّد: كل خدمة تُحجز مرة واحدة.
        quantity: this.isCompany() ? Number(i.quantity) : 1,
      })),
      price: roundMoney(Number(v.price)),
      active: v.active,
    };
  }
}
