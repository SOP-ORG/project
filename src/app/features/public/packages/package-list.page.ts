import { JordanCatalogComponent } from '../discover/jordan-catalog.component';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { TranslatePipe } from '@ngx-translate/core';
import { CurrencyService } from '../../../core/services/currency.service';
import { RATES_FROM_JOD } from '../../../core/utils/currency.utils';
import { PackageCardComponent } from '../../../shared/components/package-card/package-card.component';
import { catchError, forkJoin, map, of } from 'rxjs';
import { EventType, Package, User } from '../../../core/models';
import { CatalogService } from '../../../core/services/catalog.service';
import { PackageService } from '../../../core/services/package.service';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { KitPagerComponent } from '../../../shared/admin-kit/kit-pager.component';

type KindFilter = 'all' | 'Company' | 'ServiceProvider';

/** الباقات المفعّلة من الحسابات المعتمدة فقط. [الدليل: PackageListPage + ملحق §9] */
@Component({
  selector: 'app-package-list-page',
  imports: [
    JordanCatalogComponent,
    FormsModule,
    MatButtonToggleModule,
    MatSelectModule,
    MatIconModule,
    TranslatePipe,
    PackageCardComponent,
    EmptyStateComponent,
    KitPagerComponent,
  ],
  templateUrl: './package-list.page.html',
  styleUrl: '../market-list.scss',
})
export class PackageListPage {
  private readonly packages = inject(PackageService);
  private readonly catalog = inject(CatalogService);

  protected readonly eventTypes: EventType[] = [
    'Wedding',
    'Conference',
    'Exhibition',
    'Birthday',
    'Graduation',
    'Other',
  ];
  protected readonly text = signal('');
  protected readonly kind = signal<KindFilter>('all');
  protected readonly eventType = signal<string>('');
  protected readonly currency = inject(CurrencyService);
  protected readonly sorts = ['newest', 'priceAsc', 'priceDesc'] as const;
  protected readonly sort = signal<(typeof this.sorts)[number]>('newest');
  protected readonly ownerId = signal('');
  protected readonly guests = signal<number | null>(null);
  protected readonly minPrice = signal<number | null>(null);
  protected readonly maxPrice = signal<number | null>(null);
  protected readonly offerTypes = ['sale', 'rent'] as const;
  /** بيع أو تأجير؛ فارغة = الكل. */
  protected readonly offers = signal<string[]>([]);
  protected readonly pageSize = 12;
  protected readonly page = signal(1);

  protected readonly data = toSignal(
    forkJoin({ list: this.packages.active(), owners: this.catalog.approvedOwners() }).pipe(
      // الباقة تظهر فقط إن كان مالكها معتمداً.
      map(({ list, owners }) => ({ list: list.filter((p) => owners.has(p.ownerId)), owners })),
      catchError(() => of({ list: [] as Package[], owners: new Map<string, User>() })),
    ),
  );

  /** أصحاب الباقات المعروضة، مرتبين بالاسم. */
  protected readonly providers = computed(() => {
    const d = this.data();
    if (!d) return [];
    return [...new Set(d.list.map((p) => p.ownerId))]
      .map((id) => ({ id, name: this.ownerName(d.owners, id) }))
      .sort((a, b) => a.name.localeCompare(b.name));
  });

  protected readonly visible = computed(() => {
    // الأسعار تُدخل بالعملة المعروضة وتُحفظ بالدينار.
    const rate = RATES_FROM_JOD[this.currency.currency()];
    const min = this.minPrice();
    const max = this.maxPrice();
    const guests = this.guests();
    const offers = this.offers();
    const text = this.text().trim().toLowerCase();
    const list = (this.data()?.list ?? []).filter(
      (p) =>
        (this.kind() === 'all' || p.ownerRole === this.kind()) &&
        (!text || `${p.name} ${p.description}`.toLowerCase().includes(text)) &&
        (!this.eventType() || p.eventType === this.eventType()) &&
        (!this.ownerId() || p.ownerId === this.ownerId()) &&
        (min == null || p.price * rate >= min) &&
        (max == null || p.price * rate <= max) &&
        (!guests || !p.attendees || p.attendees >= guests) &&
        (!offers.length || offers.includes(p.offerType ?? '')),
    );
    return list.sort((a, b) =>
      this.sort() === 'priceAsc'
        ? a.price - b.price
        : this.sort() === 'priceDesc'
          ? b.price - a.price
          : b.createdAt.localeCompare(a.createdAt),
    );
  });
  protected readonly paged = computed(() => {
    const start = (this.page() - 1) * this.pageSize;
    return this.visible().slice(start, start + this.pageSize);
  });

  constructor() {
    effect(() => {
      this.visible();
      this.page.set(1);
    });
  }

  protected readonly showMore = signal(false);
  protected readonly extraCount = computed(
    () =>
      (this.ownerId() ? 1 : 0) +
      (this.guests() != null ? 1 : 0) +
      (this.minPrice() != null || this.maxPrice() != null ? 1 : 0) +
      (this.offers().length ? 1 : 0),
  );
  protected readonly hasFilters = computed(
    () =>
      !!this.text() ||
      this.kind() !== 'all' ||
      !!this.eventType() ||
      !!this.ownerId() ||
      this.guests() != null ||
      this.minPrice() != null ||
      this.maxPrice() != null ||
      this.offers().length > 0 ||
      this.sort() !== 'newest',
  );

  protected resetFilters(): void {
    this.text.set('');
    this.kind.set('all');
    this.eventType.set('');
    this.ownerId.set('');
    this.guests.set(null);
    this.minPrice.set(null);
    this.maxPrice.set(null);
    this.offers.set([]);
    this.sort.set('newest');
  }

  protected toggleOffer(value: string): void {
    this.offers.update((list) =>
      list.includes(value) ? list.filter((v) => v !== value) : [...list, value],
    );
  }

  /** حقل رقمي فارغ أو غير صالح = بلا حد. */
  protected toNumber(raw: string): number | null {
    const n = Number(raw);
    return raw !== '' && Number.isFinite(n) && n >= 0 ? n : null;
  }

  protected ownerName(owners: Map<string, User>, id: string): string {
    const owner = owners.get(id);
    return owner?.business?.name ?? owner?.fullName ?? '';
  }
}
