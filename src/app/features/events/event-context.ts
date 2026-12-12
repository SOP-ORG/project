import { computed, inject, Injectable, signal } from '@angular/core';
import { Observable, switchMap, tap } from 'rxjs';
import { EventPlan, User, RequestKind } from '../../core/models';
import { AuthService } from '../../core/services/auth.service';
import {
  canDo,
  EventAction,
  eventBudget,
  EventPlanningService,
  EventRequest,
  EventRole,
  titleKey,
} from '../../core/services/event-planning.service';
import { ToastService } from '../../core/services/toast.service';
import { flowErrorKey } from '../../core/utils/request.utils';

/**
 * حالة الفعالية المفتوحة، مشتركة بين لوحة الفعالية وتبويباتها.
 * تُوفَّر في EventDetailsPage فتراها التبويبات المعروضة داخل router-outlet.
 */
@Injectable()
export class EventContext {
  private readonly planning = inject(EventPlanningService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);

  readonly event = signal<EventPlan | null>(null);
  readonly role = signal<EventRole | null>(null);
  readonly requests = signal<EventRequest[]>([]);
  /** اسم كل طلب مرتبط (يُستخدم في الاحتياجات والميزانية والتقرير). */
  readonly titles = signal<Map<string, string>>(new Map());
  readonly problem = signal<string | null>(null);
  readonly busy = signal(false);

  readonly budget = computed(() => {
    const e = this.event();
    return e ? eventBudget(e.budget, this.requests()) : null;
  });

  can(action: EventAction): boolean {
    return canDo(this.role(), action);
  }

  get user(): User | null {
    return this.auth.currentUser();
  }

  load(id: string): void {
    const user = this.user;
    if (!user) return;
    this.planning
      .open(id, user)
      .pipe(
        tap(({ event, role }) => {
          this.event.set(event);
          this.role.set(role);
        }),
        switchMap(({ event }) =>
          this.planning.requestsOf(event).pipe(
            tap((list) => this.setRequests(list)),
            // حالة الاحتياجات تتبع طلباتها عند كل فتح. [ملحق §11.2]
            switchMap((list) => this.planning.syncStatuses(event, user, list)),
          ),
        ),
      )
      .subscribe({
        next: (event) => this.event.set(event),
        error: (err: unknown) =>
          this.problem.set(
            flowErrorKey(err) === 'errors.generic' ? 'events.notFound' : flowErrorKey(err),
          ),
      });
  }

  reloadRequests(): void {
    const e = this.event();
    if (e) this.planning.requestsOf(e).subscribe((list) => this.setRequests(list));
  }

  titleOf(kind: RequestKind | undefined, id: string | undefined): string {
    return (id && this.titles().get(titleKey(kind, id))) || '';
  }

  private setRequests(list: EventRequest[]): void {
    this.requests.set(list);
    this.planning.titlesOf(list).subscribe((t) => this.titles.set(t));
  }

  /** تعديل بصلاحية: يحدّث الفعالية عند النجاح ويعرض سبب الرفض عند الفشل. */
  save(
    action: EventAction,
    change: (current: EventPlan) => Partial<EventPlan>,
    successKey?: string,
  ): Observable<EventPlan> {
    const e = this.event();
    const user = this.user;
    return new Observable<EventPlan>((sub) => {
      if (!e || !user) return sub.complete();
      this.busy.set(true);
      return this.planning.mutate(e.id, user, action, change).subscribe({
        next: (updated) => {
          this.event.set(updated);
          this.busy.set(false);
          if (successKey) this.toast.success(successKey);
          sub.next(updated);
          sub.complete();
        },
        error: (err: unknown) => {
          this.busy.set(false);
          this.toast.error(flowErrorKey(err));
          // الخطأ عُرض للمستخدم؛ المشترك يكتفي بعدم وصول next.
          sub.complete();
        },
      });
    });
  }

  /** نفس save لكن لعملية جاهزة من الخدمة (الدعوة، الربط...). */
  run(action$: Observable<EventPlan>, successKey?: string, after?: () => void): void {
    this.busy.set(true);
    action$.subscribe({
      next: (updated) => {
        this.event.set(updated);
        this.busy.set(false);
        if (successKey) this.toast.success(successKey);
        after?.();
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.toast.error(flowErrorKey(err));
      },
    });
  }
}
