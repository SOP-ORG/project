import { Component, computed, input, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';

export interface StatPoint {
  label: string;
  value: number;
  /** القيمة كما تُعرض (مبلغ منسّق مثلاً). */
  display?: string;
}

/** نسبة تغيّر آخر 4 نقاط (أسابيع) عن الأربع التي قبلها، أو null إن تعذّرت المقارنة. */
export function lastChange(points: StatPoint[], size = 4): number | null {
  if (points.length < size * 2) return null;
  const sum = (list: StatPoint[]) => list.reduce((total, p) => total + p.value, 0);
  const before = sum(points.slice(-size * 2, -size));
  return before ? Math.round(((sum(points.slice(-size)) - before) / before) * 100) : null;
}

/** مجموع القيم في كل أسبوع من الأسابيع الأخيرة، الأقدم أولاً، وآخرها ينتهي الآن. */
export function weekly(
  items: { when: string; amount: number }[],
  weeks = 12,
  now = new Date(),
): { start: Date; total: number }[] {
  const week = 7 * 24 * 60 * 60 * 1000;
  const totals = new Array<number>(weeks).fill(0);
  for (const { when, amount } of items) {
    const age = Math.floor((now.getTime() - new Date(when).getTime()) / week);
    if (age >= 0 && age < weeks) totals[weeks - 1 - age] += amount;
  }
  return totals.map((total, i) => ({
    start: new Date(now.getTime() - (weeks - i) * week),
    total: Math.round(total * 100) / 100,
  }));
}

/** منحنى ناعم يمرّ بكل نقطة دون أن يتجاوز قيمتها. */
export function curve(coords: { x: number; y: number }[]): string {
  return coords
    .map((c, i) => {
      if (!i) return `M${c.x},${c.y}`;
      const p = coords[i - 1];
      const mid = +((p.x + c.x) / 2).toFixed(1);
      return `C${mid},${p.y} ${mid},${c.y} ${c.x},${c.y}`;
    })
    .join(' ');
}

/** مواضع النقاط داخل مربع 100×40. */
export function plot(points: StatPoint[]): { x: number; y: number }[] {
  const values = points.map((p) => p.value);
  const min = Math.min(...values);
  const span = Math.max(...values) - min;
  return values.map((v, i) => ({
    x: values.length > 1 ? +((i / (values.length - 1)) * 100).toFixed(1) : 50,
    y: span ? +(36 - ((v - min) / span) * 32).toFixed(1) : 20,
  }));
}

/**
 * خلية مؤشر: رقم ونسبة تغيّر الشهر عن سابقه، وبجانبها خط بياني.
 * المرور أو التركيز أو الضغط على الخط يعرض قيمة ذلك الأسبوع مكان الإجمالي.
 */
@Component({
  selector: 'app-chart-stat',
  imports: [MatIconModule, RouterLink, TranslatePipe],
  template: `
    <div class="body" aria-live="polite">
      <span class="label">
        @if (link()) {
          <a [routerLink]="link()">{{ label() | translate }}</a>
        } @else {
          {{ label() | translate }}
        }
      </span>
      <span class="line">
        <span class="value">{{
          active() ? (active()!.display ?? active()!.value) : value()
        }}</span>
        @if (change() !== null) {
          <span class="badge" [class.down]="change()! < 0">
            <mat-icon aria-hidden="true">{{
              change()! < 0 ? 'trending_down' : 'trending_up'
            }}</mat-icon>
            <bdi>{{ change()! > 0 ? '+' : '' }}{{ change() }}%</bdi>
          </span>
        }
      </span>
    </div>

    @if (points().length) {
      <div class="spark" (mouseleave)="hover.set(null)">
        @if (active(); as p) {
          <span class="point-date" role="tooltip" [title]="p.label">{{ p.label }}</span>
        }
        <svg viewBox="0 0 100 40" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient [attr.id]="fillId" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stop-color="currentColor" stop-opacity="0.32" />
              <stop offset="1" stop-color="currentColor" stop-opacity="0" />
            </linearGradient>
          </defs>
          <path class="area" [attr.d]="area()" [attr.fill]="'url(#' + fillId + ')'" />
          <path class="curve" [attr.d]="line()" />
        </svg>
        @if (dot(); as d) {
          @if (active()) {
            <i class="guide" [style.left.%]="d.x"></i>
          }
          <i class="dot" [style.left.%]="d.x" [style.top.%]="d.y * 2.5"></i>
        }
        <div class="hits">
          @for (p of points(); track p.label; let i = $index) {
            <button
              type="button"
              [attr.aria-label]="p.label + ': ' + (p.display ?? p.value)"
              [attr.aria-pressed]="pinned() === i"
              (mouseenter)="hover.set(i)"
              (focus)="hover.set(i)"
              (blur)="hover.set(null)"
              (click)="pinned.set(pinned() === i ? null : i)"
            ></button>
          }
        </div>
      </div>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      min-inline-size: 0;
      padding: 18px 20px;
      background: var(--surface);
    }
    .body {
      display: grid;
      gap: 6px;
      min-inline-size: 0;
    }
    .label {
      color: var(--muted);
      font-size: 0.85rem;
    }
    a {
      color: inherit;
      text-decoration: none;
    }
    a:hover {
      text-decoration: underline;
    }
    .line {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px;
    }
    .value {
      font-size: 1.55rem;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
    }
    .badge {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 8px;
      border-radius: 8px;
      color: var(--success);
      background: color-mix(in srgb, var(--success) 14%, transparent);
      font-size: 0.8rem;
    }
    .badge.down {
      color: var(--danger, var(--error));
      background: color-mix(in srgb, var(--danger, var(--error)) 14%, transparent);
    }
    .badge mat-icon {
      width: 16px;
      height: 16px;
      font-size: 16px;
    }
    /* المحور الزمني يبقى من اليسار لليمين. */
    .spark {
      position: relative;
      direction: ltr;
      flex: 1 1 110px;
      max-inline-size: 170px;
      block-size: 52px;
      /* لون المشروع: خمري في الفاتح وفضي في الداكن. */
      color: var(--primary);
    }
    .point-date {
      position: absolute;
      inset-block-end: calc(100% + 6px);
      inset-inline: 0;
      z-index: 2;
      box-sizing: border-box;
      padding: 4px 8px;
      border: 1px solid var(--border);
      border-radius: 6px;
      background: var(--surface);
      color: var(--muted);
      font-size: 0.7rem;
      line-height: 1.4;
      text-align: center;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      pointer-events: none;
    }
    svg {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      overflow: visible;
    }
    svg {
      animation: reveal 0.9s ease-out both;
    }
    @keyframes reveal {
      from {
        clip-path: inset(-10% 100% -10% 0);
      }
      to {
        clip-path: inset(-10% -4% -10% 0);
      }
    }
    .curve {
      fill: none;
      stroke: currentColor;
      stroke-width: 2;
      stroke-linecap: round;
      stroke-linejoin: round;
      vector-effect: non-scaling-stroke;
    }
    .guide {
      position: absolute;
      inset-block: 0;
      border-left: 1px dashed var(--border);
    }
    .dot {
      position: absolute;
      width: 8px;
      height: 8px;
      border: 2px solid var(--surface);
      border-radius: 50%;
      background: currentColor;
      box-shadow: 0 0 0 4px color-mix(in srgb, currentColor 22%, transparent);
      transform: translate(-50%, -50%);
      transition:
        left 0.15s,
        top 0.15s;
    }
    @media (prefers-reduced-motion: reduce) {
      svg {
        animation: none;
      }
      .dot {
        transition: none;
      }
    }
    .hits {
      position: absolute;
      inset: -6px -8px;
      display: flex;
    }
    button {
      flex: 1;
      padding: 0;
      border: 0;
      background: transparent;
      cursor: pointer;
    }
    button:focus-visible {
      outline: 2px solid var(--accent);
    }
  `,
})
export class ChartStatComponent {
  private static nextId = 0;
  protected readonly fillId = `spark-fill-${ChartStatComponent.nextId++}`;

  readonly label = input.required<string>();
  readonly value = input.required<string | number>();
  readonly points = input<StatPoint[]>([]);
  readonly link = input('');

  protected readonly hover = signal<number | null>(null);
  protected readonly pinned = signal<number | null>(null);
  private readonly activeIndex = computed(() => this.hover() ?? this.pinned());
  protected readonly active = computed(() => {
    const i = this.activeIndex();
    return i === null ? null : (this.points()[i] ?? null);
  });
  protected readonly change = computed(() => lastChange(this.points()));

  private readonly coords = computed(() => plot(this.points()));
  protected readonly line = computed(() => curve(this.coords()));
  protected readonly area = computed(() => `${this.line()} L100,40 L0,40 Z`);
  protected readonly dot = computed(() => {
    // بلا تفاعل تبقى النقطة على آخر أسبوع.
    return this.coords()[this.activeIndex() ?? this.coords().length - 1] ?? null;
  });
}
