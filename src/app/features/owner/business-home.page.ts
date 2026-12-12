import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AuthService } from '../../core/services/auth.service';
import { BusinessOverview, StatsService } from '../../core/services/stats.service';
import { StatusBucket } from '../../core/utils/stats.utils';
import {
  ChartCardComponent,
  ChartSeries,
} from '../../shared/components/chart-card/chart-card.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { StatCardComponent } from '../../shared/components/stat-card/stat-card.component';
import { RequestExplorerComponent } from '../../shared/components/request-explorer/request-explorer.component';
import { QuickAccessComponent } from '../../shared/components/quick-access/quick-access.component';
import { productDisplayName } from '../company/products/sample-product-display';
import { MoneyPipe } from '../../shared/pipes/money.pipe';

const BUCKETS: StatusBucket[] = [
  'pending',
  'active',
  'completed',
  'rejected',
  'expired',
  'cancelled',
];

/**
 * الرئيسية للشركة والمزوّد (صفحة واحدة تعرف الدور من AuthService).
 * [الدليل: CompanyHomePage و ProviderHomePage، الصفحة 41]
 * قراءة فقط: لا انتقالات حالة ولا كتابة.
 */
@Component({
  selector: 'app-business-home-page',
  imports: [
    RouterLink,
    MatIconModule,
    TranslatePipe,
    MoneyPipe,
    StatCardComponent,
    ChartCardComponent,
    EmptyStateComponent,
    RequestExplorerComponent,
    QuickAccessComponent,
  ],
  template: `
    <header class="dashboard-page-header">
      <h2>{{ 'home.dashboardTitle' | translate }}</h2>
      <a class="link" [routerLink]="reportsLink()">
        {{ 'sidebar.reports' | translate }}
        <mat-icon class="flip">arrow_forward</mat-icon>
      </a>
    </header>

    <app-quick-access data-secretary-tour="quick" [role]="role()" />

    @if (overview(); as o) {
      <div class="stats" data-secretary-tour="summary">
        <app-stat-card
          icon="payments"
          color="var(--accent-ink, var(--primary))"
          [label]="'reports.revenue' | translate"
          [value]="o.stats.revenue | money"
        />
        <app-stat-card
          icon="receipt_long"
          color="var(--info)"
          [label]="'reports.totalRequests' | translate"
          [value]="o.stats.total"
        />
        <a class="stat-link" [routerLink]="requestsLink()">
          <app-stat-card
            icon="pending_actions"
            color="var(--warning)"
            [label]="'reports.pendingAction' | translate"
            [value]="o.stats.pendingAction"
          />
        </a>
        <app-stat-card
          icon="verified"
          color="var(--success)"
          [label]="'reports.qualityScore' | translate"
          [value]="o.quality + '/100'"
          [hint]="'reports.ratingHint' | translate: { avg: o.ratingAvg, n: o.ratingCount }"
        />
      </div>

      @if (o.stats.total) {
        <div class="charts" data-secretary-tour="charts">
          <app-chart-card
            [title]="'reports.requestsByStatus' | translate"
            type="doughnut"
            [labels]="bucketLabels()"
            [series]="bucketSeries()"
          />
          <section class="card top">
            <h3>{{ 'reports.topItems' | translate }}</h3>
            <ol>
              @for (t of o.topItems; track t.id) {
                <li class="requested-card">
                  <bdi>{{ productDisplayName(t.name) }}</bdi>
                  <span class="count">{{
                    'reports.requestCount' | translate: { count: t.count }
                  }}</span>
                </li>
              } @empty {
                <li class="muted">{{ 'reports.noData' | translate }}</li>
              }
            </ol>
          </section>
        </div>

        <app-request-explorer data-secretary-tour="requests" [requests]="o.requests" [viewAll]="requestsLink()" />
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
      container-type: inline-size;
      max-inline-size: 1360px;
      min-inline-size: 0;
      gap: 20px;
      margin-inline: auto;
    }
    .link {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      min-block-size: 44px;
      padding: 6px 14px;
      box-sizing: border-box;
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      background: var(--surface);
      color: var(--text);
      text-decoration: none;
    }
    .link:is(:hover, :focus-visible) {
      outline: 2px solid var(--accent);
      outline-offset: 2px;
    }
    .link mat-icon {
      color: var(--accent-ink, var(--primary));
    }
    .stats,
    .charts {
      display: grid;
      gap: 16px;
      min-inline-size: 0;
    }
    .stats {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .charts {
      grid-template-columns: minmax(0, 1fr);
    }
    .stat-link {
      color: inherit;
      text-decoration: none;
    }
    .top {
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 16px;
    }
    .top h3 {
      margin: 0 0 12px;
    }
    .top ol {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 180px), 1fr));
      gap: 10px;
      list-style: none;
      padding: 0;
      margin: 0;
    }
    .requested-card {
      display: grid;
      align-content: start;
      gap: 6px;
      padding: 14px;
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      background: var(--surface);
      overflow-wrap: anywhere;
    }
    .requested-card bdi {
      font-weight: 600;
    }
    .count {
      color: var(--muted);
      font-size: 0.875rem;
      font-variant-numeric: tabular-nums;
    }
    @container (max-width: 380px) {
      .stats {
        grid-template-columns: minmax(0, 1fr);
      }
    }
    @container (min-width: 760px) {
      .stats {
        grid-template-columns: repeat(4, minmax(0, 1fr));
      }
      .charts {
        grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
      }
    }
  `,
})
export class BusinessHomePage implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly stats = inject(StatsService);
  private readonly translate = inject(TranslateService);

  protected readonly productDisplayName = productDisplayName;
  protected readonly overview = signal<BusinessOverview | null>(null);
  protected readonly failed = signal(false);

  protected readonly role = computed(() =>
    this.auth.currentUser()?.role === 'Company' ? 'Company' : 'ServiceProvider',
  );
  private readonly base = computed(() =>
    this.auth.currentUser()?.role === 'Company' ? '/company' : '/provider',
  );
  protected readonly reportsLink = computed(() => `${this.base()}/reports`);
  protected readonly requestsLink = computed(() =>
    this.base() === '/company' ? '/company/orders' : '/provider/bookings',
  );

  protected readonly bucketLabels = computed(() =>
    BUCKETS.map((b) => this.translate.instant(`reports.bucket.${b}`)),
  );
  protected readonly bucketSeries = computed<ChartSeries[]>(() => {
    const o = this.overview();
    if (!o) return [];
    return [
      {
        label: this.translate.instant('reports.requestsByStatus'),
        data: BUCKETS.map((b) => o.stats.byBucket[b]),
      },
    ];
  });

  ngOnInit(): void {
    const user = this.auth.currentUser();
    if (!user) return;
    this.stats.overview(user).subscribe({
      next: (o) => this.overview.set(o),
      error: () => this.failed.set(true),
    });
  }
}
