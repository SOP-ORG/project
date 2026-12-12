import { JordanCatalogComponent } from '../discover/jordan-catalog.component';
import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { GridColumnsDirective } from '../../../shared/directives/grid-columns.directive';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatSelectModule } from '@angular/material/select';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { CompareService } from '../../../core/services/compare.service';
import { EquipmentProductCardComponent } from '../../../shared/components/equipment-product-card/equipment-product-card.component';
import { Product } from '../../../core/models';
import { Catalog, CatalogService, matchesText } from '../../../core/services/catalog.service';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ItemCardPrice } from '../../../shared/components/item-card/item-card.component';
import { CategoryNamePipe } from '../../../shared/pipes/category-name.pipe';
import { liveRefresh } from '../../../core/utils/live-refresh';
import { isOutOfStock } from '../../../core/services/availability.service';
import { rentDisplay } from '../../../core/utils/rent-price.utils';
import { CurrencyService } from '../../../core/services/currency.service';
import { RATES_FROM_JOD } from '../../../core/utils/currency.utils';
import { cityLabel } from '../../../core/utils/delivery.utils';
import {
  activeFilterCount,
  displayPrice,
  matchesProductFilters,
  ProductFilters,
} from '../../../core/utils/product-filter.utils';
import { CityNamePipe } from '../../../shared/pipes/city-name.pipe';
import { MatIconModule } from '@angular/material/icon';

type OfferFilter = 'all' | 'sale' | 'rent';
type Sort = 'newest' | 'priceAsc' | 'priceDesc' | 'rating';

const PAGE_SIZE = 12;

/** قائمة المنتجات + الفلاتر. [الدليل: صفحة 6] */
@Component({
  selector: 'app-product-list-page',
  imports: [
    JordanCatalogComponent,
    GridColumnsDirective,
    FormsModule,
    MatButtonModule,

    MatSelectModule,
    TranslatePipe,
    CategoryNamePipe,
    EmptyStateComponent,
    EquipmentProductCardComponent,
    RouterLink,
    CityNamePipe,
    MatIconModule,
  ],
  templateUrl: './product-list.page.html',
  styleUrl: './product-list.page.scss',
})
export class ProductListPage {
  /** ?q= من البحث العام في الشريط العلوي. */
  readonly q = input<string>('');

  protected readonly directory = signal(false);
  protected readonly modes = ['all', 'sale', 'rent'] as const;
  protected readonly compare = inject(CompareService);
  protected readonly currency = inject(CurrencyService);
  protected readonly catalog = signal<Catalog<Product> | null>(null);
  // Pick distinct covers from shared galleries before filtering, so previews stay stable.
  protected readonly covers = computed(() => {
    const seen = new Map<string, number>();
    const covers = new Map<string, number>();
    for (const item of this.catalog()?.items ?? []) {
      const first = item.images[0];
      if (!first) continue;
      const index = seen.get(first) ?? 0;
      covers.set(item.id, index % item.images.length);
      seen.set(first, index + 1);
    }
    return covers;
  });
  protected readonly text = linkedSignal(() => this.q() ?? '');
  /** ?category= من روابط «ابحث عن مزوّد» (الاحتياجات ومحلل الفعالية). */
  readonly category = input<string>('');
  protected readonly categoryId = linkedSignal(() => this.category() ?? '');
  /** ?offer=sale|rent من روابط «عرض الكل» في الرئيسية. */
  readonly offerParam = input<string>('', { alias: 'offer' });
  protected readonly offer = linkedSignal<OfferFilter>(() =>
    this.offerParam() === 'sale' || this.offerParam() === 'rent'
      ? (this.offerParam() as OfferFilter)
      : 'all',
  );
  protected readonly sort = signal<Sort>('newest');
  /** يعود لأول صفحة كلما تغيّر فلتر، فتظهر النتائج الجديدة من البداية. */
  protected readonly limit = linkedSignal({
    source: () => [
      this.text(),
      this.categoryId(),
      this.offer(),
      this.sort(),
      this.extra(),
      this.condition(),
      ...this.toggles.map((t) => t.on()),
    ],
    computation: () => PAGE_SIZE,
  });
  protected readonly pageSize = PAGE_SIZE;
  protected readonly sorts: Sort[] = ['newest', 'priceAsc', 'priceDesc', 'rating'];

  // ===== فلاتر إضافية: السعر، الموقع، الشركة، التقييم، التاريخ =====
  protected readonly minPrice = signal<number | null>(null);
  protected readonly maxPrice = signal<number | null>(null);
  protected readonly city = signal('');
  protected readonly companyId = signal('');
  protected readonly minRating = signal(0);
  protected readonly date = signal('');
  protected readonly conditions: Product['condition'][] = ['New', 'Excellent', 'Good', 'Fair'];
  /** حالات المنتج المختارة؛ فارغة = كل الحالات. */
  protected readonly condition = signal<Product['condition'][]>([]);
  protected readonly toggles = [
    { id: 'inStock', on: signal(false), keep: (p: Product) => !isOutOfStock(p) },
    { id: 'noSetup', on: signal(false), keep: (p: Product) => !p.setupFee },
    { id: 'noDeposit', on: signal(false), keep: (p: Product) => !p.deposit },
  ];
  private readonly pickedCount = computed(
    () => this.condition().length + this.toggles.filter((t) => t.on()).length,
  );
  protected readonly ratings = [4.5, 4, 3];
  protected readonly extra = computed<ProductFilters>(() => ({
    // المدخل بالعملة المعروضة، والأسعار المحفوظة بالدينار.
    minPrice: this.toJod(this.minPrice()),
    maxPrice: this.toJod(this.maxPrice()),
    city: this.city(),
    companyId: this.companyId(),
    minRating: this.minRating(),
    date: this.date(),
  }));
  protected readonly extraCount = computed(
    () => activeFilterCount(this.extra()) + this.pickedCount() - Number(!!this.date()),
  );
  /** لوحة «فلاتر أكثر» مفتوحة؟ تُفتح تلقائياً إن وُجد فلتر مفعّل. */
  protected readonly showMore = signal(false);

  /** الشركات التي لها منتجات معروضة، مرتبة بالاسم. */
  protected readonly companies = computed(() => {
    const c = this.catalog();
    if (!c) return [];
    const ids = new Set(c.items.map((p) => p.companyId));
    return [...ids]
      .map((id) => ({ id, name: this.ownerName(id) }))
      .filter((x) => x.name)
      .sort((a, b) => a.name.localeCompare(b.name));
  });
  /** مدن الشركات المالكة (بدون تكرار). */
  protected readonly cities = computed(() => {
    const c = this.catalog();
    if (!c) return [];
    const seen = new Map<string, string>();
    for (const p of c.items) {
      const city = c.owners.get(p.companyId)?.business?.city?.trim();
      if (city && !seen.has(cityLabel(city))) seen.set(cityLabel(city), city);
    }
    return [...seen.values()];
  });
  protected readonly hasFilters = computed(
    () =>
      !!this.text() ||
      !!this.categoryId() ||
      this.offer() !== 'all' ||
      this.sort() !== 'newest' ||
      !!this.date() ||
      this.extraCount() > 0,
  );

  protected readonly filtered = computed(() => {
    const c = this.catalog();
    if (!c) return [];
    const offer = this.offer();
    const extra = this.extra();
    const list = c.items.filter(
      (p) =>
        matchesText(this.text(), p.name, p.description, p.keywords) &&
        (!this.categoryId() || p.categoryId === this.categoryId()) &&
        (offer === 'all' || p.offerType === offer || p.offerType === 'both') &&
        matchesProductFilters(p, extra, c.owners.get(p.companyId)?.business?.city) &&
        (!this.condition().length || this.condition().includes(p.condition)) &&
        this.toggles.every((t) => !t.on() || t.keep(p)),
    );
    const sorters: Record<Sort, (a: Product, b: Product) => number> = {
      newest: (a, b) => b.createdAt.localeCompare(a.createdAt),
      priceAsc: (a, b) => displayPrice(a) - displayPrice(b),
      priceDesc: (a, b) => displayPrice(b) - displayPrice(a),
      rating: (a, b) => b.ratingAvg - a.ratingAvg,
    };
    return [...list].sort(sorters[this.sort()]);
  });

  /** أعمدة الشبكة الحالية؛ نقصّ الصف الأخير الناقص ما دام هناك المزيد خلف «عرض المزيد». */
  protected readonly columns = signal(1);
  protected readonly visible = computed(() => {
    const all = this.filtered();
    const shown = all.slice(0, this.limit());
    const cols = this.columns();
    if (shown.length >= all.length || cols < 2) return shown;
    return shown.slice(0, Math.max(cols, Math.floor(shown.length / cols) * cols));
  });

  private readonly catalogService = inject(CatalogService);

  constructor() {
    this.load();
    // تحديث حي: المخزون والمنتجات الجديدة تظهر دون إعادة تحميل الصفحة، والفلاتر تبقى كما هي.
    liveRefresh(() => this.load());
  }

  private load(): void {
    this.catalogService.products().subscribe((c) => this.catalog.set(c));
  }

  protected resetFilters(): void {
    this.text.set('');
    this.offer.set('all');
    if (this.directory()) return;
    this.categoryId.set('');
    this.sort.set('newest');
    this.minPrice.set(null);
    this.maxPrice.set(null);
    this.city.set('');
    this.companyId.set('');
    this.minRating.set(0);
    this.date.set('');
    this.condition.set([]);
    this.toggles.forEach((t) => t.on.set(false));
  }

  protected toggleCondition(value: Product['condition']): void {
    this.condition.update((list) =>
      list.includes(value) ? list.filter((v) => v !== value) : [...list, value],
    );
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

  /** المتاح للبيع حالياً (دون الحجوزات)، يُعرض في البطاقة. */
  protected stockOf(p: Product): number {
    return Math.max(0, (p.totalQuantity ?? 0) - (p.soldQuantity ?? 0));
  }

  protected ownerName(id: string): string {
    const owner = this.catalog()?.owners.get(id);
    return owner?.business?.name ?? owner?.fullName ?? '';
  }

  protected readonly outOfStock = isOutOfStock;

  protected pricesOf(p: Product): ItemCardPrice[] {
    const prices: ItemCardPrice[] = [];
    if (p.offerType !== 'rent' && p.salePrice) prices.push({ amount: p.salePrice });
    const rent = rentDisplay(p);
    if (rent) prices.push(rent);
    return prices;
  }
}
