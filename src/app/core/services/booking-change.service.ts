import { inject, Injectable } from '@angular/core';
import {
  catchError,
  forkJoin,
  from,
  map,
  mergeMap,
  Observable,
  of,
  switchMap,
  throwError,
  toArray,
} from 'rxjs';
import { Booking, BookingChange, BookingChangeType, Message, ServiceItem } from '../models';
import { bookingStartMoment, nowIso, timeToMinutes, todayLocal } from '../utils/date.utils';
import { roundMoney } from '../utils/money.utils';
import { isPaymentOverdue } from '../utils/status.utils';
import { customerLink, FlowError, ownerLink } from '../utils/request.utils';
import { BookingsApiService, ServicesApiService } from './api';
import { isSlotAvailable } from './availability.service';
import { ChangeSuggestion, ChatService } from './chat.service';
import { NotificationService } from './notification.service';
import { calculateBookingCost } from './pricing.service';

/** مهلة دفع فرق التعديل: 24 ساعة أو حتى لحظة البداية، أيهما أقرب. [ملحق §8] */
export const CHANGE_PAYMENT_HOURS = 24;

const pad = (n: number) => String(n).padStart(2, '0');
function minutesToTime(min: number): string {
  return `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
}

/**
 * التحقق من قيم التعديل: الساعات بين 0.5 و12 بخطوات نصف ساعة، والضيوف عدد صحيح موجب،
 * والتاريخ صحيح وفي المستقبل. أي قيمة خارج ذلك = None. [ملحق §8]
 */
export function normalizeSuggestion(
  s: ChangeSuggestion,
  today: string = todayLocal(),
): ChangeSuggestion {
  const none: ChangeSuggestion = { intent: 'None', params: {} };
  const { hours, guests, date } = s.params ?? {};
  switch (s.intent) {
    case 'ExtendDuration':
      return typeof hours === 'number' && hours >= 0.5 && hours <= 12 && Number.isInteger(hours * 2)
        ? { intent: s.intent, params: { hours } }
        : none;
    case 'ChangeGuests':
      return typeof guests === 'number' && Number.isInteger(guests) && guests > 0
        ? { intent: s.intent, params: { guests } }
        : none;
    case 'ChangeDate': {
      const valid =
        typeof date === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(date) &&
        !Number.isNaN(new Date(date).getTime()) &&
        date > today;
      return valid ? { intent: s.intent, params: { date } } : none;
    }
    case 'Cancel':
      return { intent: 'Cancel', params: {} };
    default:
      return none;
  }
}

/** الحجز بعد التعديل، أو null إن لم يكن التعديل قابلاً للتطبيق (مثل تجاوز منتصف الليل). */
export function applySuggestion(b: Booking, s: ChangeSuggestion): Booking | null {
  switch (s.intent) {
    case 'ExtendDuration': {
      const end = timeToMinutes(b.endTime) + Math.round(s.params.hours! * 60);
      // الحجز داخل يوم واحد [ملحق §8]
      return end > 23 * 60 + 59 ? null : { ...b, endTime: minutesToTime(end) };
    }
    case 'ChangeGuests':
      return { ...b, guests: s.params.guests! };
    case 'ChangeDate':
      return { ...b, date: s.params.date! };
    default:
      return null;
  }
}

/** تكلفة الحجز بسعر الوحدة المحفوظ وقت الحجز (إن وُجد). [ملحق §4.1، §4.2] */
export function bookingCostOf(s: ServiceItem, b: Booking): number {
  const cost = calculateBookingCost(s, {
    startTime: b.startTime,
    endTime: b.endTime,
    guests: b.guests,
    tierName: b.tierName,
    menuName: b.menuName,
  });
  return roundMoney((b.unitPrice ?? cost.unitPrice) * cost.units);
}

function changeRecord(
  type: BookingChangeType,
  before: Booking,
  after: Booking,
): Pick<BookingChange, 'type' | 'oldValue' | 'newValue'> {
  const field = type === 'ExtendDuration' ? 'endTime' : type === 'ChangeGuests' ? 'guests' : 'date';
  return { type, oldValue: String(before[field]), newValue: String(after[field]) };
}

/** تعديل غير مدفوع وغير متراجع عنه. */
export function pendingChange(b: Booking): BookingChange | undefined {
  return b.changes?.find((c) => !c.paid && !c.reverted);
}

/** تعديل انتهت مهلة دفعه. [ملحق §8] */
export function overdueChange(b: Booking, now: Date = new Date()): BookingChange | undefined {
  const c = pendingChange(b);
  return c?.dueBy && new Date(c.dueBy) <= now ? c : undefined;
}

/** يرجع الحقل إلى oldValue. */
export function revertChange(b: Booking, c: BookingChange): Booking {
  if (c.type === 'ExtendDuration') return { ...b, endTime: c.oldValue };
  if (c.type === 'ChangeGuests') return { ...b, guests: Number(c.oldValue) };
  return { ...b, date: c.oldValue };
}

/**
 * تعديلات الحجز من الدردشة. لا يُنفَّذ أي تعديل بدون ضغط المالك. [الدليل: تحليل الدردشة + ملحق §8]
 * - AwaitingPayment: يُعدَّل مباشرة ويُعاد حساب totalCost، دون سجل.
 * - Confirmed (قبل البداية): تعديل واحد غير مدفوع في كل مرة، يُحجز الوقت الجديد فوراً، والفرق يُدفع خلال dueBy.
 */
@Injectable({ providedIn: 'root' })
export class BookingChangeService {
  private readonly bookingsApi = inject(BookingsApiService);
  private readonly servicesApi = inject(ServicesApiService);
  private readonly notifications = inject(NotificationService);
  private readonly chat = inject(ChatService);

  /** معاينة للمالك: الحجز الجديد والفرق، أو null إن لم يكن قابلاً للتطبيق. */
  preview(
    service: ServiceItem,
    b: Booking,
    s: ChangeSuggestion,
  ): { after: Booking; extra: number } | null {
    const after = applySuggestion(b, normalizeSuggestion(s));
    if (!after) return null;
    return { after, extra: roundMoney(bookingCostOf(service, after) - bookingCostOf(service, b)) };
  }

  apply(message: Message, now: Date = new Date()): Observable<Booking> {
    const suggestion = normalizeSuggestion({
      intent: message.aiSuggestion?.intent ?? 'None',
      params: (message.aiSuggestion?.params ?? {}) as ChangeSuggestion['params'],
    });
    if (message.threadType !== 'booking' || message.aiSuggestion?.applied) {
      return throwError(() => new FlowError('INVALID_TRANSITION'));
    }
    if (suggestion.intent === 'None' || suggestion.intent === 'Cancel') {
      return throwError(() => new FlowError('INVALID_TRANSITION'));
    }
    const id = message.threadId;
    return this.bookingsApi.getById(id).pipe(
      switchMap((b) =>
        forkJoin({
          b: of(b),
          service: this.servicesApi.getById(b.serviceId),
          bookings: this.bookingsApi.getAll({ serviceId: b.serviceId }),
        }),
      ),
      switchMap(({ b, service, bookings }) => {
        this.assertEditable(b, now);
        const after = applySuggestion(b, suggestion);
        if (!after) throw new FlowError('NOT_AVAILABLE');
        if (
          service.pricingModel === 'perPerson' &&
          service.minOrder &&
          after.guests < service.minOrder
        ) {
          throw new FlowError('NOT_AVAILABLE');
        }
        const ok = isSlotAvailable(service, bookings, after.date, after.startTime, after.endTime, {
          now,
          excludeBookingId: b.id,
        });
        if (!ok) throw new FlowError('NOT_AVAILABLE');
        const newCost = bookingCostOf(service, after);
        const extra = roundMoney(newCost - bookingCostOf(service, b));
        return this.save(b, after, suggestion.intent as BookingChangeType, extra, newCost, now);
      }),
      switchMap((saved) =>
        this.chat.markApplied(message).pipe(
          catchError(() => of(null)),
          map(() => saved),
        ),
      ),
    );
  }

  /** دفع فرق تعديل موجب، قبل dueBy. totalCost يزيد عند الدفع فقط. [ملحق §8] */
  payDifference(bookingId: string, now: () => Date = () => new Date()): Observable<Booking> {
    const changes: Partial<Booking> = {};
    return this.bookingsApi
      .patch(bookingId, changes, (b) => {
        const c = pendingChange(b);
        if (!c || c.extraCost <= 0) throw new FlowError('INVALID_TRANSITION');
        if (c.dueBy && new Date(c.dueBy) <= now()) throw new FlowError('PAYMENT_EXPIRED');
        changes.changes = b.changes.map((x) => (x === c ? { ...x, paid: true } : x));
        changes.totalCost = roundMoney(b.totalCost + c.extraCost);
      })
      .pipe(
        switchMap((b) =>
          this.notifications
            .send(b.providerId, 'PaymentReceived', ownerLink('booking'), { id: b.id })
            .pipe(map(() => b)),
        ),
      );
  }

  /**
   * الإلغاء الكسول لتعديل لم يُدفع فرقه: يعود الحجز إلى oldValue، ويُعلَّم reverted، ويُشعَر الطرفان. [ملحق §8]
   * يرجع القائمة نفسها بعد استبدال ما تغيّر.
   */
  revertOverdue(list: Booking[], now: Date = new Date()): Observable<Booking[]> {
    const due = list.filter((b) => b.status === 'Confirmed' && overdueChange(b, now));
    if (!due.length) return of(list);
    return from(due).pipe(
      mergeMap((b) => {
        const changes: Partial<Booking> = {};
        return this.bookingsApi
          .patch(b.id, changes, (current) => {
            const c = overdueChange(current, now);
            if (!c) throw new FlowError('INVALID_TRANSITION');
            const reverted = revertChange(current, c);
            Object.assign(changes, {
              date: reverted.date,
              endTime: reverted.endTime,
              guests: reverted.guests,
              changes: current.changes.map((x) => (x === c ? { ...x, reverted: true } : x)),
            });
          })
          .pipe(
            switchMap((saved) =>
              forkJoin([
                this.notifications.send(saved.customerId, 'Expired', customerLink('booking'), {
                  id: saved.id,
                  reason: 'changeNotPaid',
                }),
                this.notifications.send(saved.providerId, 'Expired', ownerLink('booking'), {
                  id: saved.id,
                  reason: 'changeNotPaid',
                }),
              ]).pipe(map(() => saved)),
            ),
            catchError(() => of(b)),
          );
      }, 2),
      toArray(),
      map((changed) => list.map((b) => changed.find((c) => c.id === b.id) ?? b)),
    );
  }

  private assertEditable(b: Booking, now: Date): void {
    if (b.status === 'AwaitingPayment' && !isPaymentOverdue(b, now)) return;
    if (b.status === 'Confirmed' && bookingStartMoment(b) > now && !pendingChange(b)) return;
    throw new FlowError('INVALID_TRANSITION');
  }

  private save(
    before: Booking,
    after: Booking,
    type: BookingChangeType,
    extra: number,
    newCost: number,
    now: Date,
  ): Observable<Booking> {
    const fields = { date: after.date, endTime: after.endTime, guests: after.guests };
    const awaiting = before.status === 'AwaitingPayment';
    const changes: Partial<Booking> = { ...fields };
    if (awaiting) {
      changes.totalCost = newCost;
    } else {
      const start = bookingStartMoment(before);
      const in24 = new Date(now.getTime() + CHANGE_PAYMENT_HOURS * 3_600_000);
      const record: BookingChange = {
        ...changeRecord(type, before, after),
        extraCost: extra,
        paid: extra <= 0, // الفرق السالب: استرداد وهمي فوري [ملحق §8]
        at: nowIso(now),
        ...(extra > 0 ? { dueBy: (start < in24 ? start : in24).toISOString() } : {}),
      };
      changes.changes = [...(before.changes ?? []), record];
      if (extra < 0) changes.totalCost = roundMoney(before.totalCost + extra);
    }

    return this.bookingsApi
      .patch(before.id, changes, (current) => {
        // الحالة أو الحجز تغيّرا منذ القراءة؟ أوقف الكتابة.
        if (current.status !== before.status || (!awaiting && pendingChange(current))) {
          throw new FlowError('INVALID_TRANSITION');
        }
      })
      .pipe(switchMap((saved) => this.notifyApplied(saved, awaiting ? 0 : extra)));
  }

  private notifyApplied(b: Booking, extra: number): Observable<Booking> {
    const link = customerLink('booking');
    const sends = [this.notifications.send(b.customerId, 'ChangeApplied', link, { id: b.id })];
    if (extra > 0) {
      sends.push(
        this.notifications.send(b.customerId, 'PaymentDue', link, {
          id: b.id,
          amount: String(extra),
        }),
      );
    }
    if (extra < 0) {
      sends.push(
        this.notifications.send(b.customerId, 'RefundIssued', link, {
          id: b.id,
          amount: String(-extra),
        }),
      );
    }
    return forkJoin(sends).pipe(map(() => b));
  }
}
