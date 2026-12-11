import { Component, computed, inject, input, signal } from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { Booking, Order, Rental } from '../../../core/models';
import { LanguageService } from '../../../core/services/language.service';
import { KindedRequest, revenueByMonth, statusBucket } from '../../../core/utils/stats.utils';
import { MoneyPipe } from '../../pipes/money.pipe';
import { productDisplayName } from '../../../features/company/products/sample-product-display';
import { ChartCardComponent, ChartSeries } from '../chart-card/chart-card.component';
import { RecordDetail, RecordListComponent, RecordRow } from '../record-list/record-list.component';

export type Metric = 'revenue' | 'count';

/** مفاتيح الأشهر (yyyy-MM) من الأقدم إلى الأحدث، آخرها شهر now. */
export function monthKeys(months: number, now: Date): string[] {
  return Array.from({ length: months }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (months - 1 - i), 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
}

function monthOf(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** قيمة كل شهر: الإيراد المدفوع، أو عدد الطلبات المنشأة. */
export function monthlySeries(
  requests: KindedRequest[],
  metric: Metric,
  months: number,
  now = new Date(),
): { month: string; total: number }[] {
  if (metric === 'revenue') return revenueByMonth(requests, months, now);
  return monthKeys(months, now).map((month) => ({
    month,
    total: requests.filter((x) => monthOf(x.r.createdAt) === month).length,
  }));
}

/** رسم شهري بفلاتر المدة والمقياس، وتحته طلبات المدة نفسها. */
@Component({
  selector: 'app-request-explorer',
  imports: [TranslatePipe, ChartCardComponent, RecordListComponent],
  template: `
    <div class="toolbar">
      <div class="seg" role="group" [attr.aria-label]="'activity.period' | translate">
        @for (m of periods; track m) {
          <button type="button" [attr.aria-pressed]="months() === m" (click)="months.set(m)">
            {{ 'activity.months' | translate: { n: m } }}
          </button>
        }
      </div>
      <div class="seg" role="group" [attr.aria-label]="'activity.metric' | translate">
        <button
          type="button"
          [attr.aria-pressed]="metric() === 'revenue'"
          (click)="metric.set('revenue')"
        >
          {{ 'reports.revenue' | translate }}
        </button>
        <button
          type="button"
          [attr.aria-pressed]="metric() === 'count'"
          (click)="metric.set('count')"
        >
          {{ 'activity.count' | translate }}
        </button>
      </div>
    </div>

    <dl class="summary" aria-live="polite">
      <div>
        <dt>{{ 'activity.periodTotal' | translate }}</dt>
        <dd>{{ format(summary().total) }}</dd>
      </div>
      <div>
        <dt>{{ 'activity.monthlyAverage' | translate }}</dt>
        <dd>{{ format(summary().average) }}</dd>
      </div>
      <div>
        <dt>{{ 'activity.change' | translate }}</dt>
        <dd>
          @if (summary().change === null) {
            —
          } @else {
            <bdi>{{ summary().change! > 0 ? '+' : '' }}{{ summary().change }}%</bdi>
          }
        </dd>
      </div>
      <div>
        <dt>{{ 'activity.bestMonth' | translate }}</dt>
        <dd>{{ summary().best || '—' }}</dd>
      </div>
    </dl>

    <app-chart-card
      [title]="
        (metric() === 'revenue' ? 'reports.revenueMonthly' : 'activity.monthlyCount') | translate
      "
      type="bar"
      [showLegend]="false"
      [labels]="labels()"
      [series]="chartSeries()"
    />

    <app-record-list title="activity.recent" [rows]="rows()" [viewAll]="viewAll()" />
  `,
  styles: `
    :host {
      display: grid;
      gap: 16px;
      min-inline-size: 0;
    }
    .toolbar {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: 12px;
    }
    .seg {
      display: inline-flex;
      gap: 4px;
      padding: 4px;
      border: 1px solid var(--border);
      border-radius: 999px;
      background: var(--surface);
    }
    button {
      min-block-size: 36px;
      padding: 4px 14px;
      border: 0;
      border-radius: 999px;
      background: transparent;
      color: var(--text);
      font: inherit;
      cursor: pointer;
    }
    button[aria-pressed='true'] {
      background: var(--primary);
      color: var(--on-primary);
    }
    button:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 2px;
    }
    .summary {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 160px), 1fr));
      gap: 12px;
      margin: 0;
    }
    .summary div {
      padding: 14px 16px;
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      background: var(--surface);
    }
    dt {
      color: var(--muted);
      font-size: 0.82rem;
    }
    dd {
      margin: 4px 0 0;
      font-size: 1.3rem;
      font-weight: 700;
    }
  `,
})
export class RequestExplorerComponent {
  private readonly language = inject(LanguageService);
  private readonly translate = inject(TranslateService);
  private readonly money = new MoneyPipe();

  readonly requests = input.required<KindedRequest[]>();
  /** أسماء أصحاب الأعمال حسب المعرّف (للأدمن). */
  readonly owners = input<Map<string, string> | null>(null);
  readonly viewAll = input('');

  protected readonly periods = [3, 6, 12];
  protected readonly months = signal(6);
  protected readonly metric = signal<Metric>('revenue');

  /** ضعف المدة: النصف الأول للمقارنة بالمدة السابقة. */
  private readonly doubled = computed(() =>
    monthlySeries(this.requests(), this.metric(), this.months() * 2),
  );
  private readonly current = computed(() => this.doubled().slice(this.months()));

  protected readonly labels = computed(() => this.current().map((m) => m.month));
  protected readonly chartSeries = computed<ChartSeries[]>(() => [
    {
      label: this.translate.instant(
        this.metric() === 'revenue' ? 'reports.revenue' : 'activity.count',
      ),
      data: this.current().map((m) => m.total),
    },
  ]);

  protected readonly summary = computed(() => {
    const sum = (list: { total: number }[]) => list.reduce((s, m) => s + m.total, 0);
    const now = this.current();
    const total = sum(now);
    const before = sum(this.doubled().slice(0, this.months()));
    const best = now.reduce((a, b) => (b.total > a.total ? b : a), now[0]);
    return {
      total,
      average: total / this.months(),
      change: before ? Math.round(((total - before) / before) * 100) : null,
      best: best.total ? best.month : '',
    };
  });

  protected format(value: number): string {
    return this.metric() === 'revenue'
      ? this.money.transform(value)
      : String(Math.round(value * 10) / 10);
  }

  /** طلبات المدة المختارة، الأحدث أولاً. */
  protected readonly rows = computed<RecordRow[]>(() => {
    const keys = new Set(monthKeys(this.months(), new Date()));
    return this.requests()
      .filter((x) => keys.has(monthOf(x.r.createdAt)))
      .sort((a, b) => b.r.createdAt.localeCompare(a.r.createdAt))
      .map((x) => this.toRow(x));
  });

  private day(iso: string): string {
    const d = new Date(iso);
    return Number.isNaN(d.getTime())
      ? iso
      : new Intl.DateTimeFormat(this.language.locale(), { dateStyle: 'medium' }).format(d);
  }

  private toRow({ kind, r }: KindedRequest): RecordRow {
    const bucket = statusBucket(r.status);
    const details: RecordDetail[] = [{ label: 'activity.number', value: `#${r.id}` }];
    const owners = this.owners();
    if (owners) {
      const id = (r as Order).companyId ?? (r as Booking).providerId;
      details.push({ label: 'reports.colBusiness', value: owners.get(id) ?? id });
    }
    if (kind === 'order') {
      const o = r as Order;
      details.push(
        {
          label: 'activity.items',
          value: o.items.map((i) => `${productDisplayName(i.name)} × ${i.quantity}`).join('، '),
        },
        { label: 'activity.city', value: o.deliveryCity },
      );
    } else if (kind === 'rental') {
      const x = r as Rental;
      details.push(
        { label: 'activity.when', value: `${this.day(x.startDate)} – ${this.day(x.endDate)}` },
        { label: 'activity.quantity', value: String(x.quantity) },
        { label: 'activity.deposit', value: this.money.transform(x.deposit) },
      );
    } else {
      const b = r as Booking;
      details.push(
        { label: 'activity.when', value: `${this.day(b.date)} ${b.startTime}–${b.endTime}` },
        { label: 'activity.guests', value: String(b.guests) },
      );
    }
    if (r.paidAt) details.push({ label: 'activity.paidAt', value: this.day(r.paidAt) });
    if (r.rejectReason) details.push({ label: 'activity.rejectReason', value: r.rejectReason });
    return {
      id: `${kind}-${r.id}`,
      group: bucket,
      groupLabel: `reports.bucket.${bucket}`,
      title: `activity.kind.${kind}`,
      status: `status.${r.status}`,
      date: this.day(r.createdAt),
      amount: this.money.transform(r.totalCost),
      details,
    };
  }
}
