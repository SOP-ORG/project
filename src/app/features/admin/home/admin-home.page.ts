import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { PlatformOverview, StatsService } from '../../../core/services/stats.service';
import { businessStats, isPaid, netAmount, StatusBucket } from '../../../core/utils/stats.utils';
import {
  ChartCardComponent,
  ChartSeries,
} from '../../../shared/components/chart-card/chart-card.component';
import { KitHeroComponent } from '../../../shared/admin-kit';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import {
  ChartStatComponent,
  StatPoint,
  weekly,
} from '../../../shared/components/chart-stat/chart-stat.component';
import { LanguageService } from '../../../core/services/language.service';
import { RequestExplorerComponent } from '../../../shared/components/request-explorer/request-explorer.component';
import { QuickAccessComponent } from '../../../shared/components/quick-access/quick-access.component';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';

const BUCKETS: StatusBucket[] = [
  'pending',
  'active',
  'completed',
  'rejected',
  'expired',
  'cancelled',
];

/** رئيسية الأدمن. [الدليل: AdminHomePage، الصفحة 51] قراءة فقط. */
@Component({
  selector: 'app-admin-home-page',
  imports: [
    RouterLink,
    MatIconModule,
    TranslatePipe,
    MoneyPipe,
    ChartStatComponent,
    ChartCardComponent,
    EmptyStateComponent,
    KitHeroComponent,
    RequestExplorerComponent,
    QuickAccessComponent,
  ],
  template: `
    <app-kit-hero
      [title]="'home.dashboardTitle' | translate"
      [subtitle]="'home.adminSubtitle' | translate"
    >
      <a kitActions class="link" routerLink="/admin/reports">
        {{ 'sidebar.reports' | translate }}
        <mat-icon class="flip">arrow_back</mat-icon>
      </a>
    </app-kit-hero>

    <app-quick-access data-secretary-tour="quick" role="Admin" />

    @if (overview(); as o) {
      <div class="stats" data-secretary-tour="summary">
        <app-chart-stat
          label="reports.users"
          link="/admin/users"
          [value]="o.users"
          [points]="userPoints()"
        />
        <app-chart-stat
          label="reports.pendingBusinesses"
          link="/admin/businesses"
          [value]="o.pendingBusinesses"
          [points]="businessPoints()"
        />
        <app-chart-stat
          label="reports.totalRequests"
          [value]="o.totalRequests"
          [points]="requestPoints()"
        />
        <app-chart-stat
          label="reports.revenue"
          [value]="o.revenue | money"
          [points]="revenuePoints()"
        />
      </div>

      @if (o.totalRequests) {
        <div class="charts" data-secretary-tour="charts">
          <app-chart-card
            [title]="'reports.topBusinesses' | translate"
            type="bar"
            [showLegend]="false"
            [labels]="bizLabels()"
            [series]="bizSeries()"
          />
          <app-chart-card
            [title]="'reports.requestsByStatus' | translate"
            type="doughnut"
            [labels]="statusLabels()"
            [series]="statusSeries()"
          />
        </div>
        <app-request-explorer data-secretary-tour="requests" [requests]="o.requests" [owners]="o.businessNames" />
      } @else {
        <app-empty-state icon="insights" message="reports.noData" />
      }
    } @else if (failed()) {
      <app-empty-state icon="cloud_off" message="errors.generic" />
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: 20px;
    }
    .head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }
    h2 {
      margin: 0;
      font-size: clamp(1.8rem, 3vw, 2.4rem);
    }
    .link {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 10px 20px;
      border-radius: 999px;
      background: var(--primary);
      color: var(--on-primary);
      font-weight: 600;
      text-decoration: none;
      transition:
        background 0.25s,
        transform 0.25s;
    }
    .link:hover {
      background: var(--accent);
      transform: translateY(-2px);
    }
    /* شريط واحد، والفواصل من خلفية الإطار. */
    .stats {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 250px), 1fr));
      gap: 1px;
      overflow: hidden;
      border: 1px solid var(--border);
      border-radius: var(--radius-lg);
      background: var(--border);
    }
    .charts {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr));
      gap: 16px;
    }
    @media (min-width: 1100px) {
      .charts {
        grid-template-columns: 3fr 2fr;
      }
    }
  `,
})
export class AdminHomePage implements OnInit {
  private readonly stats = inject(StatsService);
  private readonly translate = inject(TranslateService);
  private readonly language = inject(LanguageService);
  private readonly money = new MoneyPipe();

  protected readonly overview = signal<PlatformOverview | null>(null);
  protected readonly failed = signal(false);

  protected readonly bizLabels = computed(
    () => this.overview()?.topBusinesses.map((b) => b.name) ?? [],
  );
  protected readonly bizSeries = computed<ChartSeries[]>(() => [
    {
      label: this.translate.instant('reports.totalRequests'),
      data: this.overview()?.topBusinesses.map((b) => b.count) ?? [],
    },
  ]);

  protected readonly statusLabels = computed(() =>
    BUCKETS.map((b) => this.translate.instant(`reports.bucket.${b}`)),
  );
  protected readonly statusSeries = computed<ChartSeries[]>(() => {
    const byBucket = businessStats(this.overview()?.requests ?? []).byBucket;
    return [
      {
        label: this.translate.instant('reports.requestsByStatus'),
        data: BUCKETS.map((b) => byBucket[b]),
      },
    ];
  });

  protected readonly userPoints = computed(() => this.datePoints(this.overview()?.userDates));
  protected readonly businessPoints = computed(() =>
    this.datePoints(this.overview()?.businessDates),
  );
  protected readonly requestPoints = computed(() =>
    this.datePoints(this.overview()?.requests.map((x) => x.r.createdAt)),
  );
  protected readonly revenuePoints = computed(() =>
    this.weekPoints(
      (this.overview()?.requests ?? [])
        .filter((x) => isPaid(x.r))
        .map((x) => ({ when: x.r.paidAt ?? x.r.createdAt, amount: netAmount(x) })),
      (total) => this.money.transform(total),
    ),
  );

  /** عدد ما أُنشئ في كل أسبوع. */
  private datePoints(dates: string[] = []): StatPoint[] {
    return this.weekPoints(dates.map((when) => ({ when, amount: 1 })));
  }

  /** آخر 12 أسبوعاً، وكل عمود معنون بتاريخ بدايته. */
  private weekPoints(
    items: { when: string; amount: number }[],
    format?: (total: number) => string,
  ): StatPoint[] {
    const day = new Intl.DateTimeFormat(this.language.locale(), {
      month: 'short',
      day: 'numeric',
    });
    return weekly(items).map(({ start, total }) => ({
      label: day.format(start),
      value: total,
      display: format?.(total),
    }));
  }

  ngOnInit(): void {
    this.stats.platformOverview().subscribe({
      next: (o) => this.overview.set(o),
      error: () => this.failed.set(true),
    });
  }
}
