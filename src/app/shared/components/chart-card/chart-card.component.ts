import { Component, computed, ElementRef, inject, input } from '@angular/core';
import type { ChartConfiguration, ChartData, ChartType, ScriptableContext } from 'chart.js';
import { BaseChartDirective, provideCharts, withDefaultRegisterables } from 'ng2-charts';
import { LanguageService } from '../../../core/services/language.service';
import { ThemeService } from '../../../core/services/theme.service';

export interface ChartSeries {
  label: string;
  data: number[];
}

/**
 * غلاف لـ ng2-charts (خطي، أعمدة، دائري). [الدليل: ChartCardComponent]
 * الألوان تُقرأ من متغيرات _themes.scss عبر getComputedStyle، وتُعاد عند تبديل الثيم
 * (تعتمد الدالة على ThemeService.theme، فتُحسب من جديد). لا ألوان ثابتة.
 */
@Component({
  selector: 'app-chart-card',
  imports: [BaseChartDirective],
  // التسجيل هنا لا في app.config، حتى تبقى Chart.js خارج الحزمة الأولى (تُحمَّل مع اللوحات فقط).
  providers: [provideCharts(withDefaultRegisterables())],
  template: `
    <section class="card">
      @if (title()) {
        <h3>{{ title() }}</h3>
      }
      <div class="canvas-wrap">
        <canvas baseChart [type]="type()" [data]="data()" [options]="options()"></canvas>
      </div>
    </section>
  `,
  styles: `
    :host {
      display: block;
      min-inline-size: 0;
    }
    .card {
      border: 1px solid var(--glass-edge, var(--border));
      border-radius: var(--radius-lg);
      background: var(--glass-frost, var(--surface));
      backdrop-filter: var(--glass-blur, none);
      box-shadow: 0 10px 34px var(--glass-shadow, transparent);
      padding: 20px 22px 16px;
    }
    h3 {
      margin: 0 0 14px;
      font-size: 1.05rem;
      font-weight: 650;
    }
    .canvas-wrap {
      position: relative;
      min-inline-size: 0;
      height: 280px;
    }
  `,
})
export class ChartCardComponent {
  private readonly theme = inject(ThemeService);
  private readonly language = inject(LanguageService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly title = input('');
  readonly showLegend = input(true);
  readonly type = input<ChartType>('bar');
  readonly labels = input<string[]>([]);
  readonly series = input<ChartSeries[]>([]);
  /** متغيرات CSS للألوان بالترتيب. افتراضياً لوحة اللوحات (dashboards). */
  readonly colors = input<string[] | null>(null);

  /** تُعاد عند تبديل الثيم لأنها تقرأ theme(). */
  protected readonly data = computed<ChartData>(() => {
    this.theme.theme(); // تبعية حتى يُعاد الحساب عند التبديل
    const palette = this.palette();
    const isCategorical = this.type() === 'pie' || this.type() === 'doughnut';
    return {
      labels: this.labels(),
      datasets: this.series().map((s, i) => {
        const color = palette[i % palette.length];
        return isCategorical
          ? {
              label: s.label,
              data: s.data,
              backgroundColor: this.labels().map((_, j) => palette[j % palette.length]),
            }
          : this.type() === 'line'
            ? {
                label: s.label,
                data: s.data,
                borderColor: color,
                borderWidth: 3,
                // تدرّج من لون السلسلة إلى الشفاف أسفل الخط
                backgroundColor: (ctx: ScriptableContext<'line'>) => {
                  const area = ctx.chart.chartArea;
                  if (!area) return color + '33';
                  const g = ctx.chart.ctx.createLinearGradient(0, area.top, 0, area.bottom);
                  g.addColorStop(0, color + '66');
                  g.addColorStop(1, color + '00');
                  return g;
                },
                fill: true,
                tension: 0.4,
                pointRadius: 3,
                pointHoverRadius: 6,
                pointBackgroundColor: this.readVar('--surface'),
                pointBorderColor: color,
                pointBorderWidth: 2,
              }
            : {
                label: s.label,
                data: s.data,
                backgroundColor: color,
                borderRadius: 10,
                borderSkipped: false,
                maxBarThickness: 56,
              };
      }),
    };
  });

  protected readonly options = computed<ChartConfiguration['options']>(() => {
    this.theme.theme();
    const text = this.readVar('--text');
    const muted = this.readVar('--muted');
    const border = this.readVar('--border');
    const grid = { color: border, borderDash: [4, 4] };
    const rtl = this.language.dir() === 'rtl';
    return {
      responsive: true,
      maintainAspectRatio: false,
      layout: this.showLegend() ? undefined : { padding: 8 },
      plugins: {
        legend: { display: this.showLegend(), labels: { color: text }, rtl },
        tooltip: {
          rtl,
          backgroundColor: this.readVar('--primary'),
          titleColor: this.readVar('--on-primary'),
          bodyColor: this.readVar('--on-primary'),
          cornerRadius: 10,
          padding: 10,
          displayColors: false,
        },
      },
      scales:
        this.type() === 'pie' || this.type() === 'doughnut'
          ? undefined
          : {
              // في العربية يبدأ المحور الزمني من اليمين.
              x: {
                ticks: { color: muted },
                grid: { display: false },
                border: { display: false },
                reverse: rtl,
              },
              y: {
                ticks: { color: muted },
                grid,
                border: { display: false },
                beginAtZero: true,
                position: rtl ? 'right' : 'left',
              },
            },
    };
  });

  private palette(): string[] {
    const vars = this.colors() ?? ['--chart-1', '--chart-2', '--chart-3', '--chart-4', '--chart-5'];
    return vars.map((v) => this.readVar(v));
  }

  private readVar(name: string): string {
    return getComputedStyle(this.host.nativeElement).getPropertyValue(name).trim() || '#888';
  }
}
