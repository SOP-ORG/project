import { liveRefresh } from '../../../core/utils/live-refresh';
import { Component, computed, inject, input, linkedSignal, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatSelectModule } from '@angular/material/select';
import { TranslatePipe } from '@ngx-translate/core';
import { MarketCardComponent } from '../../../shared/components/market-card/market-card.component';
import { ServiceItem, ServiceType } from '../../../core/models';
import { Catalog, CatalogService, matchesText } from '../../../core/services/catalog.service';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ItemCardPrice } from '../../../shared/components/item-card/item-card.component';
import { CategoryNamePipe } from '../../../shared/pipes/category-name.pipe';

const PAGE_SIZE = 12;

/** مسار كل نوع. */
export const SERVICE_BASE: Record<ServiceType, string> = {
  service: '/services',
  venue: '/venues',
  catering: '/catering',
};

/** وحدة السعر حسب نموذج التسعير. */
export function priceUnitKey(s: ServiceItem): string {
  return `price.${s.pricingModel}`;
}

/** قائمة الخدمات أو القاعات أو التموين: مكوّن واحد يقرأ نوعه من route.data.type. [الدليل: 16، 20، 23] */
@Component({
  selector: 'app-service-list-page',
  imports: [
    FormsModule,
    MatButtonModule,
    MatSelectModule,
    TranslatePipe,
    CategoryNamePipe,
    MarketCardComponent,
    EmptyStateComponent,
  ],
  templateUrl: './service-list.page.html',
  styleUrl: '../market-list.scss',
})
export class ServiceListPage implements OnInit {
  private readonly catalogService = inject(CatalogService);

  /** من route.data. */
  readonly type = input<ServiceType>('service');

  protected readonly catalog = signal<Catalog<ServiceItem> | null>(null);
  protected readonly text = signal('');
  /** ?category= من روابط «ابحث عن مزوّد» (الاحتياجات ومحلل الفعالية). */
  readonly category = input<string>('');
  protected readonly categoryId = linkedSignal(() => this.category() ?? '');
  protected readonly guests = signal<number | null>(null);
  /** يعود لأول صفحة كلما تغيّر فلتر. */
  protected readonly limit = linkedSignal({
    source: () => [this.text(), this.categoryId(), this.guests()],
    computation: () => PAGE_SIZE,
  });
  protected readonly pageSize = PAGE_SIZE;
  protected readonly base = computed(() => SERVICE_BASE[this.type()]);

  protected readonly filtered = computed(() => {
    const c = this.catalog();
    if (!c) return [];
    const guests = this.guests();
    return c.items
      .filter(
        (s) =>
          matchesText(this.text(), s.name, s.description, s.amenities) &&
          (!this.categoryId() || s.categoryId === this.categoryId()) &&
          (!guests || !s.maxGuests || s.maxGuests >= guests) &&
          (!guests || !s.minOrder || s.minOrder <= guests),
      )
      .sort((a, b) => b.ratingAvg - a.ratingAvg);
  });

  protected readonly visible = computed(() => this.filtered().slice(0, this.limit()));

  constructor() {
    // تحديث حي للبيانات دون إعادة تحميل الصفحة؛ الفلاتر تبقى كما هي.
    liveRefresh(() => this.load());
  }

  ngOnInit(): void {
    this.load();
  }

  private load(): void {
    this.catalogService.services(this.type()).subscribe((c) => this.catalog.set(c));
  }

  protected ownerName(id: string): string {
    const owner = this.catalog()?.owners.get(id);
    return owner?.business?.name ?? owner?.fullName ?? '';
  }

  protected pricesOf(s: ServiceItem): ItemCardPrice[] {
    return [{ amount: s.basePrice, unit: priceUnitKey(s) }];
  }
}
