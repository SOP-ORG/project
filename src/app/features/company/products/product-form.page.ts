import { DELIVERY_SIZES } from '../../../core/utils/delivery.utils';
import { afterNextRender, Component, computed, DestroyRef, ElementRef, inject, input, OnInit, signal, TemplateRef, viewChild } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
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
import { MatDialog } from '@angular/material/dialog';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { catchError, filter, finalize, map, Observable, of, switchMap } from 'rxjs';
import { LanguageService } from '../../../core/services/language.service';
import { DeliverySize, Category, Product, User } from '../../../core/models';
import { HasUnsavedChanges } from '../../../core/guards/unsaved-changes.guard';
import {
  CategoriesApiService,
  ProductsApiService,
  UsersApiService,
} from '../../../core/services/api';
import { AuthService } from '../../../core/services/auth.service';
import { ListingService, ProductInput } from '../../../core/services/listing.service';
import { ToastService } from '../../../core/services/toast.service';
import { SellerDraft } from '../../../core/utils/ai-seller.utils';
import { flowErrorKey } from '../../../core/utils/request.utils';
import { ConfirmDialogComponent, type ConfirmDialogData } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ImageUploaderComponent } from '../../../shared/components/image-uploader/image-uploader.component';
import { ImageToolsComponent } from '../../../shared/components/image-tools/image-tools.component';
import { PricingAdvisorComponent } from '../../../shared/components/pricing-advisor/pricing-advisor.component';
import { CategoryNamePipe } from '../../../shared/pipes/category-name.pipe';
import { positivePriceValidator, weeklyPriceValidator } from '../../../shared/validators';
import { SellerAssistantComponent } from './seller-assistant.component';
import { scrollToFirstInvalid } from '../../../core/utils/form-focus.utils';

type OfferType = Product['offerType'];

/** أسعار البيع أو التأجير إلزامية حسب نوع العرض. */
export function offerPricesValidator(group: AbstractControl): ValidationErrors | null {
  const offer = group.get('offerType')?.value as OfferType;
  const has = (k: string) => {
    const v = group.get(k)?.value;
    return v !== null && v !== '' && Number(v) > 0;
  };
  const errors: ValidationErrors = {};
  if (offer !== 'rent' && !has('salePrice')) errors['saleRequired'] = true;
  if (offer !== 'sale' && !has('dailyPrice')) errors['dailyRequired'] = true;
  return Object.keys(errors).length ? errors : null;
}

/** إن اختارت الشركة «يحتاج تركيب» فلا بد من رسم تركيب موجب. */
export function setupFeeValidator(group: AbstractControl): ValidationErrors | null {
  const needs = group.get('needsSetup')?.value as boolean;
  const fee = Number(group.get('setupFee')?.value);
  return needs && !(fee > 0) ? { setupRequired: true } : null;
}

/** شركة توصيل واحدة على الأقل: لا يُباع منتج بلا شركة توصيل. */
export function minSelected(min: number) {
  return (c: AbstractControl): ValidationErrors | null =>
    Array.isArray(c.value) && c.value.length >= min ? null : { minSelected: { min } };
}

const money = () =>
  new FormControl<number | null>(null, [positivePriceValidator, Validators.max(100000)]);

/**
 * إضافة أو تعديل منتج. Validation على كل حقل. [الدليل: ProductFormPage + §9]
 * مساعد البائع (الميزة 5) أعلى النموذج: يقترح الوصف والكلمات والتصنيف والمواصفات ونطاق السعر.
 */
@Component({
  selector: 'app-product-form-page',
  imports: [
    ImageToolsComponent,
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
    SellerAssistantComponent,
  ],
  templateUrl: './product-form.page.html',
  styleUrls: ['../../owner/listing-form.scss', './product-form.page.scss'],
})
export class ProductFormPage implements OnInit, HasUnsavedChanges {
  protected readonly deliverySizes = DELIVERY_SIZES;
  private readonly auth = inject(AuthService);
  private readonly listings = inject(ListingService);
  private readonly productsApi = inject(ProductsApiService);
  private readonly categoriesApi = inject(CategoriesApiService);
  private readonly usersApi = inject(UsersApiService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  private readonly destroyRef = inject(DestroyRef);
  private readonly translate = inject(TranslateService);
  private readonly language = inject(LanguageService);
  private readonly editor = viewChild.required<TemplateRef<unknown>>('productEditor');
  private readonly sectionBody = viewChild<ElementRef<HTMLElement>>('sectionBody');

  /** من المسار /:id/edit. */
  readonly id = input<string>();
  readonly returnTo = input<string>();
  protected readonly returnPath = computed(() =>
    this.returnTo() === 'inventory' ? '/company/inventory' : '/company/products',
  );

  protected readonly categories = signal<Category[]>([]);
  /** شركات التوصيل المعتمدة التي يختار منها صاحب المنتج. */
  protected readonly deliveryCompanies = signal<User[]>([]);
  protected readonly notFound = signal(false);
  protected readonly saving = signal(false);
  protected readonly loading = signal(false);
  /** الكمية المباعة: مخزون مستشار التسعير = الكمية الكلية ناقص المباع. */
  protected readonly soldQuantity = signal(0);
  protected readonly activeStage = signal(0);
  protected readonly stages = [
    { label: 'listing.basics', controls: ['name', 'categoryId', 'description', 'condition', 'keywords'], errors: [] },
    { label: 'listing.pricing', controls: ['offerType', 'salePrice', 'dailyPrice', 'weeklyPrice', 'deposit', 'earlyReturnFeePercent'], errors: ['saleRequired', 'dailyRequired', 'weeklyPrice'] },
    { label: 'delivery.productSection', controls: ['deliveryCompanyIds', 'deliverySize', 'needsSetup', 'setupFee'], errors: ['setupRequired'] },
    { label: 'listing.stockSection', controls: ['totalQuantity', 'availableFrom', 'availableTo', 'rentalTerms'], errors: ['availableRange'] },
    { label: 'listing.specs', controls: ['specifications'], errors: [] },
    { label: 'listing.images', controls: ['images'], errors: [] },
  ] as const;
  private saved = false;

  protected readonly offers: OfferType[] = ['sale', 'rent', 'both'];
  protected readonly conditions: Product['condition'][] = ['New', 'Excellent', 'Good', 'Fair'];

  protected readonly form = new FormGroup(
    {
      name: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required, Validators.pattern(/\S/), Validators.maxLength(100)],
      }),
      description: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required, Validators.minLength(10), Validators.maxLength(2000)],
      }),
      categoryId: new FormControl('', { nonNullable: true, validators: Validators.required }),
      offerType: new FormControl<OfferType>('both', { nonNullable: true }),
      salePrice: money(),
      dailyPrice: money(),
      weeklyPrice: money(),
      deposit: new FormControl(0, {
        nonNullable: true,
        validators: [Validators.required, Validators.min(0)],
      }),
      deliveryCompanyIds: new FormControl<string[]>([], {
        nonNullable: true,
        validators: minSelected(1),
      }),
      deliverySize: new FormControl<DeliverySize>('medium', { nonNullable: true }),
      needsSetup: new FormControl(false, { nonNullable: true }),
      setupFee: new FormControl<number | null>(null, [Validators.max(100000)]),
      earlyReturnFeePercent: new FormControl(20, {
        nonNullable: true,
        validators: [Validators.required, Validators.min(0), Validators.max(100)],
      }),
      totalQuantity: new FormControl(1, {
        nonNullable: true,
        validators: [Validators.required, Validators.min(1), Validators.pattern(/^\d+$/)],
      }),
      condition: new FormControl<Product['condition']>('New', { nonNullable: true }),
      rentalTerms: new FormControl('', {
        nonNullable: true,
        validators: Validators.maxLength(2000),
      }),
      keywords: new FormControl('', { nonNullable: true }),
      availableFrom: new FormControl('', { nonNullable: true }),
      availableTo: new FormControl('', { nonNullable: true }),
      specifications: new FormArray<
        FormGroup<{ key: FormControl<string>; value: FormControl<string> }>
      >([]),
      images: new FormControl<string[]>([], { nonNullable: true }),
    },
    {
      validators: [
        offerPricesValidator,
        weeklyPriceValidator(),
        availableRangeValidator,
        setupFeeValidator,
      ],
    },
  );

  private readonly offer = toSignal(this.form.controls.offerType.valueChanges, {
    initialValue: this.form.controls.offerType.value,
  });
  protected readonly sells = computed(() => this.offer() !== 'rent');
  protected readonly rents = computed(() => this.offer() !== 'sale');
  protected readonly editing = computed(() => !!this.id());

  // ===== مساعد البائع =====
  protected readonly nameValue = toSignal(this.form.controls.name.valueChanges, {
    initialValue: '',
  });
  protected readonly categoryValue = toSignal(this.form.controls.categoryId.valueChanges, {
    initialValue: '',
  });

  /** يطبّق مسودة الذكاء الاصطناعي: الوصف والكلمات دائماً، والتصنيف والمواصفات إن وُجدت. */
  protected applyDraft(d: SellerDraft): void {
    const c = this.form.controls;
    if (!c.name.value.trim() && d.name) c.name.setValue(d.name);
    if (d.description) c.description.setValue(d.description);
    if (d.keywords.length) c.keywords.setValue(d.keywords.join('، '));
    if (d.categoryId) c.categoryId.setValue(d.categoryId);
    if (d.specifications.length) {
      // نُبقي المواصفات المكتوبة، ونستبدل الصفوف الفارغة فقط.
      const filled = this.specs.controls.filter(
        (g) => g.value.key?.trim() || g.value.value?.trim(),
      );
      this.specs.clear();
      filled.forEach((g) => this.specs.push(g));
      const have = new Set(filled.map((g) => g.value.key?.trim().toLowerCase()));
      d.specifications
        .filter((s) => !have.has(s.key.toLowerCase()))
        .forEach((s) => {
          this.addSpec();
          this.specs.at(this.specs.length - 1).setValue(s);
        });
    }
    this.form.markAsDirty();
    this.toast.success('ai.seller.applied');
  }

  constructor() {
    afterNextRender(() => {
      const ref = this.dialog.open(this.editor(), {
        panelClass: 'product-editor-theme',
        width: '880px',
        height: 'min(660px, 90dvh)',
        maxWidth: '96vw',
        maxHeight: '90dvh',
        ariaLabel: this.translate.instant(this.editing() ? 'listing.editProduct' : 'listing.addProduct'),
        direction: this.language.dir(),
        autoFocus: 'first-heading',
        disableClose: true,
        closeOnNavigation: false,
      });
      this.destroyRef.onDestroy(() => ref.close());
      ref.keydownEvents()
        .pipe(filter((event) => event.key === 'Escape' && !event.defaultPrevented), takeUntilDestroyed(this.destroyRef))
        .subscribe((event) => {
          event.preventDefault();
          this.closeEditor();
        });
    });
  }

  protected closeEditor(): void {
    if (!this.saving()) void this.router.navigateByUrl(this.returnPath());
  }

  confirmEditorExit(): boolean | Observable<boolean> {
    if (!this.hasUnsavedChanges()) return true;
    if (this.saving()) return false;

    const data: ConfirmDialogData = {
      title: 'common.unsavedTitle',
      message: 'listing.saveBeforeClosing',
      confirmText: 'common.save',
      cancelText: 'common.cancel',
    };
    return this.dialog.open<ConfirmDialogComponent, ConfirmDialogData, boolean>(ConfirmDialogComponent, {
      data,
      panelClass: 'product-editor-theme',
      width: '420px',
      autoFocus: 'dialog',
    }).afterClosed().pipe(
      switchMap((save) => save === true ? this.saveProduct() : of(save === false)),
    );
  }

  protected selectStage(index: number): void {
    if (index < 0 || index >= this.stages.length) return;
    this.activeStage.set(index);
    this.sectionBody()?.nativeElement.scrollTo({ top: 0 });
  }

  ngOnInit(): void {
    this.categoriesApi
      .getAll({ appliesTo: 'product' })
      .subscribe((list) => this.categories.set(list));
    this.usersApi
      .getAll({ role: 'DeliveryCompany' })
      .subscribe((list) => this.deliveryCompanies.set(list.filter((u) => u.status === 'Approved')));
    const id = this.id();
    if (!id) {
      this.addSpec();
      return;
    }
    this.loading.set(true);
    this.productsApi.getById(id).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (p) => {
        this.loading.set(false);
        if (p.companyId !== this.auth.currentUser()?.id) {
          this.notFound.set(true);
          return;
        }
        p.specifications.forEach(() => this.addSpec());
        this.soldQuantity.set(p.soldQuantity);
        this.form.reset({
          ...p,
          salePrice: p.salePrice ?? null,
          dailyPrice: p.dailyPrice ?? null,
          weeklyPrice: p.weeklyPrice ?? null,
          rentalTerms: p.rentalTerms ?? '',
          deliveryCompanyIds: p.deliveryCompanyIds ?? [],
          deliverySize: p.deliverySize ?? 'medium',
          needsSetup: (p.setupFee ?? 0) > 0,
          setupFee: p.setupFee ?? null,
          keywords: p.keywords.join('، '),
          availableFrom: p.availableFrom ?? '',
          availableTo: p.availableTo ?? '',
          specifications: p.specifications,
        });
      },
      error: () => {
        this.loading.set(false);
        this.notFound.set(true);
      },
    });
  }

  hasUnsavedChanges(): boolean {
    return this.form.dirty && !this.saved;
  }

  protected get specs() {
    return this.form.controls.specifications;
  }

  /** سعر مقترح من مستشار التسعير بالذكاء الاصطناعي. */
  protected applySuggestedPrice(value: { mode: 'sale' | 'rent' | 'service'; price: number }): void {
    if (value.mode === 'sale') this.form.controls.salePrice.setValue(value.price);
    if (value.mode === 'rent') this.form.controls.dailyPrice.setValue(value.price);
    this.form.markAsDirty();
  }

  /** صورة محسّنة من أدوات الصور تُضاف لقائمة الصور. */
  protected appendEnhancedImage(url: string): void {
    this.setImages([...this.form.controls.images.value, url]);
  }

  protected addSpec(): void {
    this.specs.push(
      new FormGroup({
        key: new FormControl('', { nonNullable: true, validators: Validators.maxLength(50) }),
        value: new FormControl('', { nonNullable: true, validators: Validators.maxLength(100) }),
      }),
    );
  }

  protected removeSpec(i: number): void {
    this.specs.removeAt(i);
    this.form.markAsDirty();
  }

  /** تعليم شركة توصيل أو إلغاؤها. */
  protected toggleCompany(id: string, on: boolean): void {
    const c = this.form.controls.deliveryCompanyIds;
    c.setValue(on ? [...new Set([...c.value, id])] : c.value.filter((x) => x !== id));
    c.markAsTouched();
    this.form.markAsDirty();
  }

  protected zonesLabel(u: User): string {
    return (u.business?.deliveryZones ?? []).map((z) => z.city).join('، ');
  }

  protected setImages(list: string[]): void {
    this.form.controls.images.setValue(list);
    this.form.markAsDirty();
  }

  protected submit(): void {
    this.saveProduct().pipe(takeUntilDestroyed(this.destroyRef)).subscribe((saved) => {
      if (saved) void this.router.navigateByUrl(this.returnPath());
    });
  }

  private saveProduct(): Observable<boolean> {
    const me = this.auth.currentUser();
    if (!me || this.saving() || this.loading() || this.notFound()) return of(false);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.toast.error('validation.fixErrors');
      const index = this.stages.findIndex((stage) =>
        stage.controls.some((name) => this.form.controls[name].invalid) ||
        stage.errors.some((error) => this.form.hasError(error)),
      );
      if (index >= 0) {
        this.selectStage(index);
        const section = this.sectionBody()?.nativeElement.querySelector(`[data-stage="${index}"]`);
        if (section) scrollToFirstInvalid(section);
      }
      return of(false);
    }
    const input = this.toInput();
    const id = this.id();
    this.saving.set(true);
    const save$ = id
      ? this.listings.updateProduct(id, me.id, input)
      : this.listings.createProduct(me.id, input);
    return save$.pipe(
      map(() => {
        this.saved = true;
        this.toast.success(id ? 'listing.updated' : 'listing.created');
        return true;
      }),
      catchError((err: unknown) => {
        this.toast.error(flowErrorKey(err));
        return of(false);
      }),
      finalize(() => this.saving.set(false)),
    );
  }

  /** يحوّل قيم النموذج إلى المنتج: يحذف أسعار النوع غير المختار، ويرتّب الكلمات والمواصفات. */
  private toInput(): ProductInput {
    const v = this.form.getRawValue();
    const num = (x: number | null) => (x === null || (x as unknown) === '' ? undefined : Number(x));
    return {
      name: v.name.trim(),
      description: v.description.trim(),
      categoryId: v.categoryId,
      images: v.images,
      offerType: v.offerType,
      salePrice: v.offerType !== 'rent' ? num(v.salePrice) : undefined,
      dailyPrice: v.offerType !== 'sale' ? num(v.dailyPrice) : undefined,
      weeklyPrice: v.offerType !== 'sale' ? num(v.weeklyPrice) : undefined,
      deposit: v.offerType !== 'sale' ? Number(v.deposit) : 0,
      deliveryCompanyIds: v.deliveryCompanyIds,
      deliverySize: v.deliverySize,
      setupFee: v.needsSetup ? Number(v.setupFee) : 0,
      earlyReturnFeePercent: Number(v.earlyReturnFeePercent),
      totalQuantity: Number(v.totalQuantity),
      condition: v.condition,
      specifications: v.specifications
        .map((s) => ({ key: s.key.trim(), value: s.value.trim() }))
        .filter((s) => s.key && s.value),
      rentalTerms: v.rentalTerms.trim() || undefined,
      availableFrom: v.availableFrom || undefined,
      availableTo: v.availableTo || undefined,
      keywords: v.keywords
        .split(/[,،]/)
        .map((k) => k.trim())
        .filter(Boolean),
    };
  }
}

/** availableFrom قبل availableTo. */
export function availableRangeValidator(group: AbstractControl): ValidationErrors | null {
  const from = group.get('availableFrom')?.value;
  const to = group.get('availableTo')?.value;
  return from && to && from > to ? { availableRange: true } : null;
}
