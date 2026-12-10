import { Component, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { DesignZone, RoomLayout } from '../../core/utils/ai-layout.utils';

/**
 * مخطط القاعة (SVG) ومفتاح المناطق ورسائل السعة. يستخدمه مصمم الفعالية ومحسّن التوزيع.
 * المخطط يحسبه الكود (layoutRoom)؛ null = أبعاد ناقصة أو غير صالحة.
 */
@Component({
  selector: 'app-floor-plan',
  imports: [TranslatePipe],
  template: `
    <ul class="zones">
      @for (z of zones(); track $index) {
        <li>
          <span class="dot" [attr.data-k]="z.kind"></span
          >{{ z.name === z.kind ? ('ai.layout.zone.' + z.kind | translate) : z.name }} ·
          {{ z.share }}%
        </li>
      }
    </ul>
    @if (plan(); as pl) {
      <figure class="floor">
        <svg
          [attr.viewBox]="'-0.5 -0.5 ' + (pl.width + 1) + ' ' + (pl.length + 2)"
          role="img"
          [attr.aria-label]="'ai.designer.floorPlan' | translate"
        >
          @for (z of pl.zones; track $index) {
            <rect
              class="zone"
              [attr.data-k]="z.kind"
              [attr.x]="z.x"
              [attr.y]="z.y"
              [attr.width]="z.w"
              [attr.height]="z.h"
            />
          }
          @for (t of pl.tables; track $index) {
            <circle class="table" [attr.cx]="t.x" [attr.cy]="t.y" [attr.r]="t.r" />
          }
          <rect
            class="aisle"
            [attr.x]="pl.aisle.x"
            [attr.y]="pl.aisle.y"
            [attr.width]="pl.aisle.w"
            [attr.height]="pl.aisle.h"
          />
          @for (a of pl.accessible; track $index) {
            <rect
              class="accessible-space"
              [attr.x]="a.x"
              [attr.y]="a.y"
              [attr.width]="a.w"
              [attr.height]="a.h"
            />
          }
          @for (z of pl.zones; track $index) {
            <text
              class="label"
              [attr.x]="z.x + z.w / 2"
              [attr.y]="z.y + labelY(z.h, pl)"
              [attr.font-size]="labelSize(pl)"
            >
              {{ z.name === z.kind ? ('ai.layout.zone.' + z.kind | translate) : z.name }}
            </text>
          }
          <rect class="outline" x="0" y="0" [attr.width]="pl.width" [attr.height]="pl.length" />
          <line
            class="door"
            [attr.x1]="pl.width / 2 - Math.min(1, pl.width / 8)"
            [attr.x2]="pl.width / 2 + Math.min(1, pl.width / 8)"
            [attr.y1]="pl.length"
            [attr.y2]="pl.length"
          />
          <text
            class="dims"
            [attr.x]="pl.width / 2"
            [attr.y]="pl.length + 1.2"
            [attr.font-size]="labelSize(pl)"
          >
            ▲ {{ 'ai.designer.entrance' | translate }}
          </text>
        </svg>
        <figcaption dir="ltr">{{ pl.width }} × {{ pl.length }} m</figcaption>
      </figure>
      <p [class]="pl.capacity >= guests() ? 'ok' : 'warn'" aria-live="polite">
        {{
          (pl.capacity >= guests() ? 'ai.designer.fits' : 'ai.designer.tooSmall')
            | translate: { tables: pl.tables.length, seats: pl.capacity, guests: guests() }
        }}
      </p>
      <p class="muted small">
        {{
          'ai.designer.accessSummary'
            | translate: { width: pl.aisle.w, count: pl.accessible.length }
        }}
      </p>
      @if (pl.accessible.length < pl.accessibleRequested) {
        <p class="warn">{{ 'ai.designer.accessShortage' | translate }}</p>
      }
      <p class="muted small">{{ 'ai.designer.planningOnly' | translate }}</p>
    } @else {
      <p class="muted">{{ 'ai.designer.enterDims' | translate }}</p>
    }
  `,
  styleUrl: './floor-plan.component.scss',
})
export class FloorPlanComponent {
  readonly zones = input.required<DesignZone[]>();
  readonly plan = input<RoomLayout | null>(null);
  /** عدد الضيوف الذي تُقارن به السعة. */
  readonly guests = input.required<number>();

  protected readonly Math = Math;

  protected labelSize(pl: RoomLayout): number {
    return Math.max(0.45, Math.min(pl.width, pl.length) * 0.045);
  }

  /** اسم المنطقة في أعلاها (فوق الطاولات) إن كانت عالية، وفي منتصفها إن كانت شريطاً ضيقاً. */
  protected labelY(h: number, pl: RoomLayout): number {
    const size = this.labelSize(pl);
    return h > size * 3 ? size * 0.9 : h / 2;
  }
}
