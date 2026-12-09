import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { PlatformOverview, StatsService } from '../../../core/services/stats.service';
import {
  ChartCardComponent,
  ChartSeries,
} from '../../../shared/components/chart-card/chart-card.component';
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
  ],
  template: `
    <header class="head">
      <h2>{{ 'home.dashboardTitle' | translate }}</h2>
      <a class="link" routerLink="/admin/reports">
        {{ 'sidebar.reports' | translate }}
        <mat-icon class="flip">arrow_back</mat-icon>
      </a>
    </header>

    @if (overview(); as o) {
      <div class="stats">
        <app-stat-card icon="group" [label]="'reports.users' | translate" [value]="o.users" />
        <a class="stat-link" routerLink="/admin/businesses">
          <app-stat-card
            icon="store"
            color="var(--warning)"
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
            [labels]="monthLabels()"
            [series]="revenueSeries()"
          />
          <app-chart-card
            [title]="'reports.topBusinesses' | translate"
            type="bar"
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
      gap: var(--space-5);
    }
    .head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-3);
      flex-wrap: wrap;
    }
    h2 {
      margin: 0;
    }
    .link {
      display: inline-flex;
      align-items: center;
      gap: var(--space-1);
      color: var(--primary);
      text-decoration: none;
    }
    .stats {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 200px), 1fr));
      gap: var(--space-3);
    }
    .stat-link {
      color: inherit;
      text-decoration: none;
    }
    .charts {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr));
      gap: var(--space-3);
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
