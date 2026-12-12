import { serviceImage, serviceIllustration } from '../../../core/utils/service-media.utils';
import { JordanCatalogComponent } from '../discover/jordan-catalog.component';
import { liveRefresh } from '../../../core/utils/live-refresh';
import { GridColumnsDirective } from '../../../shared/directives/grid-columns.directive';
import { Component, computed, inject, input, linkedSignal, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { catchError, of } from 'rxjs';
import { BookingsApiService } from '../../../core/services/api';
import { CurrencyService } from '../../../core/services/currency.service';
import { RATES_FROM_JOD } from '../../../core/utils/currency.utils';
import { cityLabel } from '../../../core/utils/delivery.utils';
import {
  activeServiceFilterCount,
  amenityOptions,
  matchesServiceFilters,
  ServiceFilters,
} from '../../../core/utils/service-filter.utils';
import { todayLocal } from '../../../core/utils/date.utils';
import { CityNamePipe } from '../../../shared/pipes/city-name.pipe';
import { TranslatePipe } from '@ngx-translate/core';
import { MarketCardComponent } from '../../../shared/components/market-card/market-card.component';
import { Booking, EventType, ServiceItem, ServiceType } from '../../../core/models';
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
    JordanCatalogComponent,
    GridColumnsDirective,
    FormsModule,
    MatButtonModule,
    MatSelectModule,
    TranslatePipe,
    CategoryNamePipe,
    MarketCardComponent,
    EmptyStateComponent,
    MatIconModule,
    CityNamePipe,
  ],
  templateUrl: './service-list.page.html',
  styleUrl: '../catalog-shell.scss',
})
export class ServiceListPage implements OnInit {
  protected readonly serviceImage = serviceImage;
  protected readonly serviceIllustration = serviceIllustration;
  private readonly catalogService = inject(CatalogService);

  /** من route.data. */
  readonly type = input<ServiceType>('service');

  protected readonly catalog = signal<Catalog<ServiceItem> | null>(null);
  protected readonly text = signal('');
  /** ?category= من روابط «ابحث عن مزوّد» (الاحتياجات ومحلل الفعالية). */
  readonly category = input<string>('');
  protected readonly categoryId = linkedSignal(() => this.category() ?? '');
  protected readonly guests = signal<number | null>(null);

  // ===== فلاتر إضافية: الموقع، السعر، التاريخ (للكل) + نوع الفعالية والمرافق (للقاعات) =====
  private readonly bookingsApi = inject(BookingsApiService);
  protected readonly currency = inject(CurrencyService);
  protected readonly eventTypes: EventType[] = [
    'Wedding',
    'Conference',
    'Exhibition',
    'Birthday',
    'Graduation',
    'Other',
  ];
  protected readonly minDate = todayLocal();
  protected readonly city = signal('');
  protected readonly minPrice = signal<number | null>(null);
  protected readonly maxPrice = signal<number | null>(null);
  protected readonly eventType = signal<EventType | ''>('');
  protected readonly amenities = signal<string[]>([]);
  protected readonly date = signal('');
  protected readonly directory = signal(false);
  protected readonly showMore = signal(false);
  protected readonly sorts = ['rating', 'newest', 'priceAsc', 'priceDesc'] as const;
  protected readonly sort = signal<(typeof this.sorts)[number]>('rating');
  protected readonly providerId = signal('');
  protected readonly ratings = [4.5, 4, 3];
  protected readonly minRating = signal(0);
  protected readonly pricingModels: ServiceItem['pricingModel'][] = [
    'perHour',
    'perBooking',
    'perPerson',
  ];
  /** طرق التسعير المختارة؛ فارغة = الكل. */
  protected readonly pricing = signal<ServiceItem['pricingModel'][]>([]);
  protected readonly toggles = [
    { id: 'hasPackages', on: signal(false), keep: (s: ServiceItem) => !!s.tiers?.length },
    // الجمعة = 5، السبت = 6.
    {
      id: 'weekend',
      on: signal(false),
      keep: (s: ServiceItem) => !!s.workingDays?.some((d) => d === 5 || d === 6),
    },
  ];
  private readonly pickedCount = computed(
    () =>
      this.pricing().length +
      this.toggles.filter((t) => t.on()).length +
      (this.providerId() ? 1 : 0) +
      (this.minRating() ? 1 : 0),
  );
  /** المزوّدون الذين لهم عروض في هذا القسم، مرتبين بالاسم. */
  protected readonly providers = computed(() =>
    [...new Set(this.catalog()?.items.map((s) => s.providerId) ?? [])]
      .map((id) => ({ id, name: this.ownerName(id) }))
      .filter((x) => x.name)
      .sort((a, b) => a.name.localeCompare(b.name)),
  );
  /** الحجوزات تُحمَّل مرة واحدة عند أول اختيار لتاريخ. null = غير محمّلة أو فشلت. */
  private readonly bookings = signal<Booking[] | null>(null);
  private bookingsRequested = false;

  protected readonly extra = computed<ServiceFilters>(() => ({
    city: this.city(),
    // المدخل بالعملة المعروضة، والأسعار المحفوظة بالدينار.
    minPrice: this.toJod(this.minPrice()),
    maxPrice: this.toJod(this.maxPrice()),
    eventType: this.type() === 'venue' ? this.eventType() : '',
    amenities: this.type() === 'venue' ? this.amenities() : [],
    date: this.date(),
  }));
  protected readonly extraCount = computed(
    () =>
      activeServiceFilterCount(this.extra()) -
      Number(!!this.date()) +
      this.pickedCount() +
      (this.guests() != null ? 1 : 0),
  );
  protected readonly amenityList = computed(() => amenityOptions(this.catalog()?.items ?? []));
  /** مدن المزوّدين والمناطق التي يغطونها (بدون تكرار بالإملاء). */
  protected readonly cities = computed(() => {
    const c = this.catalog();
    if (!c) return [];
    const seen = new Map<string, string>();
    for (const s of c.items) {
      for (const place of [
        c.owners.get(s.providerId)?.business?.city ?? '',
        ...(s.coveredAreas ?? []),
      ]) {
        const t = place.trim();
        if (t && !seen.has(cityLabel(t))) seen.set(cityLabel(t), t);
      }
    }
    return [...seen.values()];
  });
  protected readonly hasFilters = computed(
    () =>
      !!this.text() ||
      !!this.categoryId() ||
      this.guests() != null ||
      this.sort() !== 'rating' ||
      !!this.date() ||
      this.extraCount() > 0,
  );

  /** يعود لأول صفحة كلما تغيّر فلتر. */
  protected readonly limit = linkedSignal({
    source: () => [
      this.text(),
      this.categoryId(),
      this.guests(),
      this.extra(),
      this.bookings(),
      this.sort(),
      this.providerId(),
      this.minRating(),
      this.pricing(),
      ...this.toggles.map((t) => t.on()),
    ],
    computation: () => PAGE_SIZE,
  });
  protected readonly pageSize = PAGE_SIZE;
  protected readonly base = computed(() => SERVICE_BASE[this.type()]);

  protected readonly filtered = computed(() => {
    const c = this.catalog();
    if (!c) return [];
    const guests = this.guests();
    const extra = this.extra();
    const bookings = this.bookings();
    return c.items
      .filter(
        (s) =>
          matchesText(this.text(), s.name, s.description, s.amenities) &&
          (!this.categoryId() || s.categoryId === this.categoryId()) &&
          (!guests || !s.maxGuests || s.maxGuests >= guests) &&
          (!guests || !s.minOrder || s.minOrder <= guests) &&
          matchesServiceFilters(s, extra, c.owners.get(s.providerId)?.business?.city, bookings) &&
          (!this.providerId() || s.providerId === this.providerId()) &&
          s.ratingAvg >= this.minRating() &&
          (!this.pricing().length || this.pricing().includes(s.pricingModel)) &&
          this.toggles.every((t) => !t.on() || t.keep(s)),
      )
      .sort((a, b) => {
        switch (this.sort()) {
          case 'newest':
            return b.createdAt.localeCompare(a.createdAt);
          case 'priceAsc':
            return a.basePrice - b.basePrice;
          case 'priceDesc':
            return b.basePrice - a.basePrice;
          default:
            return b.ratingAvg - a.ratingAvg;
        }
      });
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

  protected setDate(value: string): void {
    this.date.set(value);
    if (value && !this.bookingsRequested) {
      this.bookingsRequested = true;
      // فشل التحميل: يبقى الفلتر على أيام العمل فقط.
      this.bookingsApi
        .getAll()
        .pipe(catchError(() => of(null)))
        .subscribe((list) => this.bookings.set(list));
    }
  }

  protected setPrice(target: 'min' | 'max', raw: string): void {
    const n = raw === '' ? null : Number(raw);
    const v = n != null && Number.isFinite(n) && n >= 0 ? n : null;
    (target === 'min' ? this.minPrice : this.maxPrice).set(v);
  }

  private toJod(v: number | null): number | null {
    return v == null ? null : v / RATES_FROM_JOD[this.currency.currency()];
  }

  protected resetFilters(): void {
    this.text.set('');
    this.categoryId.set('');
    this.guests.set(null);
    this.city.set('');
    this.minPrice.set(null);
    this.maxPrice.set(null);
    this.eventType.set('');
    this.amenities.set([]);
    this.date.set('');
    this.sort.set('rating');
    this.providerId.set('');
    this.minRating.set(0);
    this.pricing.set([]);
    this.toggles.forEach((t) => t.on.set(false));
  }

  protected togglePricing(value: ServiceItem['pricingModel']): void {
    this.pricing.update((list) =>
      list.includes(value) ? list.filter((v) => v !== value) : [...list, value],
    );
  }

  protected ownerName(id: string): string {
    const owner = this.catalog()?.owners.get(id);
    return owner?.business?.name ?? owner?.fullName ?? '';
  }

  protected pricesOf(s: ServiceItem): ItemCardPrice[] {
    return [{ amount: s.basePrice, unit: priceUnitKey(s) }];
  }
}
