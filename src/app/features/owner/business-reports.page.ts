import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { forkJoin } from 'rxjs';
import { Booking, Order, Rental } from '../../core/models';
import { AuthService } from '../../core/services/auth.service';
import { ExportColumn } from '../../core/services/export.service';
import { StatsService } from '../../core/services/stats.service';
import {
  effectiveStatus,
  KindedRequest,
  netAmount,
  revenueByMonth,
} from '../../core/utils/stats.utils';
import { localDayOf } from '../../core/utils/date.utils';
import { ChartSeries } from '../../shared/components/chart-card/chart-card.component';
import { TableColumn } from '../../shared/components/data-table/data-table.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { ReportViewComponent } from '../../shared/components/report-view/report-view.component';

interface ReportRow extends Record<string, unknown> {
  id: string;
  kind: string;
  item: string;
  status: string;
  total: number;
  date: string;
}

/**
 * التقارير المالية للشركة والمزوّد (صفحة مشتركة). [الدليل: BusinessReportsPage، الصفحة 49]
 * فلتر بالتاريخ، رسم الإيرادات الشهرية، جدول الطلبات، تصدير Excel و PDF.
 */
@Component({
  selector: 'app-business-reports-page',
  imports: [TranslatePipe, ReportViewComponent, EmptyStateComponent],
  template: `
    @if (loaded()) {
      <app-report-view
        [title]="'sidebar.reports' | translate"
        [columns]="columns()"
        [rows]="rows()"
        dateKey="date"
        [fileName]="fileName()"
        pdfTitle="Business report"
        [watermark]="auth.currentUser()?.business?.name ?? null"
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
export class BusinessReportsPage implements OnInit {
  protected readonly auth = inject(AuthService);
  private readonly stats = inject(StatsService);
  private readonly translate = inject(TranslateService);

  private readonly requests = signal<KindedRequest[]>([]);
  protected readonly rows = signal<ReportRow[]>([]);
  protected readonly loaded = signal(false);
  protected readonly failed = signal(false);

  protected readonly fileName = computed(
    () => `report-${this.auth.currentUser()?.role === 'Company' ? 'company' : 'provider'}`,
  );

  protected readonly columns = computed<TableColumn<ReportRow>[]>(() => [
    { key: 'id', header: '#' },
    { key: 'kind', header: this.translate.instant('reports.colKind') },
    { key: 'item', header: this.translate.instant('reports.colItem') },
    { key: 'status', header: this.translate.instant('reports.colStatus') },
    { key: 'total', header: this.translate.instant('reports.colTotal'), numeric: true },
    { key: 'date', header: this.translate.instant('reports.colDate') },
  ]);

  /** أعمدة PDF المختصرة للواجهة الإنجليزية. */
  protected readonly pdfColumns: ExportColumn<ReportRow>[] = [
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
    const user = this.auth.currentUser();
    if (!user) return;
    forkJoin({
      items: this.stats.businessItems(user),
      requests: this.stats.businessRequests(user),
    }).subscribe({
      next: ({ items, requests }) => {
        const names = new Map(items.map((i) => [i.id, i.name]));
        this.requests.set(requests);
        this.rows.set(
          requests
            .map((req) => this.toRow(req, names))
            .sort((a, b) => b.date.localeCompare(a.date)),
        );
        this.loaded.set(true);
      },
      error: () => this.failed.set(true),
    });
  }

  private toRow(req: KindedRequest, names: Map<string, string>): ReportRow {
    const { kind, r } = req;
    let item: string;
    if (kind === 'order') {
      item = (r as Order).items.map((i) => names.get(i.productId) ?? i.name).join('، ');
    } else if (kind === 'rental') {
      const id = (r as Rental).productId;
      item = names.get(id) ?? id;
    } else {
      const id = (r as Booking).serviceId;
      item = names.get(id) ?? id;
    }
    return {
      id: r.id,
      kind: this.translate.instant(`events.kind.${kind}`),
      item,
      status: this.translate.instant(`status.${effectiveStatus(r)}`),
      total: netAmount(req),
      date: localDayOf(r.createdAt),
    };
  }
}
