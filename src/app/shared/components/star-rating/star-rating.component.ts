import { Component, computed, input, model } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';

/**
 * نجوم التقييم: للعرض (readonly) أو للاختيار بربط ثنائي [(value)].
 * عند الاختيار تعمل كمجموعة أزرار راديو، فتدعم لوحة المفاتيح وقارئ الشاشة.
 */
@Component({
  selector: 'app-star-rating',
  imports: [MatIconModule, TranslatePipe],
  template: `
    @if (readonly()) {
      <span
        class="stars"
        role="img"
        [attr.aria-label]="'reviews.starsLabel' | translate: { n: value() }"
      >
        @for (s of stars; track s) {
          <mat-icon [class.on]="s - 0.5 <= rounded()">{{ icon(s) }}</mat-icon>
        }
      </span>
    } @else {
      <span
        class="stars pick"
        role="radiogroup"
        [attr.aria-label]="'reviews.yourRating' | translate"
      >
        @for (s of stars; track s) {
          <button
            type="button"
            role="radio"
            [attr.aria-checked]="s === value()"
            [attr.aria-label]="'reviews.starsLabel' | translate: { n: s }"
            (click)="value.set(s)"
          >
            <mat-icon [class.on]="s <= value()">{{
              s <= value() ? 'star' : 'star_border'
            }}</mat-icon>
          </button>
        }
      </span>
    }
  `,
  styles: `
    .stars {
      display: inline-flex;
      align-items: center;
      vertical-align: middle;
    }
    mat-icon {
      color: var(--muted);
      font-size: var(--star-size, 18px);
      width: var(--star-size, 18px);
      height: var(--star-size, 18px);
    }
    mat-icon.on {
      color: var(--accent);
      font-variation-settings: 'FILL' 1;
    }
    .pick {
      --star-size: 32px;
    }
    button {
      border: 0;
      background: none;
      padding: 2px;
      cursor: pointer;
      border-radius: 6px;
    }
    button:focus-visible {
      outline: 2px solid var(--primary);
    }
  `,
})
export class StarRatingComponent {
  readonly value = model(0);
  readonly readonly = input(false);

  protected readonly stars = [1, 2, 3, 4, 5];
  protected readonly rounded = computed(() => Math.round(this.value() * 2) / 2);

  protected icon(s: number): string {
    const v = this.rounded();
    if (s <= v) return 'star';
    return s - 0.5 === v ? 'star_half' : 'star_border';
  }
}
