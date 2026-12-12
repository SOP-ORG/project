import { JordanCatalogComponent } from '../discover/jordan-catalog.component';
import { Component, computed, effect, inject, input, linkedSignal, signal } from '@angular/core';
import { MarketSignalsService } from '../../../core/services/market-signals.service';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { catchError, forkJoin, of } from 'rxjs';
import { Product, ServiceItem, User } from '../../../core/models';
import { ServicesApiService } from '../../../core/services/api';
import { isOutOfStock } from '../../../core/services/availability.service';
import { CatalogService } from '../../../core/services/catalog.service';
import { CurrencyService } from '../../../core/services/currency.service';
import { RATES_FROM_JOD } from '../../../core/utils/currency.utils';
import { cityLabel } from '../../../core/utils/delivery.utils';
import { liveRefresh } from '../../../core/utils/live-refresh';
import { displayPrice } from '../../../core/utils/product-filter.utils';
import { rentDisplay } from '../../../core/utils/rent-price.utils';
import {
  SearchFilters,
  SearchHit,
  searchHits,
  SearchKind,
  SearchSort,
  weightedRating,
} from '../../../core/utils/search.utils';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ItemCardPrice } from '../../../shared/components/item-card/item-card.component';
import { MarketCardComponent } from '../../../shared/components/market-card/market-card.component';
import { EquipmentProductCardComponent } from '../../../shared/components/equipment-product-card/equipment-product-card.component';
import { CityNamePipe } from '../../../shared/pipes/city-name.pipe';
import { priceUnitKey } from '../catalog/service-list.page';

const PAGE_SIZE = 24;

interface SearchData {
  products: Product[];
  services: ServiceItem[];
  owners: Map<string, User>;
}

/**
 * البحث المتقدم (/search?q=): منتجات وخدمات وقاعات وتموين وشركات من حسابات معتمدة،
 * مع فلاتر (النوع، السعر، التقييم، الموقع) وترتيب (الصلة، السعر، التقييم، الشعبية).
 */
@Component({
  selector: 'app-search-page',
  imports: [
    JordanCatalogComponent,
    FormsModule,
    MatButtonModule,
    MatButtonToggleModule,
    MatIconModule,
    MatSelectModule,
    TranslatePipe,
    CityNamePipe,
    EmptyStateComponent,
    MarketCardComponent,
    EquipmentProductCardComponent,
  ],
  templateUrl: './search.page.html',
  styleUrls: ['../market-list.scss', './search.page.scss'],
})
export class SearchPage {
  private readonly catalog = inject(CatalogService);
  private readonly servicesApi = inject(ServicesApiService);
  private readonly router = inject(Router);
  private readonly market = inject(MarketSignalsService);
  private missTimer?: ReturnType<typeof setTimeout>;
  protected readonly currency = inject(CurrencyService);

  /** من الرابط ?q= */
  readonly q = input<string>('');
  protected readonly text = linkedSignal(() => (this.q() ?? '').trim());

  protected readonly kindOptions: SearchKind[] = [
    'product',
    'service',
    'venue',
    'catering',
    'company',
  ];
  protected readonly sorts: SearchSort[] = [
    'relevance',
    'priceAsc',
    'priceDesc',
    'rating',
    'popularity',
  ];
  protected readonly ratings = [4.5, 4, 3];

  protected readonly kinds = signal<SearchKind[]>([]);
  protected readonly minPrice = signal<number | null>(null);
  protected readonly maxPrice = signal<number | null>(null);
  protected readonly minRating = signal(0);
  protected readonly city = signal('');
  protected readonly sort = signal<SearchSort>('relevance');

  private readonly data = signal<SearchData | null>(null);
  protected readonly loaded = computed(() => !!this.data());
  protected readonly failed = signal(false);

  protected readonly filters = computed<SearchFilters>(() => ({
    text: this.text(),
    kinds: this.kinds(),
    // المدخل بالعملة المعروضة، والأسعار المحفوظة بالدينار.
    minPrice: this.toJod(this.minPrice()),
    maxPrice: this.toJod(this.maxPrice()),
    minRating: this.minRating(),
    city: this.city(),
  }));

  /** يعود لأول صفحة كلما تغيّر فلتر أو ترتيب. */
  protected readonly limit = linkedSignal({
    source: () => [this.filters(), this.sort()],
    computation: () => PAGE_SIZE,
  });

  private readonly hits = computed<SearchHit[]>(() => {
    const d = this.data();
    if (!d) return [];
    const cityOf = (id: string) => d.owners.get(id)?.business?.city ?? '';
    const products: SearchHit[] = d.products.map((p) => ({
      kind: 'product',
      id: p.id,
      texts: [p.name, p.description, ...(p.keywords ?? [])],
      price: displayPrice(p),
      rating: p.ratingAvg ?? 0,
      ratingCount: p.ratingCount ?? 0,
      popularity: (p.ratingCount ?? 0) + (p.soldQuantity ?? 0),
      cities: [cityOf(p.companyId)],
      createdAt: p.createdAt ?? '',
    }));
    const services: SearchHit[] = d.services.map((s) => ({
      kind: s.type,
      id: s.id,
      texts: [s.name, s.description, ...(s.amenities ?? [])],
      price: s.basePrice ?? null,
      rating: s.ratingAvg ?? 0,
      ratingCount: s.ratingCount ?? 0,
      popularity: s.ratingCount ?? 0,
      cities: [cityOf(s.providerId), ...(s.coveredAreas ?? [])],
      createdAt: s.createdAt ?? '',
    }));
    const companies: SearchHit[] = [...d.owners.values()]
      .filter((u) => u.business?.name)
      .map((u) => {
        const items = [
          ...d.products.filter((p) => p.companyId === u.id),
          ...d.services.filter((s) => s.providerId === u.id),
        ];
        const r = weightedRating(items);
        return {
          kind: 'company',
          id: u.id,
          texts: [u.business!.name, u.business!.description, u.business!.city],
          price: null,
          rating: r.rating,
          ratingCount: r.count,
          popularity: r.count + items.length,
          cities: [u.business!.city, ...(u.business!.coveredAreas ?? [])],
          createdAt: u.createdAt ?? '',
        };
      });
    return [...products, ...services, ...companies];
  });

  protected readonly results = computed(() => searchHits(this.hits(), this.filters(), this.sort()));
  protected readonly visible = computed(() => this.results().slice(0, this.limit()));

  /** عدد النتائج لكل نوع (مع باقي الفلاتر، دون فلتر النوع)، يظهر على أزرار الأنواع. */
  protected readonly kindCounts = computed(() => {
    const all = searchHits(this.hits(), { ...this.filters(), kinds: [] }, 'relevance');
    const counts = Object.fromEntries(this.kindOptions.map((k) => [k, 0])) as Record<
      SearchKind,
      number
    >;
    for (const h of all) counts[h.kind]++;
    return counts;
  });

  /** مدن الشركات المعتمدة (بدون تكرار بالإملاء)، لقائمة الموقع. */
  protected readonly cities = computed(() => {
    const seen = new Map<string, string>();
    for (const u of this.data()?.owners.values() ?? []) {
      const c = u.business?.city?.trim();
      if (c && !seen.has(cityLabel(c))) seen.set(cityLabel(c), c);
    }
    return [...seen.values()];
  });

  protected readonly hasFilters = computed(
    () =>
      this.kinds().length > 0 ||
      this.minPrice() != null ||
      this.maxPrice() != null ||
      this.minRating() > 0 ||
      !!this.city() ||
      this.sort() !== 'relevance',
  );

  constructor() {
    this.load();
    liveRefresh(() => this.load());
    // بحث بلا أي نتيجة (وبلا فلاتر): يُسجَّل إشارةً لـ«فرص السوق» بعد توقف الكتابة.
    effect(() => {
      const text = this.text().trim();
      const empty = this.loaded() && !this.hasFilters() && this.results().length === 0;
      clearTimeout(this.missTimer);
      if (!empty || text.length < 3) return;
      this.missTimer = setTimeout(
        () => this.market.log({ query: text, items: [], source: 'search', kind: 'missing' }),
        2500,
      );
    });
    // نص البحث يُحفظ في الرابط ليمكن مشاركته والرجوع إليه.
    effect(() => {
      const t = this.text().trim();
      if (t === (this.q() ?? '').trim()) return;
      void this.router.navigate([], {
        queryParams: { q: t || null },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
    });
  }

  private load(): void {
    forkJoin({
      products: this.catalog.products(),
      owners: this.catalog.approvedOwners(),
      services: this.servicesApi.getAll().pipe(catchError(() => of([] as ServiceItem[]))),
    }).subscribe({
      next: ({ products, owners, services }) => {
        this.failed.set(false);
        this.data.set({
          products: products.items,
          services: services.filter((s) => owners.has(s.providerId)),
          owners,
        });
      },
      error: () => {
        if (!this.data()) this.failed.set(true);
      },
    });
  }

  private toJod(v: number | null): number | null {
    return v == null ? null : v / RATES_FROM_JOD[this.currency.currency()];
  }

  /** حقل رقمي فارغ أو غير صالح = بلا حد. */
  protected setPrice(target: 'min' | 'max', raw: string): void {
    const n = raw === '' ? null : Number(raw);
    const v = n != null && Number.isFinite(n) && n >= 0 ? n : null;
    (target === 'min' ? this.minPrice : this.maxPrice).set(v);
  }

  protected resetFilters(): void {
    this.kinds.set([]);
    this.minPrice.set(null);
    this.maxPrice.set(null);
    this.minRating.set(0);
    this.city.set('');
    this.sort.set('relevance');
  }

  protected product(id: string): Product | undefined {
    return this.data()?.products.find((p) => p.id === id);
  }

  protected service(id: string): ServiceItem | undefined {
    return this.data()?.services.find((s) => s.id === id);
  }

  protected owner(id: string): User | undefined {
    return this.data()?.owners.get(id);
  }

  protected ownerName(id: string): string {
    const o = this.owner(id);
    return o?.business?.name ?? o?.fullName ?? '';
  }

  protected serviceLink(s: ServiceItem): unknown[] {
    const base = s.type === 'venue' ? '/venues' : s.type === 'catering' ? '/catering' : '/services';
    return [base, s.id];
  }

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

  protected readonly outOfStock = isOutOfStock;
}
