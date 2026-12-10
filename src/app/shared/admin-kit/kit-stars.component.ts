import { Component, computed, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';

/** نجوم التقييم (ممتلئة/نصف/فارغة) مع الرقم، أو "بلا تقييم" إذا لا توجد تقييمات. */
@Component({
  selector: 'app-kit-stars',
  imports: [MatIconModule, TranslatePipe],
  template: `
    @if (count() > 0) {
      <span class="stars" role="img" [attr.aria-label]="value().toFixed(1) + ' / 5'">
        @for (s of icons(); track $index) {
          <mat-icon aria-hidden="true">{{ s }}</mat-icon>
        }
      </span>
      <span class="val">{{ value().toFixed(1) }}</span>
    } @else {
      <span class="none">— {{ 'adminProducts.noRating' | translate }}</span>
    }
  `,
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .stars {
      display: inline-flex;
    }
    mat-icon {
      width: 16px;
      height: 16px;
      font-size: 16px;
      color: var(--accent);
    }
    .val {
      font-variant-numeric: tabular-nums;
    }
    .none {
      color: var(--muted);
      font-size: 0.9rem;
    }
  `,
})
export class KitStarsComponent {
  readonly value = input.required<number>();
  /** عدد التقييمات؛ 0 = بلا تقييم. */
  readonly count = input.required<number>();

  protected readonly icons = computed(() => {
    const v = this.value();
    const full = Math.floor(v);
    const half = v - full >= 0.5;
    return Array.from({ length: 5 }, (_, i) =>
      i < full ? 'star' : i === full && half ? 'star_half' : 'star_border',
    );
  });
}
