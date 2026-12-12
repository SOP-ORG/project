import { Component, computed, DestroyRef, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { TranslatePipe } from '@ngx-translate/core';
import { catchError, forkJoin, map, of } from 'rxjs';
import { Rental, RequestStatus, Review, RequestKind } from '../../../core/models';
import { silentContext } from '../../../core/http/http-context';
import { ReviewsApiService, UsersApiService } from '../../../core/services/api';
import { spentOf, titleKey } from '../../../core/services/event-planning.service';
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
  imports: [MatButtonModule, TranslatePipe, MoneyPipe, EmptyStateComponent],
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
        @if (ctx.requests().length) {
          <div>
            <span class="muted small">{{ 'events.efficiency' | translate }}</span>
            <strong>{{ percent(succeeded(), ctx.requests().length) }}%</strong>
            <span class="muted small">{{ succeeded() }} / {{ ctx.requests().length }}</span>
          </div>
        }
      </div>

      <section>
        <h3>{{ 'events.issues' | translate }}</h3>
        @for (i of issues(); track i.request + i.id + i.kind) {
          <article class="row">
            <span class="chip">{{ 'events.issue.' + i.kind | translate }}</span>
            <div class="info">
              <p>{{ ctx.titleOf(i.request, i.id) || '#' + i.id }}</p>
              @if (i.note) {
                <p class="muted small">{{ i.note }}</p>
              }
            </div>
            <div class="actions"></div>
          </article>
        } @empty {
          <p class="muted small">{{ 'events.noIssues' | translate }}</p>
        }
      </section>

      <section>
        <h3>{{ 'events.lessons' | translate }}</h3>
        <textarea
          #lessons
          class="lessons"
          rows="4"
          maxlength="2000"
          [value]="e.lessons ?? ''"
          [placeholder]="'events.lessonsHint' | translate"
          [attr.aria-label]="'events.lessons' | translate"
        ></textarea>
        <button type="button" mat-stroked-button (click)="saveLessons(lessons.value)">
          {{ 'common.save' | translate }}
        </button>
      </section>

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
              <p class="muted small">
                {{ ctx.titleOf(r.sourceType, r.sourceId) || '#' + r.sourceId }}
              </p>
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
  styles: `
    .lessons {
      display: block;
      width: 100%;
      box-sizing: border-box;
      margin-block-end: 0.5rem;
      padding: 0.75rem;
      font: inherit;
      color: inherit;
      background: transparent;
      border: 1px solid currentColor;
      border-radius: 8px;
    }
  `,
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

  protected readonly succeeded = computed(
    () => this.ctx.requests().filter((x) => DONE.includes(x.r.status)).length,
  );

  /** مشاكل التنفيذ من بيانات الطلبات نفسها: فشل، تأخر إرجاع، أو تلف. */
  protected readonly issues = computed(() =>
    this.ctx.requests().flatMap(({ kind: request, r }) => {
      const x = r as Partial<Rental> & { id: string; status: RequestStatus; rejectReason?: string };
      const out: {
        id: string;
        request: RequestKind;
        kind: 'failed' | 'late' | 'damage';
        note: string;
      }[] = [];
      if (FAILED.includes(x.status))
        out.push({ id: x.id, request, kind: 'failed', note: x.rejectReason ?? '' });
      if (x.lateFee && x.actualReturnDate && x.endDate && x.actualReturnDate > x.endDate)
        out.push({ id: x.id, request, kind: 'late', note: '' });
      if (x.damageDeduction)
        out.push({ id: x.id, request, kind: 'damage', note: x.damageReason ?? '' });
      return out;
    }),
  );

  protected saveLessons(text: string): void {
    this.ctx.save('edit', () => ({ lessons: text.trim() }), 'me.saved').subscribe();
  }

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
        (r) =>
          r.sourceType === x.kind &&
          r.sourceId === x.r.id &&
          r.targetType === 'business' &&
          r.targetId === ownerId,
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
      const sources = new Set(requests.map((x) => titleKey(x.kind, x.r.id)));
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
        reviews: sources.size
          ? this.reviewsApi
              .getAll({ customerId: user.id }, { context: silentContext() })
              .pipe(catchError(() => of([] as Review[])))
          : of([] as Review[]),
      })
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe(({ names, reviews }) => {
          this.names.set(new Map(names.filter(([, n]) => n)));
          this.reviews.set(reviews.filter((r) => sources.has(titleKey(r.sourceType, r.sourceId))));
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
