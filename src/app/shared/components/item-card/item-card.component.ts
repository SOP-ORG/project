import { Component, computed, input } from '@angular/core';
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
 * البطاقة حاوية (container query): تتكيّف مقاساتها مع عرضها في الشبكة.
 */
@Component({
  selector: 'app-item-card',
  imports: [RouterLink, MatIconModule, TranslatePipe, MoneyPipe, ImageFallbackDirective],
  template: `
    <a class="card" [routerLink]="link()">
      <div class="media">
        <img
          appImageFallback
          [src]="image() || 'images/placeholder.svg'"
          [alt]="title()"
          loading="lazy"
        />
        @if (badge()) {
          <span class="badge" [class]="'badge ' + tone()">
            <mat-icon>{{ toneIcon[tone()] ?? 'sell' }}</mat-icon>{{ badge()! | translate }}
          </span>
        }
      </div>
      <div class="body">
        <h3 [title]="title()">{{ title() }}</h3>
        <div class="meta">
          @if (subtitle()) {
            <span class="pill owner">
              <mat-icon>storefront</mat-icon><span>{{ subtitle() }}</span>
            </span>
          }
          @if (ratingCount() > 0) {
            <span class="pill rating">
              <mat-icon class="fill">star</mat-icon>{{ rating().toFixed(1) }}
              <small>({{ ratingCount() }})</small>
            </span>
          }
        </div>
        <div class="foot">
          <div class="prices">
            @for (p of prices(); track $index; let first = $first) {
              <span class="price" [class.main]="first">
                {{ p.amount | money }}
                @if (p.unit) {
                  <small>{{ p.unit | translate }}</small>
                }
              </span>
            }
          </div>
          <span class="go" aria-hidden="true"><mat-icon class="flip">arrow_forward</mat-icon></span>
        </div>
      </div>
    </a>
  `,
  styles: `
    :host {
      display: block;
      container-type: inline-size;
    }
    .card {
      display: flex;
      flex-direction: column;
      height: 100%;
      overflow: hidden;
      border: 1px solid color-mix(in srgb, var(--primary) 14%, var(--border));
      border-radius: 26px;
      background: linear-gradient(
        180deg,
        var(--surface) 0%,
        color-mix(in srgb, var(--primary) 4%, var(--surface)) 100%
      );
      backdrop-filter: var(--glass);
      -webkit-backdrop-filter: var(--glass);
      box-shadow: var(--highlight), var(--shadow);
      color: var(--text);
      text-decoration: none;
      transition:
        box-shadow 0.2s ease,
        transform 0.2s ease,
        border-color 0.2s ease;
    }
    .card:hover {
      transform: translateY(-6px);
      border-color: color-mix(in srgb, var(--primary) 38%, var(--border));
      box-shadow:
        var(--highlight),
        var(--shadow-lg),
        0 18px 40px -18px color-mix(in srgb, var(--accent) 55%, transparent);
    }
    .card:focus-visible {
      outline: none;
      box-shadow: var(--focus-ring), var(--shadow-lg);
    }

    /* الصورة: نسبة ثابتة، وتقريب خفيف عند المرور */
    .media {
      position: relative;
      aspect-ratio: 4 / 3;
      overflow: hidden;
      background: var(--neutral-soft);
    }
    .media img {
      display: block;
      width: 100%;
      height: 100%;
      object-fit: cover;
      transition: transform 0.45s ease;
    }
    .card:hover .media img {
      transform: scale(1.05);
    }

    /* تدرّج داكن أسفل الصورة يمنحها عمقاً ويفصلها عن جسم البطاقة */
    .media::after {
      content: '';
      position: absolute;
      inset: 0;
      background: linear-gradient(to top, rgb(0 0 0 / 0.32), transparent 45%);
      pointer-events: none;
    }

    /* نوع العرض: شارة مصمتة مشبعة بتوهج خفيف فوق زاوية الصورة */
    .badge {
      position: absolute;
      inset-block-start: var(--space-3);
      inset-inline-start: var(--space-3);
      z-index: 1;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      height: 26px;
      padding-inline: var(--space-2) var(--space-3);
      border-radius: 999px;
      background: var(--accent-grad);
      color: var(--on-accent);
      box-shadow:
        inset 0 1px 0 rgb(255 255 255 / 0.25),
        0 4px 14px -2px color-mix(in srgb, var(--accent) 65%, transparent);
      font-size: var(--fs-2xs);
      font-weight: 800;
      line-height: 1;
      white-space: nowrap;
    }
    /* تأجير: شارة معكوسة (حبر داكن في الفاتح، عاجي في الداكن) */
    .badge.rent {
      background: var(--primary);
      color: var(--on-primary);
      box-shadow:
        inset 0 1px 0 rgb(255 255 255 / 0.18),
        0 4px 14px -2px rgb(0 0 0 / 0.35);
    }
    /* شراء وتأجير: برتقالي مع حلقة بلون الحبر تميّزه عن الشراء فقط */
    .badge.both {
      outline: 2px solid var(--primary);
      outline-offset: -2px;
    }

    /* شرائح المعلومات: خلفيات شفافة متدرجة من لون محتواها */
    .meta {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-1) var(--space-2);
    }
    .pill {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      height: 24px;
      padding-inline: var(--space-2);
      border-radius: 999px;
      font-size: var(--fs-2xs);
      font-weight: 600;
      white-space: nowrap;
    }
    .badge mat-icon,
    .pill mat-icon {
      flex-shrink: 0;
      width: 14px;
      height: 14px;
      font-size: 14px;
    }
    .owner {
      background: var(--neutral-soft);
      border: 1px solid var(--border);
      color: var(--muted);
    }
    .owner span {
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .rating {
      background: var(--warning-soft);
      border: 1px solid color-mix(in srgb, var(--warning) 30%, transparent);
      color: var(--warning);
      font-weight: 700;
    }
    .rating small {
      opacity: 0.75;
      font-weight: 500;
    }

    .body {
      display: flex;
      flex: 1;
      flex-direction: column;
      gap: var(--space-2);
      padding: var(--space-3) var(--space-4) var(--space-4);
    }
    /* العنوان: سطران كحد أقصى؛ السعر مثبّت أسفل البطاقة فتتساوى البطاقات في الصف */
    h3 {
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
      margin: 0;
      font-size: clamp(var(--fs-md), 0.6rem + 3.2cqi, var(--fs-lg));
      font-weight: 700;
      line-height: 1.4;
    }
    /* السعر أسفل البطاقة دائماً، يفصله خط رفيع */
    .foot {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: var(--space-2);
      margin-block-start: auto;
      padding-block-start: var(--space-3);
      border-block-start: 1px solid var(--border);
    }
    .prices {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }
    .price {
      color: var(--muted);
      font-size: var(--fs-xs);
      font-weight: 600;
      white-space: nowrap;
    }
    .price.main {
      color: var(--text);
      font-size: clamp(var(--fs-base), 0.7rem + 3.4cqi, var(--fs-xl));
      font-weight: 800;
      line-height: 1.25;
    }
    .price small {
      color: var(--muted);
      font-size: var(--fs-2xs);
      font-weight: 500;
    }
    /* زر الانتقال: يتلوّن بالبرتقالي عند المرور */
    .go {
      display: grid;
      place-items: center;
      flex-shrink: 0;
      width: 32px;
      height: 32px;
      border-radius: var(--radius-sm);
      background: var(--accent-grad);
      color: var(--on-accent);
      box-shadow:
        inset 0 1px 0 rgb(255 255 255 / 0.25),
        0 4px 12px -3px color-mix(in srgb, var(--accent) 60%, transparent);
      transition:
        transform 0.2s ease,
        box-shadow 0.2s ease;
    }
    .go mat-icon {
      width: 18px;
      height: 18px;
      font-size: 18px;
    }
    .card:hover .go {
      transform: scale(1.08);
    }

    /* بطاقة ضيقة (عمودان على الهاتف): حشو أقل، ويختفي زر الانتقال وعدد التقييمات */
    @container (max-width: 200px) {
      .body {
        padding: var(--space-2) var(--space-3) var(--space-3);
      }
      .go,
      .rating small {
        display: none;
      }
      .badge {
        inset-block-start: var(--space-2);
        inset-inline-start: var(--space-2);
        height: 22px;
        padding-inline: 6px var(--space-2);
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .card,
      .media img {
        transition: none;
      }
      .card:hover,
      .card:hover .media img {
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

  /** درجة الشارة من آخر جزء في المفتاح: offer.sale ← sale. */
  protected readonly tone = computed(() => this.badge()?.split('.').pop() ?? '');
  protected readonly toneIcon: Record<string, string> = {
    sale: 'sell',
    rent: 'event_repeat',
    both: 'swap_horiz',
  };
}
