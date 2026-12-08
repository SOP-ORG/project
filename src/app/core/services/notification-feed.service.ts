import { computed, DestroyRef, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { catchError, forkJoin, map, Observable, of, Subscription, switchMap, timer } from 'rxjs';
import { AppNotification, NotificationType, Rental, User } from '../models';
import { silentContext } from '../http/http-context';
import { addDays, todayLocal } from '../utils/date.utils';
import { customerLink, ownerLink } from '../utils/request.utils';
import { EventsApiService, NotificationsApiService, RentalsApiService } from './api';
import { eventReminders } from './event-planning.service';
import { AuthService } from './auth.service';
import { NotificationService } from './notification.service';

/** الجرس يجلب الإشعارات كل 20 ثانية. [الدليل: الإشعارات (Polling)] */
export const NOTIFICATION_POLL_MS = 20_000;

/** هل يوجد إشعار بالنوع نفسه والرابط نفسه ولنفس الطلب؟ [ملحق §12.3] */
export function hasNotification(
  list: AppNotification[],
  type: NotificationType,
  link: string,
  id: string,
): boolean {
  return list.some((n) => n.type === type && n.link === link && n.params?.['id'] === id);
}

export interface DueReminder {
  userId: string;
  type: NotificationType;
  link: string;
  id: string;
}

/**
 * التذكيرات المستحقة اليوم ولم تُنشأ بعد: ReturnDue للعميل قبل نهاية التأجير بيوم،
 * و DeliveryDue للشركة قبل بدايته بيوم. [ملحق §12.3]
 */
export function dueReminders(
  user: Pick<User, 'id' | 'role'>,
  rentals: Rental[],
  existing: AppNotification[],
  today: string = todayLocal(),
): DueReminder[] {
  const tomorrow = addDays(today, 1);
  const out: DueReminder[] = [];
  for (const r of rentals) {
    if (user.role === 'Customer' && r.customerId === user.id && r.endDate === tomorrow) {
      if (r.status === 'Delivered' || r.status === 'EarlyReturnRequested') {
        out.push({ userId: user.id, type: 'ReturnDue', link: customerLink('rental'), id: r.id });
      }
    }
    if (user.role === 'Company' && r.companyId === user.id && r.startDate === tomorrow) {
      if (r.status === 'Confirmed') {
        out.push({ userId: user.id, type: 'DeliveryDue', link: ownerLink('rental'), id: r.id });
      }
    }
  }
  return out.filter((d) => !hasNotification(existing, d.type, d.link, d.id));
}

/**
 * إشعارات المستخدم الحالي: Polling كل 20 ثانية ما دام مسجّلاً، وعدّاد غير المقروء computed.
 * عند الدخول تُنشأ التذكيرات المستحقة مرة واحدة. [الدليل + ملحق §12.3]
 */
@Injectable({ providedIn: 'root' })
export class NotificationFeedService {
  private readonly auth = inject(AuthService);
  private readonly api = inject(NotificationsApiService);
  private readonly rentalsApi = inject(RentalsApiService);
  private readonly eventsApi = inject(EventsApiService);
  private readonly sender = inject(NotificationService);

  private readonly _items = signal<AppNotification[]>([]);
  /** الأحدث أولاً. */
  readonly items = computed(() =>
    [...this._items()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  );
  readonly unread = computed(() => this._items().filter((n) => !n.read).length);

  private poll?: Subscription;
  private remindedFor: string | null = null;

  constructor() {
    effect(() => {
      const user = this.auth.currentUser();
      untracked(() => this.start(user));
    });
    inject(DestroyRef).onDestroy(() => this.poll?.unsubscribe());
  }

  /** فتح الإشعار: مقروء، ثم يتبع الصفحة link (المتصل يتولى التنقل). */
  markRead(n: AppNotification): Observable<void> {
    if (n.read) return of(undefined);
    this._items.update((list) => list.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
    return this.api.patch(n.id, { read: true }, undefined, { context: silentContext() }).pipe(
      map(() => undefined),
      catchError(() => of(undefined)),
    );
  }

  markAllRead(): void {
    const unread = this._items().filter((n) => !n.read);
    if (!unread.length) return;
    this._items.update((list) => list.map((x) => ({ ...x, read: true })));
    forkJoin(
      unread.map((n) =>
        this.api
          .patch(n.id, { read: true }, undefined, { context: silentContext() })
          .pipe(catchError(() => of(null))),
      ),
    ).subscribe();
  }

  /** إعادة الجلب الآن (بعد إجراء أنشأ إشعاراً مثلاً). */
  refresh(): void {
    const user = this.auth.currentUser();
    if (user) this.fetch(user.id).subscribe((list) => this._items.set(list));
  }

  private start(user: User | null): void {
    this.poll?.unsubscribe();
    if (!user) {
      this._items.set([]);
      this.remindedFor = null;
      return;
    }
    this.poll = timer(0, NOTIFICATION_POLL_MS)
      .pipe(switchMap(() => this.fetch(user.id)))
      .subscribe((list) => {
        this._items.set(list);
        if (this.remindedFor !== user.id) {
          this.remindedFor = user.id;
          this.createReminders(user, list);
        }
      });
  }

  /** الأخطاء صامتة: لا Toast كل 20 ثانية إن انقطعت الشبكة. */
  private fetch(userId: string): Observable<AppNotification[]> {
    return this.api
      .getAll({ userId }, { context: silentContext() })
      .pipe(catchError(() => of(this._items())));
  }

  private createReminders(user: User, existing: AppNotification[]): void {
    if (user.role !== 'Customer' && user.role !== 'Company') return;
    const field = user.role === 'Customer' ? 'customerId' : 'companyId';
    this.rentalsApi
      .getAll({ [field]: user.id }, { context: silentContext() })
      .pipe(
        map((rentals) => dueReminders(user, rentals, existing)),
        switchMap((due) =>
          due.length
            ? forkJoin(
                due.map((d) =>
                  this.sender
                    .send(d.userId, d.type, d.link, { id: d.id })
                    .pipe(catchError(() => of(null))),
                ),
              )
            : of([]),
        ),
        catchError(() => of([])),
      )
      .subscribe((created) => created.length && this.refresh());

    // تذكير الفعالية للعميل وفريقه قبلها بثلاثة أيام ثم بيوم. [ملحق §12.3]
    if (user.role !== 'Customer') return;
    this.eventsApi
      .getAll(undefined, { context: silentContext() })
      .pipe(
        map((events) => eventReminders(user, events, existing)),
        switchMap((due) =>
          due.length
            ? forkJoin(
                due.map((d) =>
                  this.sender
                    .send(d.userId, 'EventReminder', d.link, {
                      id: d.id,
                      name: d.name,
                      days: String(d.days),
                    })
                    .pipe(catchError(() => of(null))),
                ),
              )
            : of([]),
        ),
        catchError(() => of([])),
      )
      .subscribe((created) => created.length && this.refresh());
  }
}
