import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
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

/** قسم التقييمات في صفحة التفاصيل: المتوسط والتوزيع والقائمة. الكتابة من «طلباتي» بعد الاكتمال. */
@Component({
  selector: 'app-reviews-section',
  imports: [TranslatePipe, LocalDatePipe, StarRatingComponent],
  template: `
    <section class="reviews" [attr.aria-labelledby]="'reviews-' + targetId()">
      <h2 [id]="'reviews-' + targetId()">{{ 'reviews.title' | translate }}</h2>
      @if (loaded()) {
        @if (summary().count) {
          <div class="summary">
            <div class="avg">
              <strong>{{ summary().avg.toFixed(1) }}</strong>
              <app-star-rating [value]="summary().avg" [readonly]="true" />
              <span class="muted">{{ 'reviews.count' | translate: { n: summary().count } }}</span>
            </div>
            <ul class="bars">
              @for (row of distribution(); track row.stars) {
                <li>
                  <span>{{ row.stars }}★</span>
                  <span class="bar"><span [style.width.%]="row.percent"></span></span>
                  <span class="muted">{{ row.count }}</span>
                </li>
              }
            </ul>
          </div>
          <ul class="list">
            @for (r of reviews(); track r.id) {
              <li>
                <div class="who">
                  <strong>{{ names()[r.customerId] || ('reviews.customer' | translate) }}</strong>
                  <app-star-rating [value]="r.rating" [readonly]="true" />
                  <span class="muted small">{{ r.createdAt | localDate }}</span>
                </div>
                @if (r.comment) {
                  <p>{{ r.comment }}</p>
                }
              </li>
            }
          </ul>
        } @else {
          <p class="muted">{{ 'reviews.none' | translate }}</p>
        }
        <p class="muted small">{{ 'reviews.howTo' | translate }}</p>
      }
    </section>
  `,
  styles: `
    .summary {
      display: flex;
      flex-wrap: wrap;
      gap: 24px;
      align-items: center;
      margin-block-end: 16px;
    }
    .avg {
      display: grid;
      justify-items: start;
      gap: 2px;
    }
    .avg strong {
      font-size: 36px;
      line-height: 1;
    }
    .bars {
      list-style: none;
      padding: 0;
      margin: 0;
      flex: 1;
      min-width: 200px;
      display: grid;
      gap: 4px;
    }
    .bars li {
      display: grid;
      grid-template-columns: 32px 1fr 28px;
      align-items: center;
      gap: 8px;
      font-size: 13px;
    }
    .bar {
      height: 8px;
      border-radius: 4px;
      background: var(--mat-sys-surface-container-high);
      overflow: hidden;
    }
    .bar span {
      display: block;
      height: 100%;
      background: #f5a623;
    }
    .list {
      list-style: none;
      padding: 0;
      margin: 0;
      display: grid;
      gap: 12px;
    }
    .list li {
      padding-block-end: 12px;
      border-block-end: 1px solid var(--mat-sys-outline-variant);
    }
    .who {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }
    .list p {
      margin: 6px 0 0;
      white-space: pre-wrap;
    }
    .small {
      font-size: 12px;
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

  constructor() {
    effect(() => {
      const type = this.targetType();
      const id = this.targetId();
      untracked(() => this.load(type, id));
    });
  }

  private load(type: ReviewTargetType, id: string): void {
    this.loaded.set(false);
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
