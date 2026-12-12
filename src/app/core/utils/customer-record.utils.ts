import { Booking, Order, Rental } from '../models';
import { effectiveStatus } from './stats.utils';

/**
 * سجل العميل لدى كل أصحاب الخدمات على المنصة: أعداد فقط، دون أسماء جهات أخرى.
 * يحسبه الكود من البيانات المحفوظة (لا يُترك للنموذج اللغوي)، ويظهر للمالك قبل الموافقة.
 */
export interface CustomerRecord {
  /** طلبات مكتملة (للسياق). */
  completed: number;
  /** إرجاعات متأخرة، ومنها ما هو متأخر الآن ولم يُرجَع. */
  lateReturns: number;
  lateNow: number;
  /** إرجاعات بتلف متوسط أو شديد. */
  damaged: number;
  /** مبالغ مستحقة بعد الإرجاع لم تُدفع. */
  unpaidDues: number;
  unpaidAmount: number;
  /** طلبات وافق عليها المالك ثم انتهت مهلة دفعها دون دفع. */
  expiredUnpaid: number;
  /** none: لا سجل سابق. good: لا ملاحظات. caution: ملاحظة واحدة خفيفة. risk: ملاحظات مهمة. */
  level: 'none' | 'good' | 'caution' | 'risk';
}

const roundMoney = (n: number) => Math.round(n * 100) / 100;

export function customerRecord(
  rentals: Rental[],
  orders: Order[],
  bookings: Booking[],
  today: string,
  now: Date = new Date(),
): CustomerRecord {
  const all = [...rentals, ...orders, ...bookings];
  const completed = all.filter((r) => r.status === 'Completed').length;
  const lateNow = rentals.filter(
    (r) => (r.status === 'Delivered' || r.status === 'EarlyReturnRequested') && r.endDate < today,
  ).length;
  const lateDone = rentals.filter(
    (r) => (r.lateFee ?? 0) > 0 || (!!r.actualReturnDate && r.actualReturnDate > r.endDate),
  ).length;
  const damaged = rentals.filter(
    (r) => r.damageGrade === 'moderate' || r.damageGrade === 'severe',
  ).length;
  const dues = rentals.filter((r) => (r.amountDue ?? 0) > 0 && !r.duePaidAt);
  const expiredUnpaid = all.filter(
    (r) => effectiveStatus(r, now) === 'Expired' && !r.paidAt,
  ).length;
  const lateReturns = lateDone + lateNow;

  let level: CustomerRecord['level'] = all.length ? 'good' : 'none';
  const notes = lateReturns + damaged + dues.length + expiredUnpaid;
  if (dues.length || lateNow || damaged >= 2 || lateReturns >= 3 || expiredUnpaid >= 3)
    level = 'risk';
  else if (notes > 0) level = 'caution';

  return {
    completed,
    lateReturns,
    lateNow,
    damaged,
    unpaidDues: dues.length,
    unpaidAmount: roundMoney(dues.reduce((s, r) => s + (r.amountDue ?? 0), 0)),
    expiredUnpaid,
    level,
  };
}
