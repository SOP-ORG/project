import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { LanguageService } from '../../../core/services/language.service';
import { ExportColumn } from '../../../core/services/export.service';
import { businessNames, ownerOf, StatsService } from '../../../core/services/stats.service';
import { localDayOf } from '../../../core/utils/date.utils';
import {
  effectiveStatus,
  KindedRequest,
  netAmount,
  revenueByMonth,
} from '../../../core/utils/stats.utils';
import { KitKpi } from '../../../shared/admin-kit';
import { ChartSeries } from '../../../shared/components/chart-card/chart-card.component';
import { TableColumn } from '../../../shared/components/data-table/data-table.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ReportViewComponent } from '../../../shared/components/report-view/report-view.component';

const KIND_EN: Record<string, string> = { order: 'Order', rental: 'Rental', booking: 'Booking' };

interface AdminRow extends Record<string, unknown> {
  id: string;
  kind: string;
  /** التسمية الإنجليزية لعمود PDF الإنجليزي (خطوط jsPDF لا ترسم العربية). */
  kindEn: string;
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
        [subtitle]="'reports.adminSubtitle' | translate"
        [kpis]="kpis()"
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
  private readonly language = inject(LanguageService);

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
    { key: 'kindEn', header: 'Type' },
    { key: 'total', header: 'Amount (JOD)' },
    { key: 'date', header: 'Date' },
  ];

  protected readonly kpis = computed<KitKpi[]>(() => {
    this.language.lang();
    const t = (k: string) => this.translate.instant(k);
    const rows = this.rows();
    const sum = rows.reduce((n, r) => n + r.total, 0);
    return [
      {
        label: t('reports.totalRequests'),
        icon: 'receipt_long',
        tone: 'kit-t-info',
        value: rows.length,
      },
      {
        label: t('reports.revenue'),
        icon: 'payments',
        tone: 'kit-t-success',
        value: sum.toFixed(2),
      },
      {
        label: t('adminLists.kpiAvgPrice'),
        icon: 'trending_up',
        tone: 'kit-t-accent',
        value: rows.length ? (sum / rows.length).toFixed(2) : '0.00',
      },
    ];
  });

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
                kindEn: KIND_EN[req.kind] ?? req.kind,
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
