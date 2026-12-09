import { Component, computed, ElementRef, inject, input } from '@angular/core';
import type { ChartConfiguration, ChartData, ChartType } from 'chart.js';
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
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--surface);
      padding: 16px;
    }
    h3 {
      margin: 0 0 12px;
      font-size: 1rem;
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
          : {
              label: s.label,
              data: s.data,
              borderColor: color,
              backgroundColor: color + '33',
              fill: this.type() === 'line',
              tension: 0.3,
            };
      }),
    };
  });

  protected readonly options = computed<ChartConfiguration['options']>(() => {
    this.theme.theme();
    const text = this.readVar('--text');
    const border = this.readVar('--border');
    const grid = { color: border };
    const rtl = this.language.dir() === 'rtl';
    return {
      responsive: true,
      maintainAspectRatio: false,
      layout: this.showLegend() ? undefined : { padding: 8 },
      plugins: {
        legend: { display: this.showLegend(), labels: { color: text }, rtl },
        tooltip: { rtl },
      },
      scales:
        this.type() === 'pie' || this.type() === 'doughnut'
          ? undefined
          : {
              // في العربية يبدأ المحور الزمني من اليمين.
              x: { ticks: { color: text }, grid, reverse: rtl },
              y: {
                ticks: { color: text },
                grid,
                beginAtZero: true,
                position: rtl ? 'right' : 'left',
              },
            },
    };
  });

  private palette(): string[] {
    return ['--primary', '--info', '--success', '--warning', '--danger'].map((v) =>
      this.readVar(v),
    );
  }

  private readVar(name: string): string {
    return getComputedStyle(this.host.nativeElement).getPropertyValue(name).trim() || '#888';
  }
}
