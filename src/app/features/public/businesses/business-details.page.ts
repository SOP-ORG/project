import { Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { catchError, forkJoin, of } from 'rxjs';
import { Package, Product, Review, ServiceItem, User } from '../../../core/models';
import { silentContext } from '../../../core/http/http-context';
import {
  ProductsApiService,
  ReviewsApiService,
  ServicesApiService,
  UsersApiService,
} from '../../../core/services/api';
import { isOutOfStock } from '../../../core/services/availability.service';
import { PackageService } from '../../../core/services/package.service';
import { StatsService } from '../../../core/services/stats.service';
import { areaLabel } from '../../../core/utils/governorates';
import { rentDisplay } from '../../../core/utils/rent-price.utils';
import { isSupplierReview, SupplierScore } from '../../../core/utils/supplier-score.utils';
import { DetailIconComponent } from '../../../shared/components/detail-icon/detail-icon.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ItemCardPrice } from '../../../shared/components/item-card/item-card.component';
import { MarketCardComponent } from '../../../shared/components/market-card/market-card.component';
import { StarRatingComponent } from '../../../shared/components/star-rating/star-rating.component';
import { SupplierScoreComponent } from '../../../shared/components/supplier-score/supplier-score.component';
import { ImageFallbackDirective } from '../../../shared/directives/image-fallback.directive';
import { CityNamePipe } from '../../../shared/pipes/city-name.pipe';
import { LocalDatePipe } from '../../../shared/pipes/local-date.pipe';
import { priceUnitKey } from '../catalog/service-list.page';

/** مسار تفاصيل الخدمة حسب نوعها. */
function serviceLink(s: ServiceItem): unknown[] {
  const base = s.type === 'venue' ? '/venues' : s.type === 'catering' ? '/catering' : '/services';
  return [base, s.id];
}

/** عدد التقييمات الظاهرة قبل «عرض المزيد». */
const REVIEWS_STEP = 6;

/**
 * صفحة الشركة أو المزوّد للعامة: الملف التجاري، التواصل، الدرجة، المنتجات للبيع والإيجار،
 * الخدمات، الباقات، الأعمال السابقة، وآراء العملاء. تظهر للحسابات المعتمدة فقط.
 * [الدليل: 5. Company Profile + ملحق §3.1]
 */
@Component({
  selector: 'app-business-details-page',
  imports: [
    DetailIconComponent,
    RouterLink,
    TranslatePipe,
    MarketCardComponent,
    ImageFallbackDirective,
    EmptyStateComponent,
    SupplierScoreComponent,
    StarRatingComponent,
    CityNamePipe,
    LocalDatePipe,
  ],
  templateUrl: './business-details.page.html',
  styleUrls: ['../detail-page.scss', './business-details.page.scss', '../listing-detail.scss'],
})
export class BusinessDetailsPage implements OnInit {
  protected readonly areaLabel = areaLabel;
  private readonly usersApi = inject(UsersApiService);
  private readonly productsApi = inject(ProductsApiService);
  private readonly servicesApi = inject(ServicesApiService);
  private readonly reviewsApi = inject(ReviewsApiService);
  private readonly packageService = inject(PackageService);
  private readonly stats = inject(StatsService);

  readonly id = input.required<string>();

  protected readonly owner = signal<User | null>(null);
  protected readonly products = signal<Product[]>([]);
  protected readonly services = signal<ServiceItem[]>([]);
  protected readonly packages = signal<Package[]>([]);
  protected readonly itemsLoaded = signal(false);
  /** null = لم تصل بعد أو تعذّر جلبها (لا يُعرض القسم). */
  protected readonly reviews = signal<Review[] | null>(null);
  protected readonly reviewsShown = signal(REVIEWS_STEP);
  protected readonly notFound = signal(false);
  /** undefined = قيد التحميل، null = تعذّر الحساب (لا يُعرض شيء). */
  protected readonly score = signal<SupplierScore | null | undefined>(undefined);
  protected readonly serviceLink = serviceLink;

  /** «للبيع» تشمل sale و both، و«للإيجار» rent و both: ما يُعرض بالطريقتين يظهر في القسمين. */
  protected readonly forSale = computed(() =>
    this.products().filter((p) => p.offerType !== 'rent'),
  );
  protected readonly forRent = computed(() =>
    this.products().filter((p) => p.offerType !== 'sale'),
  );

  protected readonly itemNames = computed(
    () =>
      new Map<string, string>([
        ...this.products().map((p) => [`product:${p.id}`, p.name] as [string, string]),
        ...this.services().map((s) => [`service:${s.id}`, s.name] as [string, string]),
      ]),
  );

  ngOnInit(): void {
    this.usersApi.getById(this.id()).subscribe({
      next: (u) => {
        const isBusiness = u.role === 'Company' || u.role === 'ServiceProvider';
        if (!isBusiness || u.status !== 'Approved' || !u.business) {
          this.notFound.set(true);
          return;
        }
        this.owner.set(u);
        this.stats.supplierScoreOf(u).subscribe({
          next: (sc) => this.score.set(sc),
          error: () => this.score.set(null),
        });
        this.load(u);
      },
      error: () => this.notFound.set(true),
    });
  }

  private load(u: User): void {
    const isCompany = u.role === 'Company';
    forkJoin({
      products: isCompany
        ? this.productsApi.getAll({ companyId: u.id }).pipe(catchError(() => of([])))
        : of([] as Product[]),
      services: !isCompany
        ? this.servicesApi.getAll({ providerId: u.id }).pipe(catchError(() => of([])))
        : of([] as ServiceItem[]),
      packages: this.packageService.mine(u.id).pipe(catchError(() => of([] as Package[]))),
      reviews: this.reviewsApi
        .getAll(undefined, { context: silentContext() })
        .pipe(catchError(() => of(null))),
    }).subscribe(({ products, services, packages, reviews }) => {
      this.products.set(products);
      this.services.set(services);
      this.packages.set(packages.filter((k) => k.active));
      this.itemsLoaded.set(true);
      const ids = new Set([...products.map((p) => p.id), ...services.map((s) => s.id)]);
      const type = isCompany ? 'product' : 'service';
      this.reviews.set(
        reviews === null
          ? null
          : reviews
              .filter((r) => isSupplierReview(r, u.id, type, ids))
              .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      );
    });
  }

  protected readonly outOfStock = isOutOfStock;

  protected productPrices(p: Product): ItemCardPrice[] {
    const prices: ItemCardPrice[] = [];
    if (p.offerType !== 'rent' && p.salePrice) prices.push({ amount: p.salePrice });
    const rent = rentDisplay(p);
    if (rent) prices.push(rent);
    return prices;
  }

  protected servicePrices(s: ServiceItem): ItemCardPrice[] {
    return [{ amount: s.basePrice, unit: priceUnitKey(s) }];
  }

  protected packagePrices(k: Package): ItemCardPrice[] {
    return [{ amount: k.price, unit: k.offerType === 'rent' ? 'price.perDay' : undefined }];
  }

  /** رابط العنصر المُقيَّم، أو null لتقييم الشركة نفسها. */
  protected reviewLink(r: Review): unknown[] | null {
    if (r.targetType === 'product') return ['/products', r.targetId];
    if (r.targetType !== 'service') return null;
    const s = this.services().find((x) => x.id === r.targetId);
    return s ? serviceLink(s) : null;
  }

  protected showMoreReviews(): void {
    this.reviewsShown.update((n) => n + REVIEWS_STEP);
  }

  /** رابط الاتصال: الأرقام و + فقط. */
  protected tel(phone: string): string {
    return 'tel:' + phone.replace(/[^\d+]/g, '');
  }
}
