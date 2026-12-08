import { RequestStatus } from '../models';

/**
 * الحالات التي تحجز الكمية أو الوقت فعلاً. [ملحق §1]
 * Pending لا يحجز (يخالف ACTIVE_STATUSES في مثال الدليل عمداً، لمنع القفل المتبادل).
 */
export const HOLDING_STATUSES: readonly RequestStatus[] = [
  'AwaitingPayment',
  'Confirmed',
  'Delivered',
  'EarlyReturnRequested',
];

/** الحالات المفتوحة التي تظهر في القوائم والعدادات = الحاجزة + Pending. [ملحق §1] */
export const OPEN_STATUSES: readonly RequestStatus[] = ['Pending', ...HOLDING_STATUSES];

/** الحالات النهائية: لا انتقال بعدها. */
export const FINAL_STATUSES: readonly RequestStatus[] = [
  'Completed',
  'Rejected',
  'Expired',
  'Cancelled',
];

interface StatusLike {
  status: RequestStatus;
  paymentDeadline?: string;
}

/** هل انتهت مهلة الدفع لطلب في AwaitingPayment؟ (حتى لو لم تتغير حالته المخزّنة بعد) */
export function isPaymentOverdue(x: StatusLike, now: Date = new Date()): boolean {
  return (
    x.status === 'AwaitingPayment' &&
    !!x.paymentDeadline &&
    Date.parse(x.paymentDeadline) < now.getTime()
  );
}

/** هل يحجز هذا الطلب كمية أو وقتاً الآن؟ تُستخدم في كل حسابات التوفّر والسعة. [ملحق §1] */
export function holdsCapacity(x: StatusLike, now: Date = new Date()): boolean {
  return HOLDING_STATUSES.includes(x.status) && !isPaymentOverdue(x, now);
}

/** هل الطلب مفتوح (يظهر في القوائم ويمنع التقييم قبل الاكتمال)؟ [ملحق §1] */
export function isOpen(x: StatusLike, now: Date = new Date()): boolean {
  return OPEN_STATUSES.includes(x.status) && !isPaymentOverdue(x, now);
}

export function isFinal(status: RequestStatus): boolean {
  return FINAL_STATUSES.includes(status);
}
