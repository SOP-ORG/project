import { Component, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { catchError, concatMap, from, map, of, Subscription } from 'rxjs';
import { Review } from '../../../core/models';
import { silentContext } from '../../../core/http/http-context';
import { AiFeaturesService } from '../../../core/services/ai-features.service';
import { ReviewsApiService } from '../../../core/services/api';

export interface DigestItem {
  productId: string;
  name: string;
}

interface DigestRow extends DigestItem {
  state: 'loading' | 'none' | 'thinking' | 'ready' | 'plain';
  count: number;
  avg: number;
  summary?: string;
  pros?: string[];
  cons?: string[];
}

/** متوسط وعدد التقييمات. */
export function ratingStats(reviews: Pick<Review, 'rating'>[]): { avg: number; count: number } {
  const count = reviews.length;
  const avg = count ? reviews.reduce((s, r) => s + r.rating, 0) / count : 0;
  return { avg: Math.round(avg * 10) / 10, count };
}

/**
 * «ما رأي الناس؟» قبل الدفع: لكل منتج في السلة متوسط التقييم وعدده، وملخص بالذكاء
 * الاصطناعي لتعليقات العملاء الحقيقية (إيجابيات وسلبيات). يعمل بنداً بنداً ليبقى سريعاً.
 */
@Component({
  selector: 'app-review-digest',
  imports: [MatIconModule, MatProgressSpinnerModule, RouterLink, TranslatePipe],
  template: `
    <section class="digest" [attr.aria-label]="'reviewDigest.title' | translate">
      <h2>
        <mat-icon aria-hidden="true">reviews</mat-icon>
        {{ 'reviewDigest.title' | translate }}
      </h2>
      <p class="muted">{{ 'reviewDigest.intro' | translate }}</p>
      <ul>
        @for (r of rows(); track r.productId) {
          <li>
            <div class="head">
              <a [routerLink]="['/products', r.productId]">{{ r.name }}</a>
              @if (r.count) {
                <span class="stars" [attr.aria-label]="'reviewDigest.rating' | translate: { avg: r.avg, n: r.count }">
                  <mat-icon aria-hidden="true">star</mat-icon>
                  {{ r.avg }} <span class="muted">({{ r.count }})</span>
                </span>
              }
            </div>
            @switch (r.state) {
              @case ('loading') {
                <p class="muted row"><mat-spinner diameter="14" /> {{ 'reviewDigest.loading' | translate }}</p>
              }
              @case ('none') {
                <p class="muted">{{ 'reviewDigest.none' | translate }}</p>
              }
              @case ('thinking') {
                <p class="muted row"><mat-spinner diameter="14" /> {{ 'reviewDigest.thinking' | translate }}</p>
              }
              @case ('plain') {
                <p>{{ 'reviewDigest.plain' | translate: { avg: r.avg, n: r.count } }}</p>
              }
              @case ('ready') {
                @if (r.summary) {
                  <p>{{ r.summary }}</p>
                }
                @if (r.pros?.length || r.cons?.length) {
                  <div class="pc">
                    @for (p of r.pros; track $index) {
                      <span class="good"><mat-icon aria-hidden="true">thumb_up</mat-icon>{{ p }}</span>
                    }
                    @for (c of r.cons; track $index) {
                      <span class="bad"><mat-icon aria-hidden="true">thumb_down</mat-icon>{{ c }}</span>
                    }
                  </div>
                }
              }
            }
          </li>
        }
      </ul>
    </section>
  `,
  styles: `
    :host {
      display: block;
      margin-block-end: var(--space-4);
    }
    /* داخل لوحة الملخص: بلا إطار ثانٍ */
    :host-context(.panel) .digest {
      padding: 0 0 var(--space-4);
      border: 0;
      border-block-end: 1px solid var(--border);
      border-radius: 0;
      background: none;
    }
    .digest {
      display: grid;
      gap: var(--space-2);
      padding: var(--space-4);
      border: 1px solid var(--border);
      border-radius: var(--radius, 12px);
      background: var(--surface);
    }
    h2 {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      margin: 0;
      font-size: 1.1rem;
    }
    h2 mat-icon {
      color: var(--primary);
    }
    .muted {
      color: var(--muted);
      margin: 0;
    }
    ul {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: var(--space-3);
    }
    li {
      display: grid;
      gap: 6px;
      padding-block-start: var(--space-3);
      border-block-start: 1px solid var(--border);
    }
    li p {
      margin: 0;
      line-height: 1.6;
    }
    .head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: var(--space-2);
    }
    .head a {
      color: var(--text);
      font-weight: 600;
      text-decoration: none;
    }
    .stars {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      white-space: nowrap;
    }
    .stars mat-icon {
      color: #f5a524;
      font-size: 18px;
      width: 18px;
      height: 18px;
    }
    .row {
      display: flex;
      align-items: center;
      gap: var(--space-2);
    }
    .pc {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .pc span {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 10px;
      border-radius: 999px;
      font-size: var(--fs-xs, 0.8rem);
    }
    .pc mat-icon {
      font-size: 14px;
      width: 14px;
      height: 14px;
    }
    .good {
      background: var(--success-soft, #e7f6ec);
      color: var(--success, #1b7f3b);
    }
    .bad {
      background: var(--danger-soft);
      color: var(--danger);
    }
  `,
})
export class ReviewDigestComponent {
  readonly items = input.required<DigestItem[]>();
  private readonly api = inject(ReviewsApiService);
  private readonly ai = inject(AiFeaturesService);
  protected readonly rows = signal<DigestRow[]>([]);
  private sub?: Subscription;
  private lastKey = '';

  constructor() {
    effect(() => {
      const items = this.items();
      untracked(() => this.load(items));
    });
    inject(DestroyRef).onDestroy(() => this.sub?.unsubscribe());
  }

  private load(items: DigestItem[]): void {
    const unique = [...new Map(items.map((i) => [i.productId, i])).values()];
    const key = unique.map((i) => i.productId).join(',');
    if (key === this.lastKey) return;
    this.lastKey = key;
    this.sub?.unsubscribe();
    this.rows.set(unique.map((i) => ({ ...i, state: 'loading', count: 0, avg: 0 })));
    // بنداً بنداً: نموذج محلي واحد، فالتوازي يبطئ الكل.
    this.sub = from(unique)
      .pipe(
        concatMap((item) =>
          this.api
            .getAll(
              { targetType: 'product', targetId: item.productId },
              { context: silentContext() },
            )
            .pipe(
              catchError(() => of([] as Review[])),
              concatMap((reviews) => {
                const { avg, count } = ratingStats(reviews);
                const withText = reviews.filter((r) => r.comment?.trim());
                if (!count) return of({ id: item.productId, patch: { state: 'none' as const } });
                if (withText.length < 2) {
                  return of({ id: item.productId, patch: { state: 'plain' as const, avg, count } });
                }
                this.patch(item.productId, { state: 'thinking', avg, count });
                return this.ai.reviewDigest(item.name, withText).pipe(
                  map((d) => ({ id: item.productId, patch: { state: 'ready' as const, avg, count, ...d } })),
                  catchError(() =>
                    of({ id: item.productId, patch: { state: 'plain' as const, avg, count } }),
                  ),
                );
              }),
            ),
        ),
      )
      .subscribe(({ id, patch }) => this.patch(id, patch));
  }

  private patch(id: string, patch: Partial<DigestRow>): void {
    this.rows.update((rows) => rows.map((r) => (r.productId === id ? { ...r, ...patch } : r)));
  }
}
