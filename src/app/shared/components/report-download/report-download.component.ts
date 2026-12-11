import { Component, inject, input, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ReportService } from '../../../core/services/report.service';
import { ToastService } from '../../../core/services/toast.service';
import { ReportDoc } from '../../../core/utils/report.utils';

/** تاريخ اليوم بلغة التقرير. */
export function reportDate(lang: 'ar' | 'en'): string {
  return new Date().toLocaleString(lang === 'ar' ? 'ar-JO' : 'en-GB', { dateStyle: 'long', timeStyle: 'short' });
}

/** لغة التقرير والتذييل والتاريخ: لغة الواجهة الحالية. تُنشر مع كل تقرير. */
export function reportMeta(translate: TranslateService): { lang: 'ar' | 'en'; footer: string; generated: string } {
  const lang = (translate.currentLang() ?? 'ar').startsWith('ar') ? 'ar' : 'en';
  return {
    lang,
    footer: translate.instant('ai.report.footer'),
    generated: translate.instant('ai.report.generated', { date: reportDate(lang) }),
  };
}

/**
 * زر «تحميل التقرير» تحت نتيجة أي أداة ذكاء اصطناعي. [الدليل: ReportDownloadComponent]
 * الصفحة تمرّر دالة تبني التقرير من نتيجتها الحالية، فلا يُبنى شيء إلا عند الضغط.
 */
@Component({
  selector: 'app-report-download',
  imports: [MatButtonModule, MatIconModule, MatProgressSpinnerModule, TranslatePipe],
  template: `
    <button mat-stroked-button type="button" [disabled]="busy()" (click)="download()">
      @if (busy()) {
        <mat-spinner diameter="18" />
      } @else {
        <mat-icon>download</mat-icon>
      }
      {{ 'ai.report.download' | translate }}
    </button>
  `,
  styles: `
    :host {
      display: inline-block;
    }
    mat-spinner {
      display: inline-block;
      margin-inline-end: 8px;
    }
  `,
})
export class ReportDownloadComponent {
  private readonly reports = inject(ReportService);
  private readonly toast = inject(ToastService);

  /** تبني التقرير من نتيجة الصفحة الحالية. قد تكون غير متزامنة (مثل التقاط صورة مخطط). */
  readonly build = input.required<() => ReportDoc | null | Promise<ReportDoc | null>>();
  protected readonly busy = signal(false);

  protected async download(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    try {
      const doc = await this.build()();
      if (!doc) return;
      await this.reports.downloadPdf(doc);
      this.toast.success('ai.report.done');
    } catch {
      this.toast.error('ai.report.failed');
    } finally {
      this.busy.set(false);
    }
  }

}
