import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ExportColumn } from '../../../core/services/export.service';
import { businessNames, ownerOf, StatsService } from '../../../core/services/stats.service';
import { localDayOf } from '../../../core/utils/date.utils';
import {
  effectiveStatus,
  KindedRequest,
  netAmount,
  revenueByMonth,
} from '../../../core/utils/stats.utils';
import { ChartSeries } from '../../../shared/components/chart-card/chart-card.component';
import { TableColumn } from '../../../shared/components/data-table/data-table.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ReportViewComponent } from '../../../shared/components/report-view/report-view.component';

interface AdminRow extends Record<string, unknown> {
  id: string;
  kind: string;
  business: string;
  status: string;
  total: number;
  date: string;
}

/** تقارير المنصّة للأدمن. [الدليل: AdminReportsPage، الصفحة 59] قراءة فقط. */
@Component({
  selector: 'app-admin-reports-page',
  imports: [TranslatePipe, ReportViewComponent, EmptyStateComponent],
  template: `
    @if (loaded()) {
      <app-report-view
        [title]="'sidebar.reports' | translate"
        [columns]="columns()"
        [rows]="rows()"
        dateKey="date"
        fileName="report-platform"
        pdfTitle="Platform report"
        [pdfColumns]="pdfColumns"
        [chartTitle]="'reports.revenueMonthly' | translate"
        chartType="bar"
        [chartLabels]="monthLabels()"
        [chartSeries]="revenueSeries()"
        emptyMessage="reports.noData"
      />
    } @else if (failed()) {
      <app-empty-state icon="cloud_off" message="errors.generic" />
    }
  `,
})
export class AdminReportsPage implements OnInit {
  private readonly stats = inject(StatsService);
  private readonly translate = inject(TranslateService);

  private readonly requests = signal<KindedRequest[]>([]);
  protected readonly rows = signal<AdminRow[]>([]);
  protected readonly loaded = signal(false);
  protected readonly failed = signal(false);

  protected readonly columns = computed<TableColumn<AdminRow>[]>(() => [
    { key: 'id', header: '#' },
    { key: 'kind', header: this.translate.instant('reports.colKind') },
    { key: 'business', header: this.translate.instant('reports.colBusiness') },
    { key: 'status', header: this.translate.instant('reports.colStatus') },
    { key: 'total', header: this.translate.instant('reports.colTotal'), numeric: true },
    { key: 'date', header: this.translate.instant('reports.colDate') },
  ]);

  protected readonly pdfColumns: ExportColumn<AdminRow>[] = [
    { key: 'id', header: '#' },
    { key: 'kind', header: 'Type' },
    { key: 'total', header: 'Amount (JOD)' },
    { key: 'date', header: 'Date' },
  ];

  private readonly monthly = computed(() => revenueByMonth(this.requests(), 12));
  protected readonly monthLabels = computed(() => this.monthly().map((m) => m.month));
  protected readonly revenueSeries = computed<ChartSeries[]>(() => [
    { label: this.translate.instant('reports.revenue'), data: this.monthly().map((m) => m.total) },
  ]);

  ngOnInit(): void {
    this.stats.platformData().subscribe({
      next: ({ users, requests }) => {
        const names = businessNames(users);
        this.requests.set(requests);
        this.rows.set(
          requests
            .map((req): AdminRow => {
              const owner = ownerOf(req);
              return {
                id: req.r.id,
                kind: this.translate.instant(`events.kind.${req.kind}`),
                business: names.get(owner) ?? owner,
                status: this.translate.instant(`status.${effectiveStatus(req.r)}`),
                total: netAmount(req),
                date: localDayOf(req.r.createdAt),
              };
            })
            .sort((a, b) => b.date.localeCompare(a.date)),
        );
        this.loaded.set(true);
      },
      error: () => this.failed.set(true),
    });
  }
}
