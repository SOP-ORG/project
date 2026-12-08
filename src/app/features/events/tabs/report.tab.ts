import { Component, computed, DestroyRef, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslatePipe } from '@ngx-translate/core';
import { catchError, forkJoin, map, of } from 'rxjs';
import { RequestStatus, Review } from '../../../core/models';
import { silentContext } from '../../../core/http/http-context';
import { ReviewsApiService, UsersApiService } from '../../../core/services/api';
import { spentOf } from '../../../core/services/event-planning.service';
import { roundMoney, sumMoney } from '../../../core/utils/money.utils';
import { ownerIdOf } from '../../../core/utils/request.utils';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';
import { EventContext } from '../event-context';

const DONE: RequestStatus[] = [
  'Confirmed',
  'Delivered',
  'EarlyReturnRequested',
  'Returned',
  'Completed',
];
const FAILED: RequestStatus[] = ['Rejected', 'Expired', 'Cancelled'];

interface SupplierRow {
  ownerId: string;
  requests: number;
  succeeded: number;
  failed: number;
  spent: number;
  rating: number | null;
}

/** تقرير الفعالية: المخطط مقابل الفعلي وأداء الموردين ونسب الإنجاز. [الدليل: EventReportTab] */
@Component({
  selector: 'app-event-report-tab',
  imports: [TranslatePipe, MoneyPipe, EmptyStateComponent],
  template: `
    @if (ctx.event(); as e) {
      <div class="figures">
        <div>
          <span class="muted small">{{ 'events.planned' | translate }}</span>
          <strong>{{ e.budget | money }}</strong>
        </div>
        <div [class.over]="variance() < 0">
          <span class="muted small">{{ 'events.actual' | translate }}</span>
          <strong>{{ ctx.budget()?.committed ?? 0 | money }}</strong>
          <span class="muted small">
            {{
              (variance() < 0 ? 'events.overBy' : 'events.underBy')
                | translate: { amount: (abs(variance()) | money) }
            }}
          </span>
        </div>
        <div>
          <span class="muted small">{{ 'events.requirementsProgress' | translate }}</span>
          <strong>{{ percent(reqDone(), e.requirements.length) }}%</strong>
          <span class="muted small">{{ reqDone() }} / {{ e.requirements.length }}</span>
        </div>
        <div>
          <span class="muted small">{{ 'events.tasksProgress' | translate }}</span>
          <strong>{{ percent(tasksDone(), e.tasks.length) }}%</strong>
          <span class="muted small">{{ tasksDone() }} / {{ e.tasks.length }}</span>
        </div>
      </div>

      <section>
        <h3>{{ 'events.suppliers' | translate }}</h3>
        @if (suppliers().length) {
          <div class="scroll">
            <table class="table">
              <thead>
                <tr>
                  <th>{{ 'events.supplier' | translate }}</th>
                  <th class="num">{{ 'events.requestsCount' | translate }}</th>
                  <th class="num">{{ 'events.succeeded' | translate }}</th>
                  <th class="num">{{ 'events.failed' | translate }}</th>
                  <th class="num">{{ 'events.spent' | translate }}</th>
                  <th class="num">{{ 'events.myRating' | translate }}</th>
                </tr>
              </thead>
              <tbody>
                @for (s of suppliers(); track s.ownerId) {
                  <tr>
                    <td>{{ names().get(s.ownerId) || '#' + s.ownerId }}</td>
                    <td class="num">{{ s.requests }}</td>
                    <td class="num">{{ s.succeeded }}</td>
                    <td class="num">{{ s.failed }}</td>
                    <td class="num">{{ s.spent | money }}</td>
                    <td class="num">{{ s.rating === null ? '—' : s.rating + ' ★' }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        } @else {
          <app-empty-state icon="storefront" message="events.noLinkedRequests" />
        }
      </section>

      <section>
        <h3>{{ 'events.myReviews' | translate }}</h3>
        @for (r of reviews(); track r.id) {
          <article class="row">
            <span class="chip">{{ r.rating }} ★</span>
            <div class="info">
              <p>{{ r.comment || ('events.noComment' | translate) }}</p>
              <p class="muted small">{{ ctx.titleOf(r.sourceId) || '#' + r.sourceId }}</p>
            </div>
            <div class="actions"></div>
          </article>
        } @empty {
          <p class="muted small">{{ 'events.noReviews' | translate }}</p>
        }
      </section>
    }
  `,
  styleUrl: './tabs.scss',
})
export class ReportTab {
  protected readonly ctx = inject(EventContext);
  private readonly users = inject(UsersApiService);
  private readonly reviewsApi = inject(ReviewsApiService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly names = signal<Map<string, string>>(new Map());
  /** تقييماتي على الطلبات المرتبطة بهذه الفعالية. */
  protected readonly reviews = signal<Review[]>([]);

  protected readonly reqDone = computed(
    () => (this.ctx.event()?.requirements ?? []).filter((q) => q.status === 'Done').length,
  );
  protected readonly tasksDone = computed(
    () => (this.ctx.event()?.tasks ?? []).filter((t) => t.done).length,
  );
  protected readonly variance = computed(() => {
    const e = this.ctx.event();
    return e ? roundMoney(e.budget - (this.ctx.budget()?.committed ?? 0)) : 0;
  });

  protected readonly suppliers = computed<SupplierRow[]>(() => {
    const groups = new Map<string, SupplierRow & { ratings: number[] }>();
    for (const x of this.ctx.requests()) {
      const ownerId = ownerIdOf(x.kind, x.r);
      const g = groups.get(ownerId) ?? {
        ownerId,
        requests: 0,
        succeeded: 0,
        failed: 0,
        spent: 0,
        rating: null,
        ratings: [],
      };
      g.requests++;
      if (DONE.includes(x.r.status)) {
        g.succeeded++;
        g.spent = sumMoney([g.spent, spentOf(x)]);
      }
      if (FAILED.includes(x.r.status)) g.failed++;
      const review = this.reviews().find(
        (r) => r.sourceId === x.r.id && r.targetType === 'business' && r.targetId === ownerId,
      );
      if (review) g.ratings.push(review.rating);
      groups.set(ownerId, g);
    }
    return [...groups.values()]
      .map(({ ratings, ...g }) => ({
        ...g,
        rating: ratings.length
          ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10
          : null,
      }))
      .sort((a, b) => b.spent - a.spent);
  });

  constructor() {
    // نعيد الجلب كلما تغيّرت الطلبات المرتبطة.
    effect(() => {
      const requests = this.ctx.requests();
      const user = this.ctx.user;
      if (!user) return;
      const ownerIds = [...new Set(requests.map((x) => ownerIdOf(x.kind, x.r)))];
      const sourceIds = new Set(requests.map((x) => x.r.id));
      forkJoin({
        names: ownerIds.length
          ? forkJoin(
              ownerIds.map((id) =>
                this.users.getById(id, { context: silentContext() }).pipe(
                  map((u) => [id, u.business?.name || u.fullName] as const),
                  catchError(() => of([id, ''] as const)),
                ),
              ),
            )
          : of([] as (readonly [string, string])[]),
        reviews: sourceIds.size
          ? this.reviewsApi
              .getAll({ customerId: user.id }, { context: silentContext() })
              .pipe(catchError(() => of([] as Review[])))
          : of([] as Review[]),
      })
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe(({ names, reviews }) => {
          this.names.set(new Map(names.filter(([, n]) => n)));
          this.reviews.set(reviews.filter((r) => sourceIds.has(r.sourceId)));
        });
    });
  }

  protected percent(done: number, total: number): number {
    return total ? Math.round((done / total) * 100) : 0;
  }

  protected abs(n: number): number {
    return Math.abs(n);
  }
}
