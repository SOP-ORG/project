import { inject, Injectable } from '@angular/core';
import { catchError, forkJoin, map, Observable, of, switchMap, throwError } from 'rxjs';
import {
  AppNotification,
  Booking,
  EventPlan,
  EventRequirement,
  Order,
  Rental,
  RequestKind,
  RequestStatus,
  User,
} from '../models';
import { silentContext } from '../http/http-context';
import { addDays, nowIso, todayLocal } from '../utils/date.utils';
import { roundMoney, sumMoney } from '../utils/money.utils';
import { AnyRequest, FlowError } from '../utils/request.utils';
import {
  BaseApiService,
  BookingsApiService,
  EventsApiService,
  OrdersApiService,
  ProductsApiService,
  RentalsApiService,
  ServicesApiService,
  UsersApiService,
} from './api';
import { NotificationService } from './notification.service';

// =====================================================================
// تخطيط الفعاليات: الصلاحيات، حالة الاحتياجات، الميزانية، والتذكيرات. [الدليل: EventPlanningService + ملحق §11]
// =====================================================================

export type EventRole = 'Owner' | 'Editor' | 'Viewer';

/**
 * edit: الاحتياجات والمهام والجدول (المالك والمحرر).
 * manage: الميزانية والفريق والحذف وبيانات الفعالية (المالك).
 * link: ربط الطلبات المدفوعة بالاحتياجات (المالك). [ملحق §11.1]
 */
export type EventAction = 'view' | 'edit' | 'manage' | 'link';

export type EventInput = Omit<
  EventPlan,
  'id' | 'customerId' | 'requirements' | 'tasks' | 'team' | 'schedule' | 'createdAt'
>;

/** طلب مرتبط بالفعالية مع نوعه. */
export interface EventRequest {
  kind: RequestKind;
  r: AnyRequest;
}

export interface EventBudget {
  budget: number;
  /** الطلبات المؤكدة وما بعدها، دون التأمين وبعد طرح الاستردادات. */
  committed: number;
  /** Pending و AwaitingPayment، تُعرض منفصلة. */
  pending: number;
  /** التأمين المدفوع الذي يعود للعميل. */
  refundableDeposits: number;
  refunds: number;
  remaining: number;
  /** نسبة الملتزم به من الميزانية (0–100+). */
  usedPercent: number;
}

const COMMITTED: RequestStatus[] = [
  'Confirmed',
  'Delivered',
  'EarlyReturnRequested',
  'Returned',
  'Completed',
];
const PENDING: RequestStatus[] = ['Pending', 'AwaitingPayment'];
const FAILED: RequestStatus[] = ['Rejected', 'Expired', 'Cancelled'];

export function normEmail(email: string | undefined | null): string {
  return (email ?? '').trim().toLowerCase();
}

/** دور المستخدم في الفعالية، أو null إن لم يكن طرفاً فيها. */
export function eventRole(
  e: Pick<EventPlan, 'customerId' | 'team'>,
  user: Pick<User, 'id' | 'email'> | null,
): EventRole | null {
  if (!user) return null;
  if (e.customerId === user.id) return 'Owner';
  return e.team.find((m) => normEmail(m.email) === normEmail(user.email))?.role ?? null;
}

export function canDo(role: EventRole | null, action: EventAction): boolean {
  if (!role) return false;
  if (action === 'view') return true;
  if (action === 'edit') return role !== 'Viewer';
  return role === 'Owner';
}

/** Linked عند الربط، Done عند التأكيد وما بعده، و Needed إن فشل الطلب. [ملحق §11.2] */
export function requirementStatusFor(
  status: RequestStatus | undefined,
): EventRequirement['status'] {
  if (!status || FAILED.includes(status)) return 'Needed';
  return COMMITTED.includes(status) ? 'Done' : 'Linked';
}

/**
 * يحدّث حالة كل احتياج من طلبه المرتبط. الطلب الفاشل يفكّ الربط ليعود الاحتياج Needed.
 * يرجع null إن لم يتغير شيء (فلا نكتب على الخادم).
 */
export function syncRequirements(
  reqs: EventRequirement[],
  requests: EventRequest[],
): EventRequirement[] | null {
  let changed = false;
  const next = reqs.map((q) => {
    if (!q.linkedId) return q;
    const found = requests.find((x) => x.kind === q.linkedType && x.r.id === q.linkedId);
    // طلب محذوف من الخادم لا نعرف حالته: نتركه كما هو.
    if (!found) return q;
    const status = requirementStatusFor(found.r.status);
    if (status === q.status && status !== 'Needed') return q;
    changed = true;
    return status === 'Needed'
      ? { ...q, status, linkedType: undefined, linkedId: undefined }
      : { ...q, status };
  });
  return changed ? next : null;
}

/** ما يدفعه العميل فعلاً للطلب دون التأمين. */
export function spentOf({ kind, r }: EventRequest): number {
  if (kind === 'rental') {
    const x = r as Rental;
    return roundMoney(x.totalCost - x.deposit + (x.lateFee ?? 0));
  }
  return r.totalCost;
}

/** الميزانية: الملتزم به والمعلّق والتأمين القابل للاسترداد. [ملحق §11.3] */
export function eventBudget(budget: number, requests: EventRequest[]): EventBudget {
  const committedList = requests.filter((x) => COMMITTED.includes(x.r.status));
  const refunds = sumMoney(
    requests.map(({ kind, r }) =>
      // استرداد الإرجاع المبكر يخص قيمة التأجير، أما تسوية التأمين فتُعرض مع التأمين.
      kind === 'rental'
        ? ((r as Rental).refundAmount ?? 0)
        : ((r as Order | Booking).refundAmount ?? 0),
    ),
  );
  const committed = Math.max(0, roundMoney(sumMoney(committedList.map(spentOf)) - refunds));
  const pending = sumMoney(requests.filter((x) => PENDING.includes(x.r.status)).map(spentOf));
  const refundableDeposits = sumMoney(
    committedList
      .filter((x) => x.kind === 'rental')
      .map(({ r }) => {
        const x = r as Rental;
        // بعد الإرجاع: ما رُدّ فعلاً. قبله: التأمين كاملاً.
        return x.depositRefunded ?? x.deposit;
      }),
  );
  return {
    budget,
    committed,
    pending,
    refundableDeposits,
    refunds,
    remaining: roundMoney(budget - committed),
    usedPercent: budget > 0 ? Math.round((committed / budget) * 100) : 0,
  };
}

/** يقسم احتياجاً إلى اثنين بالكمية، لأن الاحتياج يرتبط بطلب واحد. [ملحق §11.2] */
export function splitRequirement(
  reqs: EventRequirement[],
  id: string,
  firstQty: number,
  newId: string,
): EventRequirement[] {
  const q = reqs.find((x) => x.id === id);
  if (!q || q.linkedId || !Number.isInteger(firstQty) || firstQty < 1 || firstQty >= q.quantity) {
    throw new FlowError('INVALID_SPLIT');
  }
  return reqs.flatMap((x) =>
    x.id === id
      ? [
          { ...x, quantity: firstQty },
          { ...x, id: newId, quantity: x.quantity - firstQty, status: 'Needed' as const },
        ]
      : [x],
  );
}

export interface EventReminderDue {
  userId: string;
  link: string;
  /** معرّف فريد لكل تذكير (3 أيام ثم يوم) حتى لا يمنع أحدهما الآخر. */
  id: string;
  name: string;
  days: number;
}

/** EventReminder للعميل وفريقه قبل الفعالية بثلاثة أيام ثم بيوم، دون تكرار. [ملحق §12.3] */
export function eventReminders(
  user: Pick<User, 'id' | 'email' | 'role'>,
  events: EventPlan[],
  existing: AppNotification[],
  today: string = todayLocal(),
): EventReminderDue[] {
  if (user.role !== 'Customer') return [];
  const out: EventReminderDue[] = [];
  for (const e of events) {
    if (!eventRole(e, user)) continue;
    for (const days of [3, 1]) {
      if (e.date !== addDays(today, days)) continue;
      const id = `${e.id}-${days}d`;
      const link = `/events/${e.id}`;
      const exists = existing.some(
        (n) => n.type === 'EventReminder' && n.link === link && n.params?.['id'] === id,
      );
      if (!exists) out.push({ userId: user.id, link, id, name: e.name, days });
    }
  }
  return out;
}

/** من يُبلَّغ بتغيير الجدول: المالك وأعضاء الفريق المسجلون، عدا من أجرى التغيير. */
export function teamRecipients(
  event: Pick<EventPlan, 'customerId' | 'team'>,
  users: Pick<User, 'id' | 'email'>[],
  actorId: string,
): string[] {
  const team = new Set(event.team.map((m) => m.email.trim().toLowerCase()));
  const ids = users
    .filter((u) => u.id === event.customerId || team.has(u.email.trim().toLowerCase()))
    .map((u) => u.id);
  return [...new Set(ids)].filter((id) => id !== actorId);
}

/** أرقام الشراء والتأجير والحجز موارد منفصلة وتتكرر، فالمفتاح بالنوع والرقم معاً. */
export function titleKey(kind: RequestKind | undefined, id: string): string {
  return `${kind}:${id}`;
}

export function newLocalId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
}

/** الفعاليات وفريقها وربط طلباتها. كل تعديل: اقرأ، تحقق من الدور، ثم اكتب السجل كاملاً. */
@Injectable({ providedIn: 'root' })
export class EventPlanningService {
  private readonly eventsApi = inject(EventsApiService);
  private readonly usersApi = inject(UsersApiService);
  private readonly notifications = inject(NotificationService);
  private readonly ordersApi = inject(OrdersApiService);
  private readonly rentalsApi = inject(RentalsApiService);
  private readonly bookingsApi = inject(BookingsApiService);
  private readonly productsApi = inject(ProductsApiService);
  private readonly servicesApi = inject(ServicesApiService);

  /** فعالياتي + المشتركة معي بالإيميل. MockAPI لا يبحث داخل المصفوفات، فنصفّي هنا. */
  visibleTo(user: User): Observable<{ event: EventPlan; role: EventRole }[]> {
    return this.eventsApi.getAll().pipe(
      map((list) =>
        list
          .map((event) => ({ event, role: eventRole(event, user) }))
          .filter((x): x is { event: EventPlan; role: EventRole } => x.role !== null)
          .sort((a, b) => a.event.date.localeCompare(b.event.date)),
      ),
    );
  }

  open(id: string, user: User): Observable<{ event: EventPlan; role: EventRole }> {
    // الصفحة تعرض "غير موجودة" بنفسها، فلا نريد رسالة الخطأ العامة.
    return this.eventsApi.getById(id, { context: silentContext() }).pipe(
      map((event) => {
        const role = eventRole(event, user);
        if (!role) throw new FlowError('NOT_ALLOWED');
        return { event, role };
      }),
    );
  }

  create(customerId: string, input: EventInput): Observable<EventPlan> {
    return this.eventsApi.create({
      ...input,
      customerId,
      requirements: [],
      tasks: [],
      team: [],
      schedule: [],
      createdAt: nowIso(),
    });
  }

  /**
   * تعديل آمن: يعيد قراءة الفعالية، يتحقق من دور المستخدم الآن (ربما أُزيل من الفريق)،
   * ثم يطبّق التعديل على النسخة الحالية حتى لا تضيع تعديلات عضو آخر.
   */
  mutate(
    id: string,
    user: User,
    action: EventAction,
    change: (current: EventPlan) => Partial<EventPlan>,
  ): Observable<EventPlan> {
    const changes: Partial<EventPlan> = {};
    return this.eventsApi.patch(id, changes, (current) => {
      if (!canDo(eventRole(current, user), action)) throw new FlowError('NOT_ALLOWED');
      Object.assign(changes, change(current));
    });
  }

  remove(e: EventPlan, user: User): Observable<EventPlan> {
    if (e.customerId !== user.id) return throwError(() => new FlowError('NOT_ALLOWED'));
    return this.eventsApi.delete(e.id);
  }

  /** المدعو حساب Customer بالإيميل نفسه. إيميل شركة أو مزوّد يُرفض برسالة واضحة. [ملحق §11.1] */
  invite(
    e: EventPlan,
    user: User,
    email: string,
    role: 'Editor' | 'Viewer',
  ): Observable<EventPlan> {
    const target = normEmail(email);
    if (!target || target === normEmail(user.email))
      return throwError(() => new FlowError('INVITE_SELF'));
    return this.usersApi.getAll({ email: target }).pipe(
      catchError(() => of([] as User[])),
      switchMap((users) => {
        const found = users.find((u) => normEmail(u.email) === target);
        if (!found) return throwError(() => new FlowError('INVITE_NO_ACCOUNT'));
        if (found.role !== 'Customer')
          return throwError(() => new FlowError('INVITE_NOT_CUSTOMER'));
        return this.mutate(e.id, user, 'manage', (current) => {
          if (current.team.some((m) => normEmail(m.email) === target))
            throw new FlowError('INVITE_EXISTS');
          return { team: [...current.team, { email: target, role }] };
        });
      }),
    );
  }

  /** طلبات المالك المرتبطة بالفعالية: eventId يساويها أو مربوطة باحتياج. */
  requestsOf(e: EventPlan): Observable<EventRequest[]> {
    const linked = new Set(e.requirements.map((q) => q.linkedId).filter(Boolean));
    const take = <T extends AnyRequest>(kind: RequestKind, list$: Observable<T[]>) =>
      list$.pipe(
        catchError(() => of([] as T[])),
        map((list) =>
          list
            .filter((r) => r.eventId === e.id || linked.has(r.id))
            .map((r): EventRequest => ({ kind, r })),
        ),
      );
    const q = { customerId: e.customerId };
    return forkJoin([
      take('order', this.ordersApi.getAll(q)),
      take('rental', this.rentalsApi.getAll(q)),
      take('booking', this.bookingsApi.getAll(q)),
    ]).pipe(map((lists) => lists.flat()));
  }

  /** طلبات المالك التي يمكن ربطها: غير فاشلة وغير مرتبطة بفعالية أخرى. */
  linkCandidates(e: EventPlan): Observable<EventRequest[]> {
    const q = { customerId: e.customerId };
    const take = <T extends AnyRequest>(kind: RequestKind, list$: Observable<T[]>) =>
      list$.pipe(
        catchError(() => of([] as T[])),
        map((list) =>
          list
            .filter((r) => !FAILED.includes(r.status) && (!r.eventId || r.eventId === e.id))
            .filter((r) => !e.requirements.some((x) => x.linkedId === r.id))
            .map((r): EventRequest => ({ kind, r })),
        ),
      );
    return forkJoin([
      take('order', this.ordersApi.getAll(q)),
      take('rental', this.rentalsApi.getAll(q)),
      take('booking', this.bookingsApi.getAll(q)),
    ]).pipe(
      map((lists) => lists.flat().sort((a, b) => b.r.createdAt.localeCompare(a.r.createdAt))),
    );
  }

  /** ربط احتياج بطلب (للمالك فقط): يكتب eventId في الطلب ثم حالة الاحتياج. [ملحق §11.1، §11.2] */
  link(
    e: EventPlan,
    user: User,
    requirementId: string,
    kind: RequestKind,
    requestId: string,
  ): Observable<EventPlan> {
    if (!canDo(eventRole(e, user), 'link')) return throwError(() => new FlowError('NOT_ALLOWED'));
    const api = this.api(kind);
    return api
      .patch(requestId, { eventId: e.id }, (r) => {
        if (r.customerId !== e.customerId || FAILED.includes(r.status))
          throw new FlowError('NOT_ALLOWED');
        if (r.eventId && r.eventId !== e.id) throw new FlowError('LINKED_ELSEWHERE');
      })
      .pipe(
        switchMap((r) =>
          this.mutate(e.id, user, 'link', (current) => {
            const q = current.requirements.find((x) => x.id === requirementId);
            if (!q || q.linkedId) throw new FlowError('INVALID_TRANSITION');
            if (current.requirements.some((x) => x.linkedId === requestId))
              throw new FlowError('LINKED_ELSEWHERE');
            return {
              requirements: current.requirements.map((x) =>
                x.id === requirementId
                  ? {
                      ...x,
                      linkedType: kind,
                      linkedId: requestId,
                      status: requirementStatusFor(r.status),
                    }
                  : x,
              ),
            };
          }),
        ),
      );
  }

  unlink(e: EventPlan, user: User, requirementId: string): Observable<EventPlan> {
    return this.mutate(e.id, user, 'link', (current) => ({
      requirements: current.requirements.map((x) =>
        x.id === requirementId
          ? { ...x, status: 'Needed' as const, linkedType: undefined, linkedId: undefined }
          : x,
      ),
    }));
  }

  /** يكتب حالات الاحتياجات المحدّثة إن تغيّرت (لمن يملك صلاحية التعديل). */
  syncStatuses(e: EventPlan, user: User, requests: EventRequest[]): Observable<EventPlan> {
    if (!canDo(eventRole(e, user), 'edit') || !syncRequirements(e.requirements, requests))
      return of(e);
    return this.mutate(e.id, user, 'edit', (current) => ({
      requirements: syncRequirements(current.requirements, requests) ?? current.requirements,
    })).pipe(catchError(() => of(e)));
  }

  /** اسم معروض لكل طلب (البنود، أو المنتج، أو الخدمة)، بجلب كل معرّف مرة واحدة. */
  titlesOf(list: EventRequest[]): Observable<Map<string, string>> {
    const productIds = [
      ...new Set(list.filter((x) => x.kind === 'rental').map((x) => (x.r as Rental).productId)),
    ];
    const serviceIds = [
      ...new Set(list.filter((x) => x.kind === 'booking').map((x) => (x.r as Booking).serviceId)),
    ];
    const names = (ids: string[], get: (id: string) => Observable<{ id: string; name: string }>) =>
      ids.length
        ? forkJoin(
            ids.map((id) =>
              get(id).pipe(
                map((x) => [id, x.name] as const),
                catchError(() => of([id, '—'] as const)),
              ),
            ),
          )
        : of([] as (readonly [string, string])[]);
    return forkJoin({
      products: names(productIds, (id) => this.productsApi.getById(id)),
      services: names(serviceIds, (id) => this.servicesApi.getById(id)),
    }).pipe(
      map(({ products, services }) => {
        const p = new Map(products);
        const s = new Map(services);
        return new Map(
          list.map(({ kind, r }) => [
            titleKey(kind, r.id),
            kind === 'order'
              ? (r as Order).items.map((i) => `${i.name} × ${i.quantity}`).join('، ')
              : kind === 'rental'
                ? `${p.get((r as Rental).productId) ?? '—'} × ${(r as Rental).quantity}`
                : (s.get((r as Booking).serviceId) ?? '—'),
          ]),
        );
      }),
    );
  }

  private api(kind: RequestKind): BaseApiService<AnyRequest> {
    const apis = { order: this.ordersApi, rental: this.rentalsApi, booking: this.bookingsApi };
    return apis[kind] as unknown as BaseApiService<AnyRequest>;
  }

  /** الميزتان 26 و28: تنبيه الفريق برسالة جديدة أو تغيير الجدول. فشل التنبيه لا يلغي الحفظ. */
  notifyTeam(
    event: EventPlan,
    actorId: string,
    type: 'ScheduleChanged' | 'TeamMessage',
  ): Observable<unknown> {
    const link = `/events/${event.id}/${type === 'TeamMessage' ? 'chat' : 'schedule'}`;
    return this.usersApi.getAll(undefined, { context: silentContext() }).pipe(
      map((users) => teamRecipients(event, users, actorId)),
      switchMap((ids) =>
        ids.length
          ? forkJoin(ids.map((id) => this.notifications.send(id, type, link, { name: event.name })))
          : of([]),
      ),
      catchError(() => of([])),
    );
  }

  /** نسخة حديثة من الفعالية (لتحديث المحادثة دورياً). null = فشل مؤقت. */
  refresh(id: string): Observable<EventPlan | null> {
    return this.eventsApi
      .getById(id, { context: silentContext() })
      .pipe(catchError(() => of(null)));
  }
}
