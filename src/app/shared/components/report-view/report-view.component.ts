import { Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import { ExportColumn, ExportService } from '../../../core/services/export.service';
import { KitHeroComponent, KitKpi } from '../../admin-kit';
import { ChartCardComponent, ChartSeries } from '../chart-card/chart-card.component';
import { DataTableComponent, TableColumn } from '../data-table/data-table.component';
import type { ChartType } from 'chart.js';

/**
 * التقرير الموحّد: فلتر تاريخ + رسم بياني + جدول + تصدير PDF و Excel.
 * يحقّق «تقارير عن كل شيء» دون تكرار. [الدليل: ReportViewComponent]
 */
@Component({
  selector: 'app-report-view',
  imports: [
    FormsModule,
    MatIconModule,
    TranslatePipe,
    ChartCardComponent,
    DataTableComponent,
    KitHeroComponent,
  ],
  template: `
    <section class="report">
      <app-kit-hero [title]="title()" [subtitle]="subtitle()" [kpis]="kpis()" />

      <div class="tools kit-glass">
        @if (dateKey()) {
          <label class="kit-select">
            <span>{{ 'reports.from' | translate }}</span>

            <input type="date" [ngModel]="from()" (ngModelChange)="from.set($event)" />
          </label>
          <label class="kit-select">
            <span>{{ 'reports.to' | translate }}</span>

            <input type="date" [ngModel]="to()" (ngModelChange)="to.set($event)" />
          </label>
        }
        <span class="spacer"></span>
        <button type="button" class="kit-btn" (click)="exportExcel()">
          <mat-icon>table_view</mat-icon>{{ 'reports.excel' | translate }}
        </button>
        <button type="button" class="kit-btn primary" (click)="exportPdf()">
          <mat-icon>picture_as_pdf</mat-icon>{{ 'reports.pdf' | translate }}
        </button>
      </div>

      @if (chartSeries().length) {
        <app-chart-card
          [title]="chartTitle()"
          [type]="chartType()"
          [labels]="chartLabels()"
          [series]="chartSeries()"
          [showLegend]="chartSeries().length > 1"
        />
      }

      <app-data-table
        [columns]="columns()"
        [rows]="filteredRows()"
        [pageSize]="pageSize()"
        [emptyMessage]="emptyMessage()"
      />
    </section>
  `,
  styles: `
    .report {
      display: grid;
      gap: 18px;
    }
    .tools {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 12px;
      padding: 14px 16px;
    }
    .spacer {
      flex: 1;
    }
    input[type='date'] {
      padding: 10px 14px;
      border: 1px solid var(--field-border);
      border-radius: 14px;
      background: var(--surface);
      color: var(--text);
      font: inherit;
    }
    input[type='date']:focus-visible {
      outline: 2px solid var(--accent);
    }
  `,
})
export class ReportViewComponent<T extends Record<string, unknown>> {
  private readonly exporter = inject(ExportService);

  readonly title = input('');
  readonly subtitle = input('');
  /** بطاقات أرقام اختيارية في الرأس. */
  readonly kpis = input<KitKpi[]>([]);
  readonly columns = input<TableColumn<T>[]>([]);
  readonly rows = input<T[]>([]);
  readonly pageSize = input(10);
  readonly emptyMessage = input('common.empty');

  readonly chartTitle = input('');
  readonly chartType = input<ChartType>('bar');
  readonly chartLabels = input<string[]>([]);
  readonly chartSeries = input<ChartSeries[]>([]);

  /** مفتاح حقل التاريخ للفلترة (اختياري). القيمة نص ISO أو YYYY-MM-DD. */
  readonly dateKey = input<(keyof T & string) | null>(null);
  /** اسم ملف التصدير بدون امتداد. */
  readonly fileName = input('report');
  /** عنوان وأعمدة PDF للواجهة الإنجليزية. اختياري. */
  readonly pdfTitle = input('Report');
  readonly pdfColumns = input<ExportColumn<T>[] | null>(null);
  /** نص العلامة المائية في PDF (اسم الشركة). فارغ = اسم المنصة. */
  readonly watermark = input<string | null>(null);

  protected readonly from = signal('');
  protected readonly to = signal('');

  protected readonly filteredRows = computed(() => {
    const key = this.dateKey();
    if (!key) return this.rows();
    const from = this.from();
    const to = this.to();
    if (!from && !to) return this.rows();
    return this.rows().filter((row) => {
      const day = String(row[key] ?? '').slice(0, 10);
      if (from && day < from) return false;
      if (to && day > to) return false;
      return true;
    });
  });

  private excelColumns(): ExportColumn<T>[] {
    return this.columns().map((c) => ({ key: c.key, header: c.header }));
  }

  protected exportExcel(): void {
    void this.exporter.toExcel(this.fileName(), this.excelColumns(), this.filteredRows());
  }

  protected exportPdf(): void {
    // الواجهة العربية تصدّر الأعمدة والعنوان المترجمين كاملين.
    const arabic = document.documentElement.dir === 'rtl';
    void this.exporter.toPdf(
      this.fileName(),
      arabic ? this.title() || this.pdfTitle() : this.pdfTitle(),
      arabic ? this.excelColumns() : (this.pdfColumns() ?? this.excelColumns()),
      this.filteredRows(),
      this.watermark(),
    );
  }
}
