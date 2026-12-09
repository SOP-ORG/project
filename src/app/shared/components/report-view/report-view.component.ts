import { Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { TranslatePipe } from '@ngx-translate/core';
import { ExportColumn, ExportService } from '../../../core/services/export.service';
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
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatIconModule,
    TranslatePipe,
    ChartCardComponent,
    DataTableComponent,
  ],
  template: `
    <section class="report">
      <header class="bar">
        <h2>{{ title() }}</h2>
        <div class="actions">
          @if (dateKey()) {
            <mat-form-field appearance="outline" class="date">
              <mat-label>{{ 'reports.from' | translate }}</mat-label>
              <input matInput type="date" [ngModel]="from()" (ngModelChange)="from.set($event)" />
            </mat-form-field>
            <mat-form-field appearance="outline" class="date">
              <mat-label>{{ 'reports.to' | translate }}</mat-label>
              <input matInput type="date" [ngModel]="to()" (ngModelChange)="to.set($event)" />
            </mat-form-field>
          }
          <button mat-stroked-button (click)="exportExcel()">
            <mat-icon>table_view</mat-icon>
            {{ 'reports.excel' | translate }}
          </button>
          <button mat-stroked-button (click)="exportPdf()">
            <mat-icon>picture_as_pdf</mat-icon>
            {{ 'reports.pdf' | translate }}
          </button>
        </div>
      </header>

      @if (chartSeries().length) {
        <app-chart-card
          [title]="chartTitle()"
          [type]="chartType()"
          [labels]="chartLabels()"
          [series]="chartSeries()"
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
      gap: var(--space-5);
    }
    .bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-3);
    }
    h2 {
      margin: 0;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-2);
    }
    .date {
      width: 150px;
    }
  `,
})
export class ReportViewComponent<T extends Record<string, unknown>> {
  private readonly exporter = inject(ExportService);

  readonly title = input('');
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
  /** عنوان وأعمدة PDF بالإنجليزية (خطوط jsPDF لا تشكّل العربية). اختياري. */
  readonly pdfTitle = input('Report');
  readonly pdfColumns = input<ExportColumn<T>[] | null>(null);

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
    void this.exporter.toPdf(
      this.fileName(),
      this.pdfTitle(),
      this.pdfColumns() ?? this.excelColumns(),
      this.filteredRows(),
    );
  }
}
