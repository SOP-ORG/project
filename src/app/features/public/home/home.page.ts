import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { catchError, forkJoin, of } from 'rxjs';
import {
  Category,
  Package,
  Product,
  Review,
  ServiceItem,
  ServiceType,
  User,
} from '../../../core/models';
import { silentContext } from '../../../core/http/http-context';
import { ReviewsApiService } from '../../../core/services/api';
import { isOutOfStock } from '../../../core/services/availability.service';
import { CatalogService } from '../../../core/services/catalog.service';
import { PackageService } from '../../../core/services/package.service';
import { StatsService } from '../../../core/services/stats.service';
import { CONTACT_EMAIL } from '../../../core/utils/contact';
import { rentDisplay } from '../../../core/utils/rent-price.utils';
import { SupplierScore } from '../../../core/utils/supplier-score.utils';
import { ItemCardPrice } from '../../../shared/components/item-card/item-card.component';
import { MarketCardComponent } from '../../../shared/components/market-card/market-card.component';
import { StarRatingComponent } from '../../../shared/components/star-rating/star-rating.component';
import { SupplierScoreComponent } from '../../../shared/components/supplier-score/supplier-score.component';
import { CategoryNamePipe } from '../../../shared/pipes/category-name.pipe';
import { LocalDatePipe } from '../../../shared/pipes/local-date.pipe';
import { AI_TOOLS } from '../../ai/ai-hub.page';
import { priceUnitKey } from '../catalog/service-list.page';
import { EventBuildHeroComponent } from './event-build-hero.component';
import { HomeSearchComponent } from './home-search.component';
import { HomeOffersComponent } from './home-offers.component';
import { EquipmentProductCardComponent } from '../../../shared/components/equipment-product-card/equipment-product-card.component';
import {
  categoriesWithCounts,
  featuredReviews,
  featuredSuppliers,
  mostRequested,
  productsFor,
  topServices,
} from './home.utils';

interface TypeLink {
  key: string;
  icon: string;
  link: string;
}

const SERVICE_BASE: Record<ServiceType, string> = {
  venue: '/venues',
  service: '/services',
  catering: '/catering',
};

/** أدوات الذكاء الاصطناعي المعروضة في الرئيسية (كلها في /ai). */
const HOME_AI_TOOLS = ['designer', 'budget', 'visualSearch', 'analyzer'];

/**
 * الرئيسية: البحث، نظرة على المنصّة، التصنيفات، المنتجات للبيع والإيجار، الأكثر طلباً،
 * القاعات والخدمات والتموين، الباقات، الشركات المميزة، آراء العملاء، الذكاء الاصطناعي، والتواصل.
 * كل قسم يظهر حين تصل بياناته، ويختفي إن لم تكن له بيانات. [الدليل: الصفحة الرئيسية]
 */
@Component({
  selector: 'app-home-page',
  imports: [
    MatButtonModule,
    MatButtonToggleModule,
    MatIconModule,
    RouterLink,
    TranslatePipe,
    MarketCardComponent,
    StarRatingComponent,
    SupplierScoreComponent,
    CategoryNamePipe,
    LocalDatePipe,
    EventBuildHeroComponent,
    HomeSearchComponent,
    HomeOffersComponent,
    EquipmentProductCardComponent,
  ],
  templateUrl: './home.page.html',
  styleUrl: './home.page.scss',
})
export class HomePage implements OnInit {
  private readonly catalog = inject(CatalogService);
  private readonly packageService = inject(PackageService);
  private readonly reviewsApi = inject(ReviewsApiService);
  private readonly stats = inject(StatsService);

  protected readonly email = CONTACT_EMAIL;
  protected readonly types: TypeLink[] = [
    { key: 'products', icon: 'inventory_2', link: '/products' },
    { key: 'services', icon: 'business_center', link: '/services' },
    { key: 'venues', icon: 'apartment', link: '/venues' },
    { key: 'catering', icon: 'restaurant', link: '/catering' },
    { key: 'packages', icon: 'redeem', link: '/packages' },
  ];
  protected readonly aiTools = AI_TOOLS.filter((t) => HOME_AI_TOOLS.includes(t.key));

  // ===== البيانات =====
  protected readonly products = signal<Product[] | null>(null);
  protected readonly productsFailed = signal(false);
  private readonly categories = signal<Category[]>([]);
  protected readonly owners = signal<Map<string, User>>(new Map());
  protected readonly services = signal<Record<ServiceType, ServiceItem[]> | null>(null);
  protected readonly packages = signal<Package[] | null>(null);
  private readonly reviews = signal<Review[]>([]);
  private readonly scores = signal<Map<string, SupplierScore> | null>(null);

  // ===== الأقسام =====
  protected readonly offer = signal<'sale' | 'rent'>('sale');
  protected readonly serviceType = signal<ServiceType>('venue');

  protected readonly overview = computed(() => {
    const s = this.services();
    if (!this.products() || !s) return null;
    return [
      { key: 'products', icon: 'inventory_2', n: this.products()!.length },
      { key: 'venues', icon: 'apartment', n: s.venue.length },
      { key: 'services', icon: 'business_center', n: s.service.length + s.catering.length },
      { key: 'businesses', icon: 'storefront', n: this.owners().size },
    ];
  });
  protected readonly productCategories = computed(() =>
    categoriesWithCounts(this.products() ?? [], this.categories()),
  );
  protected readonly offerProducts = computed(() =>
    productsFor(this.products() ?? [], this.offer(), 6),
  );
  protected readonly popular = computed(() => mostRequested(this.products() ?? []));
  protected readonly topOfType = computed(() =>
    topServices(this.services()?.[this.serviceType()] ?? []),
  );
  protected readonly featured = computed(() => {
    const scores = this.scores();
    return scores ? featuredSuppliers([...this.owners().values()], scores) : [];
  });
  protected readonly testimonials = computed(() => {
    const products = new Map((this.products() ?? []).map((p) => [p.id, p.name]));
    const services = new Map(
      Object.values(this.services() ?? {})
        .flat()
        .map((s) => [s.id, s.name]),
    );
    const packages = new Map((this.packages() ?? []).map((k) => [k.id, k.name]));
    const owners = this.owners();
    return featuredReviews(this.reviews(), (r) =>
      r.targetType === 'product'
        ? products.get(r.targetId)
        : r.targetType === 'service'
          ? services.get(r.targetId)
          : r.targetType === 'package'
            ? packages.get(r.targetId)
            : owners.get(r.targetId)?.business?.name,
    );
  });

  ngOnInit(): void {
    // كل قسم مستقل: فشل مصدر يُخفي قسمه فقط.
    this.catalog
      .products()
      .pipe(catchError(() => of(null)))
      .subscribe((c) => {
        this.productsFailed.set(c === null);
        this.products.set(c?.items ?? []);
        this.categories.set(c?.categories ?? []);
        if (!c) return;
        this.owners.set(c.owners);
        this.stats
          .supplierScores([...c.owners.keys()])
          .pipe(catchError(() => of(null)))
          .subscribe((m) => this.scores.set(m));
        this.packageService
          .active()
          .pipe(catchError(() => of([] as Package[])))
          .subscribe((list) => this.packages.set(list.filter((k) => c.owners.has(k.ownerId))));
      });

    const items = (type: ServiceType) =>
      this.catalog.services(type).pipe(catchError(() => of({ items: [] as ServiceItem[] })));
    forkJoin({ venue: items('venue'), service: items('service'), catering: items('catering') })
      .pipe(catchError(() => of(null)))
      .subscribe((r) =>
        this.services.set({
          venue: r?.venue.items ?? [],
          service: r?.service.items ?? [],
          catering: r?.catering.items ?? [],
        }),
      );

    this.reviewsApi
      .getAll(undefined, { context: silentContext() })
      .pipe(catchError(() => of([] as Review[])))
      .subscribe((list) => this.reviews.set(list));
  }

  // ===== عرض البطاقات =====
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

  protected serviceLink(s: ServiceItem): unknown[] {
    return [SERVICE_BASE[s.type], s.id];
  }

  protected packagePrices(k: Package): ItemCardPrice[] {
    return [{ amount: k.price, unit: k.offerType === 'rent' ? 'price.perDay' : undefined }];
  }

  protected ownerName(id: string): string {
    return this.owners().get(id)?.business?.name ?? '';
  }

  protected reviewLink(r: Review): unknown[] | null {
    if (r.targetType === 'product') return ['/products', r.targetId];
    if (r.targetType === 'package') return ['/packages', r.targetId];
    if (r.targetType === 'business') return ['/businesses', r.targetId];
    const s = Object.values(this.services() ?? {})
      .flat()
      .find((x) => x.id === r.targetId);
    return s ? this.serviceLink(s) : null;
  }
}
