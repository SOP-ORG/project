import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { PlatformOverview, StatsService } from '../../../core/services/stats.service';
import {
  ChartCardComponent,
  ChartSeries,
} from '../../../shared/components/chart-card/chart-card.component';
import { KitHeroComponent } from '../../../shared/admin-kit';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { StatCardComponent } from '../../../shared/components/stat-card/stat-card.component';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';

/** رئيسية الأدمن. [الدليل: AdminHomePage، الصفحة 51] قراءة فقط. */
@Component({
  selector: 'app-admin-home-page',
  imports: [
    RouterLink,
    MatIconModule,
    TranslatePipe,
    MoneyPipe,
    StatCardComponent,
    ChartCardComponent,
    EmptyStateComponent,
    KitHeroComponent,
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

    @if (overview(); as o) {
      <div class="stats">
        <app-stat-card
          icon="group"
          color="var(--primary)"
          [label]="'reports.users' | translate"
          [value]="o.users"
        />
        <a class="stat-link" [class.attn]="o.pendingBusinesses > 0" routerLink="/admin/businesses">
          <app-stat-card
            icon="store"
            color="var(--accent)"
            [label]="'reports.pendingBusinesses' | translate"
            [value]="o.pendingBusinesses"
          />
        </a>
        <app-stat-card
          icon="receipt_long"
          color="var(--info)"
          [label]="'reports.totalRequests' | translate"
          [value]="o.totalRequests"
        />
        <app-stat-card
          icon="payments"
          color="var(--success)"
          [label]="'reports.revenue' | translate"
          [value]="o.revenue | money"
        />
      </div>

      @if (o.totalRequests) {
        <div class="charts">
          <app-chart-card
            [title]="'reports.revenueMonthly' | translate"
            type="line"
            [showLegend]="false"
            [labels]="monthLabels()"
            [series]="revenueSeries()"
          />
          <app-chart-card
            [title]="'reports.topBusinesses' | translate"
            type="bar"
            [showLegend]="false"
            [labels]="bizLabels()"
            [series]="bizSeries()"
          />
        </div>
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
    .stats {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
      gap: 16px;
    }
    .stat-link {
      display: block;
      border-radius: var(--radius-lg);
      color: inherit;
      text-decoration: none;
    }
    /* انتظار موافقة: لفت انتباه بالبرتقالي فقط عند وجود طلبات معلّقة */
    .stat-link.attn {
      outline: 2px solid var(--accent);
      outline-offset: -2px;
    }
    .charts {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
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

  protected readonly overview = signal<PlatformOverview | null>(null);
  protected readonly failed = signal(false);

  protected readonly monthLabels = computed(
    () => this.overview()?.revenueMonthly.map((m) => m.month) ?? [],
  );
  protected readonly revenueSeries = computed<ChartSeries[]>(() => [
    {
      label: this.translate.instant('reports.revenue'),
      data: this.overview()?.revenueMonthly.map((m) => m.total) ?? [],
    },
  ]);
  protected readonly bizLabels = computed(
    () => this.overview()?.topBusinesses.map((b) => b.name) ?? [],
  );
  protected readonly bizSeries = computed<ChartSeries[]>(() => [
    {
      label: this.translate.instant('reports.totalRequests'),
      data: this.overview()?.topBusinesses.map((b) => b.count) ?? [],
    },
  ]);

  ngOnInit(): void {
    this.stats.platformOverview().subscribe({
      next: (o) => this.overview.set(o),
      error: () => this.failed.set(true),
    });
  }
}
