import { CompareToggleComponent } from '../../../shared/components/compare-toggle/compare-toggle.component';
import { DetailIconComponent } from '../../../shared/components/detail-icon/detail-icon.component';
import { CommentsSectionComponent } from '../../../shared/components/comments-section/comments-section.component';
import { ReviewsSectionComponent } from '../../../shared/components/reviews-section/reviews-section.component';
import {
  Component,
  computed,
  effect,
  inject,
  input,
  Signal,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, FormGroupDirective, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatDialog } from '@angular/material/dialog';
import { MatTabsModule } from '@angular/material/tabs';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { catchError, forkJoin, map, of, startWith, switchMap } from 'rxjs';
import { Order, Product, Rental, User } from '../../../core/models';
import {
  OrdersApiService,
  ProductsApiService,
  RentalsApiService,
  UsersApiService,
} from '../../../core/services/api';
import { AuthService } from '../../../core/services/auth.service';
import { availableForPeriod, availableForSale } from '../../../core/services/availability.service';
import { CatalogService } from '../../../core/services/catalog.service';
import { similarProducts } from '../../../core/utils/similar-products.utils';
import { isOutOfStock } from '../../../core/services/availability.service';
import { rentDisplay } from '../../../core/utils/rent-price.utils';
import { EquipmentProductCardComponent } from '../../../shared/components/equipment-product-card/equipment-product-card.component';
import { ItemCardPrice } from '../../../shared/components/item-card/item-card.component';
import { CartService } from '../../../core/services/cart.service';
import { SharedCartService } from '../../../core/services/shared-cart.service';
import {
  calculateRentalCost,
  dailyRateOf,
  pricingSnapshotOf,
} from '../../../core/services/pricing.service';
import { ToastService } from '../../../core/services/toast.service';
import { addDays, todayLocal } from '../../../core/utils/date.utils';
import {
  CostBreakdownComponent,
  CostRow,
} from '../../../shared/components/cost-breakdown/cost-breakdown.component';
import { openImageLightbox } from '../../../shared/components/image-lightbox/image-lightbox.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ImageFallbackDirective } from '../../../shared/directives/image-fallback.directive';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';
import { dateRangeValidator, maxQuantityValidator } from '../../../shared/validators';

interface ProductData {
  product: Product;
  owner: User | null;
  rentals: Rental[];
  orders: Order[];
}

/**
 * تفاصيل المنتج + الشراء + اختيار التأجير. [الدليل: صفحة 7]
 * التوفّر المعروض «حالي» (Pending لا يحجز)؛ الفحص الحاسم عند موافقة الشركة. [ملحق §1]
 * التقييمات والتعليقات: المرحلة 3.
 */
import { WishlistButtonComponent } from '../../../shared/components/wishlist-button/wishlist-button.component';
import { canRent as canRentProduct, rentRates } from '../../../core/utils/rent-price.utils';
@Component({
  selector: 'app-product-details-page',
  imports: [
    DetailIconComponent,
    WishlistButtonComponent,
    CompareToggleComponent,
    ReviewsSectionComponent,
    CommentsSectionComponent,
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatIconModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatInputModule,
    MatTabsModule,
    TranslatePipe,
    MoneyPipe,
    ImageFallbackDirective,
    CostBreakdownComponent,
    EmptyStateComponent,
    EquipmentProductCardComponent,
  ],
  templateUrl: './product-details.page.html',
  styleUrls: [
    '../detail-page.scss',
    '../detail-fields.scss',
    './product-details.page.scss',
    '../listing-detail.scss',
  ],
})
export class ProductDetailsPage {
  /** أسعار التأجير التي حددها المالك (يومي/أسبوعي/شهري). */
  protected readonly rates = computed(() => {
    const p = this.product();
    return p ? rentRates(p) : [];
  });
  /** غرامة يوم التأخير للوحدة: المحددة، وإلا ما يعادل اليوم. */
  protected readonly lateFee = computed(() => {
    const p = this.product();
    return p ? (p.lateFeePerDay ?? dailyRateOf(p)) : 0;
  });
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly productsApi = inject(ProductsApiService);
  private readonly usersApi = inject(UsersApiService);
  private readonly rentalsApi = inject(RentalsApiService);
  private readonly ordersApi = inject(OrdersApiService);
  private readonly cart = inject(CartService);
  protected readonly sharedCartSession = inject(SharedCartService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  private readonly catalog = inject(CatalogService);

  /** منتجات مشابهة (نفس التصنيف أو كلمات مشتركة). */
  protected readonly similar = signal<Product[]>([]);
  private readonly similarOwners = signal<Map<string, User>>(new Map());
  protected readonly auth = inject(AuthService);

  readonly id = input.required<string>();

  protected readonly data = signal<ProductData | null>(null);
  protected readonly notFound = signal(false);
  protected readonly imageIndex = signal(0);

  protected readonly product = computed(() => this.data()?.product ?? null);
  protected readonly canBuy = computed(() => {
    const p = this.product();
    return !!p && p.offerType !== 'rent' && !!p.salePrice;
  });
  protected readonly canRent = computed(() => {
    const p = this.product();
    return !!p && canRentProduct(p);
  });
  /** الشركة والمزوّد والأدمن يتصفحون فقط. */
  protected readonly canOrder = computed(
    () => !this.auth.isLoggedIn() || this.auth.role() === 'Customer',
  );
  /** رسم تركيب الوحدة (0 = المنتج لا يحتاج تركيب). */
  protected readonly setupFee = computed(() => this.product()?.setupFee ?? 0);
  /** التركيب اختياري في الشراء: اختيار العميل. */
  protected readonly buySetup = signal(false);

  // ===== الشراء =====
  protected readonly saleAvailable = computed(() => {
    const d = this.data();
    return d ? availableForSale(d.product, d.rentals, d.orders) : 0;
  });
  protected readonly buyForm = this.fb.group({
    quantity: [1, [Validators.required, maxQuantityValidator(() => this.saleAvailable())]],
  });

  // ===== التأجير: البداية من الغد على الأقل (يحتاج توصيلاً). [ملحق §6.2] =====
  protected readonly minRentDate = addDays(todayLocal(), 1);
  protected readonly rentForm = this.fb.group(
    {
      startDate: [this.minRentDate, Validators.required],
      endDate: [addDays(this.minRentDate, 2), Validators.required],
      quantity: [
        1,
        [
          Validators.required, // rentAvailable يُعرَّف بعد النموذج (يعتمد على قيمه)، فنحمي أول تشغيل للـ validator.
          maxQuantityValidator((): number => this.rentAvailable?.() ?? Number.MAX_SAFE_INTEGER),
        ],
      ],
    },
    {
      validators: dateRangeValidator('startDate', 'endDate', () => ({
        from: maxDate(this.minRentDate, this.product()?.availableFrom),
        to: this.product()?.availableTo,
      })),
    },
  );
  private readonly rentValue = toSignal(
    this.rentForm.valueChanges.pipe(
      startWith(null),
      map(() => this.rentForm.getRawValue()),
    ),
    { initialValue: this.rentForm.getRawValue() },
  );

  protected readonly rentAvailable: Signal<number> = computed(() => {
    const d = this.data();
    const v = this.rentValue();
    if (!d || !v.startDate || !v.endDate || v.endDate < v.startDate) return 0;
    return availableForPeriod(d.product, d.rentals, d.orders, v.startDate, v.endDate);
  });

  /** المتاح يتغير مع التواريخ، فيُعاد فحص الكمية (الـ validator لا يعمل وحده إلا عند تغيير الكمية). */
  private readonly revalidateRentQuantity = effect(() => {
    this.rentAvailable();
    untracked(() => this.rentForm.controls.quantity.updateValueAndValidity({ emitEvent: false }));
  });

  protected readonly rentCost = computed(() => {
    const p = this.product();
    const v = this.rentValue();
    if (
      !p ||
      !this.canRent() ||
      !v.startDate ||
      !v.endDate ||
      v.endDate < v.startDate ||
      v.quantity < 1
    ) {
      return null;
    }
    // رسم التوصيل يتحدد باختيار شركة التوصيل عند الإرسال، والتركيب إجباري في التأجير.
    return calculateRentalCost(
      pricingSnapshotOf(p),
      v.startDate,
      v.endDate,
      v.quantity,
      0,
      p.setupFee ?? 0,
    );
  });

  protected readonly rentRows = computed<CostRow[]>(() => {
    const c = this.rentCost();
    if (!c) return [];
    return [
      { label: 'cost.rental', amount: c.rentalCost, params: { days: c.days } },
      { label: 'cost.deposit', amount: c.deposit },
      ...(c.setupFee > 0 ? [{ label: 'cost.setup', amount: c.setupFee }] : []),
    ];
  });

  constructor() {
    // الصفحة نفسها تُعاد استخدامها عند الانتقال لمنتج آخر (مثل «منتجات مشابهة»)، فالتحميل يتبع id.
    toObservable(this.id)
      .pipe(
        switchMap((id) => {
          this.data.set(null);
          this.notFound.set(false);
          this.similar.set([]);
          this.imageIndex.set(0);
          this.buySetup.set(false);
          this.buyForm.reset();
          this.rentForm.reset();
          return this.productsApi.getById(id).pipe(
            switchMap((product) =>
              forkJoin({
                product: of(product),
                owner: this.usersApi.getById(product.companyId).pipe(map((u) => u as User | null)),
                rentals: this.rentalsApi.getAll({ productId: product.id }),
                orders: this.ordersApi.getAll({ companyId: product.companyId }),
              }),
            ),
            catchError(() => of(null)),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe((d) => {
        // عنصر شركة غير معتمدة لا يُعرض. [ملحق §3.1]
        if (!d || d.owner?.status !== 'Approved') {
          this.notFound.set(true);
          return;
        }
        this.data.set(d);
        this.buyForm.controls.quantity.updateValueAndValidity();
        this.rentForm.updateValueAndValidity();
        this.loadSimilar(d.product);
      });
  }

  /** منتجات مشابهة من الكتالوج المعتمد؛ فشلها لا يؤثر على الصفحة. */
  private loadSimilar(product: Product): void {
    this.catalog
      .products()
      .pipe(catchError(() => of(null)))
      .subscribe((c) => {
        if (!c || this.product()?.id !== product.id) return;
        this.similarOwners.set(c.owners);
        this.similar.set(similarProducts(product, c.items, 4));
      });
  }

  /** No unit free right now (sold out, or every unit is reserved/rented). */
  protected readonly outOfStock = computed(() => !!this.data() && this.saleAvailable() === 0);

  protected stepImage(delta: number): void {
    const n = this.product()?.images.length ?? 0;
    if (n > 1) this.imageIndex.set((this.imageIndex() + delta + n) % n);
  }

  protected openViewer(): void {
    const p = this.product();
    if (!p?.images.length) return;
    openImageLightbox(this.dialog, {
      images: p.images,
      index: this.imageIndex(),
      alt: p.name,
      onIndex: (i) => this.imageIndex.set(i),
    });
  }

  protected similarOwnerName(id: string): string {
    const o = this.similarOwners().get(id);
    return o?.business?.name ?? o?.fullName ?? '';
  }

  protected similarPrices(p: Product): ItemCardPrice[] {
    const prices: ItemCardPrice[] = [];
    if (p.offerType !== 'rent' && p.salePrice) prices.push({ amount: p.salePrice });
    const rent = rentDisplay(p);
    if (rent) prices.push(rent);
    return prices;
  }

  protected readonly isOutOfStock = isOutOfStock;

  protected ownerName(): string {
    const o = this.data()?.owner;
    return o?.business?.name ?? o?.fullName ?? '';
  }

  protected addToCartBuy(form?: FormGroupDirective): void {
    const p = this.product();
    if (!p || this.buyForm.invalid || !this.ensureCustomer()) return;
    const quantity = this.buyForm.getRawValue().quantity;
    if (!this.fitsWithCart(`buy:${p.id}`, quantity, this.saleAvailable())) return;
    this.cart.add({
      kind: 'buy',
      productId: p.id,
      companyId: p.companyId,
      name: p.name,
      image: p.images[0],
      quantity,
      unitPrice: p.salePrice!,
      deliveryCompanyIds: p.deliveryCompanyIds,
      setupFee: p.setupFee ?? 0,
      setup: this.buySetup() && (p.setupFee ?? 0) > 0,
    });
    this.toast.success('cart.added');
    // reset يعيد القيم الأولية (الكمية 1) ويمسح حالة «أُرسل» فلا تظهر أخطاء.
    if (form) form.resetForm();
    else this.buyForm.reset();
    this.buySetup.set(false);
  }

  protected addToCartRent(form?: FormGroupDirective): void {
    const p = this.product();
    if (!p || this.rentForm.invalid || !this.ensureCustomer()) return;
    const v = this.rentForm.getRawValue();
    if (
      !this.fitsWithCart(
        `rent:${p.id}:${v.startDate}:${v.endDate}`,
        v.quantity,
        this.rentAvailable(),
      )
    ) {
      return;
    }
    this.cart.add({
      kind: 'rent',
      productId: p.id,
      companyId: p.companyId,
      name: p.name,
      image: p.images[0],
      quantity: v.quantity,
      startDate: v.startDate,
      endDate: v.endDate,
      deliveryCompanyIds: p.deliveryCompanyIds,
      setupFee: p.setupFee ?? 0,
      pricing: pricingSnapshotOf(p),
    });
    this.toast.success('cart.added');
    if (form) form.resetForm();
    else this.rentForm.reset();
  }

  /** نفس البند في السلة يُدمج، فالمجموع (الموجود + الجديد) لا يتجاوز المتاح. */
  private fitsWithCart(key: string, quantity: number, available: number): boolean {
    const inCart = this.cart.items().find((i) => i.key === key)?.quantity ?? 0;
    if (inCart + quantity <= available) return true;
    this.toast.error('validation.maxQuantity', { max: Math.max(0, available - inCart) });
    return false;
  }

  /**
   * الزائر يُحوَّل للدخول أولاً ثم يعود إلى المنتج. إلا من دخل برابط سلة مشتركة: يختار
   * بالكود فقط بلا حساب، وصاحب السلة هو من يسجّل الدخول ويدفع.
   */
  private ensureCustomer(): boolean {
    if (this.auth.isLoggedIn() || this.sharedCartSession.guest()) return true;
    this.toast.info('cart.loginFirst');
    void this.router.navigate(['/login'], { queryParams: { returnUrl: this.router.url } });
    return false;
  }
}

function maxDate(a: string, b?: string): string {
  return b && b > a ? b : a;
}
