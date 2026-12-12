import { Booking, Order, Rental, RequestKind, RequestStatus } from '../models';
import { AnyRequest } from './request.utils';
import { roundMoney, sumMoney } from './money.utils';
import { isPaymentOverdue } from './status.utils';
import { localDayOf } from './date.utils';

/** طلب موحّد مع نوعه، للإحصاءات. */
export interface KindedRequest {
  kind: RequestKind;
  r: AnyRequest;
}

/**
 * ما يدفعه العميل فعلاً دون التأمين (نفس منطق spentOf في الميزانية، حتى تتطابق الأرقام).
 * [ملحق §11.3]
 */
export function netAmount({ kind, r }: KindedRequest): number {
  if (kind === 'rental') {
    const x = r as Rental;
    return roundMoney(x.totalCost - x.deposit + (x.lateFee ?? 0));
  }
  return r.totalCost;
}

/** الحالة الفعلية للعرض: AwaitingPayment منتهية المهلة تُعدّ Expired دون كتابة. */
export function effectiveStatus(r: AnyRequest, now: Date = new Date()): RequestStatus {
  return isPaymentOverdue(r, now) ? 'Expired' : r.status;
}

/** الحالات التي حُصّل فيها المال فعلاً (بعد الدفع). */
const REVENUE_STATUSES: readonly RequestStatus[] = [
  'Confirmed',
  'Delivered',
  'EarlyReturnRequested',
  'Returned',
  'Completed',
];

/** هل حُصّل المال لهذا الطلب؟ يعتمد على paidAt أو الوصول إلى حالة ما بعد الدفع. */
export function isPaid(r: AnyRequest): boolean {
  return !!r.paidAt || REVENUE_STATUSES.includes(r.status);
}

export type StatusBucket =
  'pending' | 'active' | 'completed' | 'rejected' | 'expired' | 'cancelled';

export function statusBucket(status: RequestStatus): StatusBucket {
  switch (status) {
    case 'Pending':
    case 'AwaitingPayment':
      return 'pending';
    case 'Rejected':
      return 'rejected';
    case 'Expired':
      return 'expired';
    case 'Cancelled':
      return 'cancelled';
    case 'Completed':
      return 'completed';
    default:
      return 'active';
  }
}

export interface BusinessStats {
  total: number;
  revenue: number;
  byBucket: Record<StatusBucket, number>;
  /** طلبات تنتظر قرار المالك (Pending). */
  pendingAction: number;
  completed: number;
  rejected: number;
}

/** إحصاءات عمل واحد من طلباته (شراء/تأجير/حجز). قراءة فقط: لا كتابة ولا انتقالات. */
export function businessStats(requests: KindedRequest[], now: Date = new Date()): BusinessStats {
  const byBucket: Record<StatusBucket, number> = {
    pending: 0,
    active: 0,
    completed: 0,
    rejected: 0,
    expired: 0,
    cancelled: 0,
  };
  let pendingAction = 0;
  for (const req of requests) {
    const status = effectiveStatus(req.r, now);
    byBucket[statusBucket(status)]++;
    if (status === 'Pending') pendingAction++;
  }
  const revenue = roundMoney(
    sumMoney(requests.filter((req) => isPaid(req.r)).map((req) => netAmount(req))),
  );
  return {
    total: requests.length,
    revenue,
    byBucket,
    pendingAction,
    completed: byBucket.completed,
    rejected: byBucket.rejected,
  };
}

/**
 * درجة جودة المورّد (الميزة 29): مزيج من متوسط التقييم ونسبة الإكمال ونسبة الرفض.
 * [الدليل: الميزة 29] الصيغة صريحة ومغطاة باختبارات:
 *   score = 100 × (0.5 × rating/5 + 0.3 × completionRatio + 0.2 × (1 − rejectionRatio))
 * - completionRatio = Completed ÷ (الطلبات التي حُسم أمرها: Completed+Rejected+Cancelled+Expired)
 * - rejectionRatio  = Rejected ÷ (كل الطلبات المستلمة)
 * - مع تسليمات تأجير لها موعد: 0.8 × السابق + 20 × نسبة التسليم في الموعد
 * حساب بلا طلبات وبلا تقييم = 0.
 */
export interface QualityInput {
  ratingAvg: number;
  ratingCount: number;
  completed: number;
  rejected: number;
  cancelled: number;
  expired: number;
  totalReceived: number;
  /** نسبة التسليم في الموعد. null = لا تسليمات لها موعد. */
  onTimeRate?: number | null;
}

/** أوزان الدرجة: تُقرأ هنا من الحساب ومن شرح السكرتيرة معاً فلا يتباعدان. */
export const QUALITY_WEIGHTS = { rating: 0.5, completion: 0.3, acceptance: 0.2 } as const;

export function qualityScore(q: QualityInput): number {
  // عمل بلا نشاط ولا تقييم = غير مُقيَّم (0)، حتى لا يمنحه بند «لا رفض» درجة مجانية.
  if (q.ratingCount === 0 && q.totalReceived === 0) return 0;
  const decided = q.completed + q.rejected + q.cancelled + q.expired;
  const completionRatio = decided > 0 ? q.completed / decided : 0;
  const rejectionRatio = q.totalReceived > 0 ? q.rejected / q.totalReceived : 0;
  const ratingPart = q.ratingCount > 0 ? q.ratingAvg / 5 : 0;
  const base =
    100 *
    (QUALITY_WEIGHTS.rating * ratingPart +
      QUALITY_WEIGHTS.completion * completionRatio +
      QUALITY_WEIGHTS.acceptance * (1 - rejectionRatio));
  // الالتزام بالموعد خُمس الدرجة متى وُجدت تسليمات، وإلا تبقى الصيغة كما هي.
  const score = q.onTimeRate == null ? base : 0.8 * base + 20 * q.onTimeRate;
  return Math.round(Math.max(0, Math.min(100, score)));
}

/** الأكثر طلباً: يجمع الكميات أو عدد الطلبات حسب معرّف العنصر. */
export interface TopItem {
  id: string;
  name: string;
  count: number;
}

export function topItems(
  rows: { id: string; name: string; count: number }[],
  limit = 5,
): TopItem[] {
  const map = new Map<string, TopItem>();
  for (const row of rows) {
    const cur = map.get(row.id);
    if (cur) cur.count += row.count;
    else map.set(row.id, { ...row });
  }
  return [...map.values()].sort((a, b) => b.count - a.count).slice(0, limit);
}

/** الإيراد الشهري آخر n أشهر (YYYY-MM → مبلغ)، للرسم البياني. يعتمد paidAt إن وُجد وإلا createdAt. */
export function revenueByMonth(
  requests: KindedRequest[],
  months = 6,
  now: Date = new Date(),
): { month: string; total: number }[] {
  const keys: string[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    keys.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }
  const totals = new Map<string, number>(keys.map((k) => [k, 0]));
  for (const req of requests) {
    if (!isPaid(req.r)) continue;
    const when = req.r.paidAt ?? req.r.createdAt;
    const key = localDayOf(when).slice(0, 7);
    if (totals.has(key)) totals.set(key, roundMoney(totals.get(key)! + netAmount(req)));
  }
  return keys.map((month) => ({ month, total: totals.get(month)! }));
}

/** عدّ العناصر حسب المالك (للأدمن): كم منتجاً/خدمة لكل شركة. */
export function countBy<T>(items: T[], keyOf: (x: T) => string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const item of items) {
    const k = keyOf(item);
    out[k] = (out[k] ?? 0) + 1;
  }
  return out;
}
