import { JordanCatalogComponent } from '../discover/jordan-catalog.component';
import { Component, computed, effect, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { areaLabel } from '../../../core/utils/governorates';
import { MarketCardComponent } from '../../../shared/components/market-card/market-card.component';
import { User } from '../../../core/models';
import { CatalogService, matchesText } from '../../../core/services/catalog.service';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { SupplierScoreComponent } from '../../../shared/components/supplier-score/supplier-score.component';
import { StatsService } from '../../../core/services/stats.service';
import { compareByScore, ItemCount, SupplierScore } from '../../../core/utils/supplier-score.utils';
import { cityLabel } from '../../../core/utils/delivery.utils';
import { CityNamePipe } from '../../../shared/pipes/city-name.pipe';
import { KitPagerComponent } from '../../../shared/admin-kit/kit-pager.component';

type RoleFilter = 'all' | 'Company' | 'ServiceProvider';
type SortBy = 'score' | 'name';

/** الشركات والمزوّدون المعتمدون فقط. [الدليل: /businesses + ملحق §3.1] */
@Component({
  selector: 'app-business-list-page',
  imports: [
    JordanCatalogComponent,
    FormsModule,
    MatButtonToggleModule,
    MatSelectModule,
    MatIconModule,
    TranslatePipe,
    MarketCardComponent,
    EmptyStateComponent,
    SupplierScoreComponent,
    CityNamePipe,
    KitPagerComponent,
  ],
  templateUrl: './business-list.page.html',
  styleUrl: '../market-list.scss',
})
export class BusinessListPage implements OnInit {
  private readonly catalog = inject(CatalogService);
  private readonly i18n = inject(TranslateService);
  private readonly stats = inject(StatsService);

  protected readonly q = signal('');
  protected readonly role = signal<RoleFilter>('all');
  protected readonly sortBy = signal<SortBy>('score');
  /** null = لم تُحمَّل بعد (أو فشلت)، فالقائمة تبقى أبجدية. */
  protected readonly scores = signal<Map<string, SupplierScore> | null>(null);
  private readonly counts = signal<Map<string, ItemCount>>(new Map());
  private readonly all = signal<User[]>([]);
  protected readonly loaded = signal(false);
  protected readonly failed = signal(false);

  protected readonly city = signal('');
  protected readonly area = signal('');
  protected readonly ratings = [4.5, 4, 3];
  protected readonly minRating = signal(0);
  protected readonly pageSize = 12;
  protected readonly page = signal(1);
  protected readonly areaKey = areaLabel;
  protected readonly toggles = [
    {
      id: 'hasItems',
      on: signal(false),
      keep: (u: User) => {
        const c = this.counts().get(u.id);
        return (u.role === 'Company' ? (c?.products ?? 0) : (c?.services ?? 0)) > 0;
      },
    },
    { id: 'hasGallery', on: signal(false), keep: (u: User) => !!u.business?.gallery?.length },
    { id: 'hasWebsite', on: signal(false), keep: (u: User) => !!u.business?.website },
  ];
  protected readonly cities = computed(() => {
    const seen = new Map<string, string>();
    for (const u of this.all()) {
      const c = u.business?.city?.trim();
      if (c && !seen.has(cityLabel(c))) seen.set(cityLabel(c), c);
    }
    return [...seen.values()];
  });
  protected readonly areas = computed(() => [
    ...new Set(this.all().flatMap((u) => u.business?.coveredAreas ?? [])),
  ]);
  protected readonly showMore = signal(false);
  protected readonly extraCount = computed(
    () =>
      (this.area() ? 1 : 0) +
      (this.minRating() ? 1 : 0) +
      this.toggles.filter((t) => t.on()).length,
  );
  protected readonly hasFilters = computed(
    () =>
      !!this.q() ||
      this.role() !== 'all' ||
      !!this.city() ||
      !!this.area() ||
      this.minRating() > 0 ||
      this.sortBy() !== 'score' ||
      this.toggles.some((t) => t.on()),
  );

  protected resetFilters(): void {
    this.q.set('');
    this.role.set('all');
    this.city.set('');
    this.area.set('');
    this.minRating.set(0);
    this.sortBy.set('score');
    this.toggles.forEach((t) => t.on.set(false));
  }

  protected readonly filtered = computed(() => {
    const scores = this.scores();
    const list = this.matching();
    return this.sortBy() === 'score' && scores
      ? [...list].sort((a, b) => compareByScore(scores.get(a.id), scores.get(b.id)))
      : list;
  });
  protected readonly paged = computed(() => {
    const start = (this.page() - 1) * this.pageSize;
    return this.filtered().slice(start, start + this.pageSize);
  });

  constructor() {
    effect(() => {
      this.filtered();
      this.page.set(1);
    });
  }

  private readonly matching = computed(() =>
    this.all()
      .filter((u) => this.role() === 'all' || u.role === this.role())
      .filter(
        (u) =>
          (!this.city() || cityLabel(u.business?.city ?? '') === cityLabel(this.city())) &&
          (!this.area() || !!u.business?.coveredAreas?.includes(this.area())) &&
          (!this.minRating() || (this.scores()?.get(u.id)?.ratingAvg ?? 0) >= this.minRating()) &&
          this.toggles.every((t) => !t.on() || t.keep(u)),
      )
      .filter((u) =>
        matchesText(
          this.q(),
          u.business?.name,
          u.business?.description,
          u.business?.city,
          u.business?.coveredAreas?.map((a) => this.i18n.instant(areaLabel(a)) as string),
        ),
      ),
  );

  ngOnInit(): void {
    this.catalog.approvedOwners().subscribe({
      next: (owners) => {
        this.all.set(
          [...owners.values()]
            .filter((u) => u.business?.name)
            .sort((a, b) => a.business!.name.localeCompare(b.business!.name)),
        );
        this.loaded.set(true);
        // الدرجات بعد القائمة: لا تؤخر ظهور الشركات.
        this.stats.supplierDirectory(this.all().map((u) => u.id)).subscribe({
          next: (d) => {
            this.scores.set(d.scores);
            this.counts.set(d.itemCounts);
          },
          error: () => this.scores.set(null),
        });
      },
      error: () => this.failed.set(true),
    });
  }

  /** «12 منتجاً» أو «3 خدمات» حسب نوع الحساب. فارغ قبل وصول البيانات. */
  protected facts(u: User): string[] {
    const c = this.counts().get(u.id);
    if (!this.scores()) return [];
    const n = u.role === 'Company' ? (c?.products ?? 0) : (c?.services ?? 0);
    const key = u.role === 'Company' ? 'biz.productCount' : 'biz.serviceCount';
    return [this.i18n.instant(key, { n })];
  }
}
