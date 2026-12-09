import { Component, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { ImageFallbackDirective } from '../../directives/image-fallback.directive';
import { MoneyPipe } from '../../pipes/money.pipe';

export interface ItemCardPrice {
  amount: number;
  /** مفتاح ترجمة للوحدة: price.perDay، price.perPerson... */
  unit?: string;
}

/**
 * بطاقة عنصر في القوائم (منتج، خدمة، قاعة، تموين).
 * ProductCard و ServiceCard في الدليل يشتركان في هذا الشكل؛ الفروق تأتي من المدخلات.
 */
@Component({
  selector: 'app-item-card',
  imports: [RouterLink, MatIconModule, TranslatePipe, MoneyPipe, ImageFallbackDirective],
  template: `
    <a class="card" [routerLink]="link()">
      <img
        appImageFallback
        [src]="image() || 'images/placeholder.svg'"
        [alt]="title()"
        loading="lazy"
      />
      <div class="body">
        <h3>{{ title() }}</h3>
        @if (subtitle()) {
          <p class="muted owner">{{ subtitle() }}</p>
        }
        <div class="meta">
          @for (p of prices(); track $index) {
            <span class="price">
              {{ p.amount | money }}
              @if (p.unit) {
                <small>{{ p.unit | translate }}</small>
              }
            </span>
          }
        </div>
        <div class="foot">
          @if (ratingCount() > 0) {
            <span class="rating"
              ><mat-icon>star</mat-icon>{{ rating().toFixed(1) }} ({{ ratingCount() }})</span
            >
          }
          @if (badge()) {
            <span class="badge">{{ badge()! | translate }}</span>
          }
        </div>
      </div>
    </a>
  `,
  styles: `
    .card {
      display: flex;
      flex-direction: column;
      height: 100%;
      overflow: hidden;
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--bg);
      color: var(--text);
      text-decoration: none;
      transition:
        border-color 0.15s ease,
        transform 0.15s ease;
    }
    .card:hover,
    .card:focus-visible {
      border-color: var(--primary);
      transform: translateY(-2px);
    }
    img {
      width: 100%;
      aspect-ratio: 4 / 3;
      object-fit: cover;
      background: var(--surface);
    }
    .body {
      display: flex;
      flex: 1;
      flex-direction: column;
      gap: 6px;
      padding: 12px 14px 14px;
    }
    h3 {
      margin: 0;
      font-size: 1rem;
      line-height: 1.4;
    }
    .owner {
      margin: 0;
      font-size: 0.85rem;
    }
    .meta {
      display: flex;
      flex-wrap: wrap;
      gap: 4px 12px;
    }
    .price {
      font-weight: 700;
      color: var(--primary);
    }
    .price small {
      font-weight: 400;
      color: var(--muted);
    }
    .foot {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-block-start: auto;
      font-size: 0.85rem;
    }
    .rating {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      color: var(--warning);
    }
    .rating mat-icon {
      width: 18px;
      height: 18px;
      font-size: 18px;
    }
    .badge {
      padding: 2px 8px;
      border-radius: 999px;
      background: var(--surface);
      border: 1px solid var(--border);
      color: var(--muted);
    }
    @media (prefers-reduced-motion: reduce) {
      .card {
        transition: none;
      }
      .card:hover {
        transform: none;
      }
    }
  `,
})
export class ItemCardComponent {
  readonly link = input.required<string | unknown[]>();
  readonly title = input.required<string>();
  readonly subtitle = input<string>();
  readonly image = input<string>();
  readonly prices = input<ItemCardPrice[]>([]);
  readonly rating = input(0);
  readonly ratingCount = input(0);
  /** مفتاح ترجمة لشارة صغيرة (مثل offer.rent). */
  readonly badge = input<string | null>(null);
}
