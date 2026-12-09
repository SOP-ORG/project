import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import { catchError, forkJoin, map, of, switchMap } from 'rxjs';
import { Review, User } from '../../../core/models';
import { UsersApiService } from '../../../core/services/api';
import {
  ratingSummary,
  ReviewService,
  ReviewTargetType,
} from '../../../core/services/review.service';
import { LocalDatePipe } from '../../pipes/local-date.pipe';
import { StarRatingComponent } from '../star-rating/star-rating.component';

const PAGE = 4;

/**
 * قسم التقييمات في صفحة التفاصيل: المتوسط والتوزيع والقائمة. الكتابة من «طلباتي» بعد الاكتمال.
 * أشرطة التوزيع أزرار تُرشِّح القائمة بعدد النجوم.
 */
@Component({
  selector: 'app-reviews-section',
  imports: [TranslatePipe, LocalDatePipe, StarRatingComponent, MatButtonModule, MatIconModule],
  styleUrl: '../feedback.scss',
  template: `
    <section [attr.aria-labelledby]="'reviews-' + targetId()">
      <header class="fb-head">
        <span class="fb-icon"><mat-icon class="fill">star</mat-icon></span>
        <h2 [id]="'reviews-' + targetId()">{{ 'reviews.title' | translate }}</h2>
        @if (summary().count) {
          <span class="count">{{ summary().count }}</span>
        }
      </header>

      @if (loaded()) {
        @if (summary().count) {
          <div class="summary">
            <div class="avg">
              <strong>{{ summary().avg.toFixed(1) }}</strong>
              <small>{{ 'reviews.outOf' | translate }}</small>
              <app-star-rating [value]="summary().avg" [readonly]="true" />
              <span>{{ 'reviews.count' | translate: { n: summary().count } }}</span>
            </div>
            <ul class="bars">
              @for (row of distribution(); track row.stars) {
                <li>
                  <button
                    type="button"
                    [class.on]="stars() === row.stars"
                    [attr.aria-pressed]="stars() === row.stars"
                    [attr.aria-label]="'reviews.filterBy' | translate: { n: row.stars }"
                    [disabled]="!row.count"
                    (click)="pick(row.stars)"
                  >
                    <span class="n">{{ row.stars }}<mat-icon class="fill">star</mat-icon></span>
                    <span class="bar"><span [style.width.%]="row.percent"></span></span>
                    <span class="c">{{ row.count }}</span>
                  </button>
                </li>
              }
            </ul>
          </div>

          @if (stars()) {
            <button mat-button type="button" class="reset" (click)="pick(null)">
              <mat-icon>close</mat-icon>{{ 'reviews.all' | translate }}
            </button>
          }

          <ul class="list">
            @for (r of visible(); track r.id) {
              <li class="review">
                <div class="top">
                  <span class="avatar">{{ initial(r.customerId) }}</span>
                  <div class="who">
                    <strong>{{ names()[r.customerId] || ('reviews.customer' | translate) }}</strong>
                    <span class="sub">
                      <mat-icon class="fill">verified</mat-icon
                      >{{ 'reviews.verified' | translate }} ·
                      {{ r.createdAt | localDate }}
                    </span>
                  </div>
                  <span class="score"><mat-icon class="fill">star</mat-icon>{{ r.rating }}</span>
                </div>
                @if (r.comment) {
                  <p>{{ r.comment }}</p>
                }
              </li>
            } @empty {
              <li class="fb-empty">{{ 'reviews.noneForFilter' | translate }}</li>
            }
          </ul>

          @if (visible().length < filtered().length) {
            <button mat-stroked-button type="button" class="more" (click)="limit.set(limit() + 4)">
              {{ 'common.loadMore' | translate }}
            </button>
          }
        } @else {
          <div class="fb-empty">
            <mat-icon>reviews</mat-icon>
            <span>{{ 'reviews.none' | translate }}</span>
          </div>
        }
        <p class="fb-note"><mat-icon>info</mat-icon>{{ 'reviews.howTo' | translate }}</p>
      }
    </section>
  `,
  styles: `
    /* الملخص: المتوسط في بطاقة مُبرزة، والتوزيع بجانبه (وتحته على الضيّق) */
    .summary {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      align-items: center;
      gap: var(--space-5);
      padding: var(--space-4);
      border-radius: var(--radius);
      background: var(--surface-subtle);
      border: 1px solid var(--border);
    }
    .avg {
      display: grid;
      justify-items: center;
      gap: 2px;
      min-width: 112px;
      color: var(--muted);
      font-size: var(--fs-xs);
      text-align: center;
    }
    .avg strong {
      color: var(--text);
      font-size: clamp(2.25rem, 1.6rem + 2vw, 3rem);
      font-weight: 800;
      line-height: 1;
    }
    .bars,
    .list {
      display: grid;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .bars {
      gap: 2px;
    }
    .bars button {
      display: grid;
      grid-template-columns: 34px minmax(0, 1fr) 24px;
      align-items: center;
      gap: var(--space-2);
      width: 100%;
      padding: 3px var(--space-2);
      border: 0;
      border-radius: var(--radius-sm);
      background: none;
      color: var(--text);
      font: inherit;
      font-size: var(--fs-xs);
      cursor: pointer;
    }
    .bars button:hover:not(:disabled),
    .bars button.on {
      background: var(--primary-soft);
    }
    .bars button:disabled {
      cursor: default;
      opacity: 0.55;
    }
    .n,
    .score,
    .sub {
      display: inline-flex;
      align-items: center;
      gap: 2px;
    }
    .n {
      font-weight: 700;
    }
    li mat-icon {
      width: 14px;
      height: 14px;
      font-size: 14px;
    }
    .n mat-icon,
    .score mat-icon {
      color: var(--accent);
    }
    .bar {
      height: 8px;
      overflow: hidden;
      border-radius: 999px;
      background: var(--neutral-soft);
    }
    .bar span {
      display: block;
      height: 100%;
      border-radius: inherit;
      background: var(--accent-grad);
      transition: width 0.4s ease;
    }
    .c {
      color: var(--muted);
      text-align: end;
    }
    .reset {
      margin-block-start: var(--space-3);
    }

    .list {
      gap: var(--space-3);
      margin-block-start: var(--space-4);
    }
    .review {
      padding: var(--space-4);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--surface-strong);
    }
    .top {
      display: flex;
      align-items: center;
      gap: var(--space-3);
    }
    .who {
      display: grid;
      flex: 1;
      min-width: 0;
    }
    .sub {
      flex-wrap: wrap;
      color: var(--muted);
      font-size: var(--fs-2xs);
    }
    .sub mat-icon {
      color: var(--success);
    }
    .score {
      padding: 3px var(--space-2);
      border-radius: 999px;
      background: var(--warning-soft);
      color: var(--warning);
      font-size: var(--fs-xs);
      font-weight: 800;
    }
    .review p {
      margin: var(--space-3) 0 0;
      font-size: var(--fs-sm);
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
    .more {
      width: 100%;
      margin-block-start: var(--space-3);
    }

    @container (max-width: 480px) {
      .summary {
        grid-template-columns: minmax(0, 1fr);
        gap: var(--space-3);
      }
    }
    /* داخل صفحة التفاصيل الجديدة (عمود في شبكة): لا يتجاوز عرض العمود */
    :host-context(.detail-page) {
      display: block;
      min-width: 0;
    }
  `,
})
export class ReviewsSectionComponent {
  private readonly service = inject(ReviewService);
  private readonly usersApi = inject(UsersApiService);

  readonly targetType = input.required<ReviewTargetType>();
  readonly targetId = input.required<string>();

  protected readonly reviews = signal<Review[]>([]);
  protected readonly names = signal<Record<string, string>>({});
  protected readonly loaded = signal(false);

  protected readonly summary = computed(() => ratingSummary(this.reviews()));
  protected readonly distribution = computed(() => {
    const list = this.reviews();
    return [5, 4, 3, 2, 1].map((stars) => {
      const count = list.filter((r) => r.rating === stars).length;
      return { stars, count, percent: list.length ? (count / list.length) * 100 : 0 };
    });
  });

  /** فلتر بعدد النجوم (null = الكل)، وعدد المعروض قبل «عرض المزيد». */
  protected readonly stars = signal<number | null>(null);
  protected readonly limit = signal(PAGE);
  protected readonly filtered = computed(() => {
    const s = this.stars();
    const list = s ? this.reviews().filter((r) => r.rating === s) : this.reviews();
    return [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  });
  protected readonly visible = computed(() => this.filtered().slice(0, this.limit()));

  constructor() {
    effect(() => {
      const type = this.targetType();
      const id = this.targetId();
      untracked(() => this.load(type, id));
    });
  }

  protected pick(stars: number | null): void {
    this.stars.set(this.stars() === stars ? null : stars);
    this.limit.set(PAGE);
  }

  protected initial(customerId: string): string {
    return (this.names()[customerId] || '؟').charAt(0).toUpperCase();
  }

  private load(type: ReviewTargetType, id: string): void {
    this.loaded.set(false);
    this.stars.set(null);
    this.limit.set(PAGE);
    this.service
      .forTarget(type, id)
      .pipe(
        switchMap((reviews) => {
          const ids = [...new Set(reviews.map((r) => r.customerId))];
          const users = ids.length
            ? forkJoin(ids.map((u) => this.usersApi.getById(u).pipe(catchError(() => of(null)))))
            : of([] as (User | null)[]);
          return users.pipe(map((list) => ({ reviews, list })));
        }),
        catchError(() => of({ reviews: [] as Review[], list: [] as (User | null)[] })),
      )
      .subscribe(({ reviews, list }) => {
        this.reviews.set(reviews);
        // الاسم الأول فقط: خصوصية العميل.
        this.names.set(
          Object.fromEntries(
            list.filter((u) => !!u).map((u) => [u!.id, u!.fullName.split(' ')[0]]),
          ),
        );
        this.loaded.set(true);
      });
  }
}
