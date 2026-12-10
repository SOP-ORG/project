import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatSelectModule } from '@angular/material/select';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { CompareService } from '../../../core/services/compare.service';
import { CompareToggleComponent } from '../../../shared/components/compare-toggle/compare-toggle.component';
import { MarketCardComponent } from '../../../shared/components/market-card/market-card.component';
import { Product } from '../../../core/models';
import { Catalog, CatalogService, matchesText } from '../../../core/services/catalog.service';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ItemCardPrice } from '../../../shared/components/item-card/item-card.component';
import { CategoryNamePipe } from '../../../shared/pipes/category-name.pipe';
import { liveRefresh } from '../../../core/utils/live-refresh';
import { isOutOfStock } from '../../../core/services/availability.service';
import { rentDailyRate, rentDisplay } from '../../../core/utils/rent-price.utils';

type OfferFilter = 'all' | 'sale' | 'rent';
type Sort = 'newest' | 'priceAsc' | 'priceDesc' | 'rating';

const PAGE_SIZE = 12;

/** أقل سعر ظاهر للمنتج، للترتيب. */
function displayPrice(p: Product): number {
  return Math.min(p.salePrice ?? Infinity, rentDailyRate(p) ?? Infinity);
}

/** قائمة المنتجات + الفلاتر. [الدليل: صفحة 6] */
@Component({
  selector: 'app-product-list-page',
  imports: [
    FormsModule,
    MatButtonModule,
    MatButtonToggleModule,
    MatSelectModule,
    TranslatePipe,
    CategoryNamePipe,
    EmptyStateComponent,
    MarketCardComponent,
    CompareToggleComponent,
    RouterLink,
  ],
  templateUrl: './product-list.page.html',
  styleUrl: './product-list.page.scss',
})
export class ProductListPage {
  /** ?q= من البحث العام في الشريط العلوي. */
  readonly q = input<string>('');

  protected readonly compare = inject(CompareService);
  protected readonly catalog = signal<Catalog<Product> | null>(null);
  protected readonly text = linkedSignal(() => this.q() ?? '');
  /** ?category= من روابط «ابحث عن مزوّد» (الاحتياجات ومحلل الفعالية). */
  readonly category = input<string>('');
  protected readonly categoryId = linkedSignal(() => this.category() ?? '');
  protected readonly offer = signal<OfferFilter>('all');
  protected readonly sort = signal<Sort>('newest');
  /** يعود لأول صفحة كلما تغيّر فلتر، فتظهر النتائج الجديدة من البداية. */
  protected readonly limit = linkedSignal({
    source: () => [this.text(), this.categoryId(), this.offer(), this.sort()],
    computation: () => PAGE_SIZE,
  });
  protected readonly pageSize = PAGE_SIZE;
  protected readonly sorts: Sort[] = ['newest', 'priceAsc', 'priceDesc', 'rating'];

  protected readonly filtered = computed(() => {
    const c = this.catalog();
    if (!c) return [];
    const offer = this.offer();
    const list = c.items.filter(
      (p) =>
        matchesText(this.text(), p.name, p.description, p.keywords) &&
        (!this.categoryId() || p.categoryId === this.categoryId()) &&
        (offer === 'all' || p.offerType === offer || p.offerType === 'both'),
    );
    const sorters: Record<Sort, (a: Product, b: Product) => number> = {
      newest: (a, b) => b.createdAt.localeCompare(a.createdAt),
      priceAsc: (a, b) => displayPrice(a) - displayPrice(b),
      priceDesc: (a, b) => displayPrice(b) - displayPrice(a),
      rating: (a, b) => b.ratingAvg - a.ratingAvg,
    };
    return [...list].sort(sorters[this.sort()]);
  });

  protected readonly visible = computed(() => this.filtered().slice(0, this.limit()));

  private readonly catalogService = inject(CatalogService);

  constructor() {
    this.load();
    // تحديث حي: المخزون والمنتجات الجديدة تظهر دون إعادة تحميل الصفحة، والفلاتر تبقى كما هي.
    liveRefresh(() => this.load());
  }

  private load(): void {
    this.catalogService.products().subscribe((c) => this.catalog.set(c));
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
