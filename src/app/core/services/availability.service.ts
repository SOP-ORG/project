import { Injectable } from '@angular/core';
import { Booking, Order, Product, Rental, ServiceItem } from '../models';
import { parseLocalDate, timeToMinutes, todayLocal } from '../utils/date.utils';
import { holdsCapacity } from '../utils/status.utils';

// =====================================================================
// التوفّر: دوال نقية + Service رفيعة.
// المرجع: الدليل «3. المخزون والتوفر» و«6. الحجز بالساعة» + الملحق §1 و §5.
// - Pending لا يحجز (holdsCapacity).
// - أعلى حمل في يوم واحد بدل جمع كل التأجيرات المتداخلة. [ملحق §5]
// - التأجير المسلَّم المتأخر يبقى حاجزاً حتى اليوم. [ملحق §5]
// =====================================================================

/** نهاية التأجير الفعلية: المسلَّم المتأخر يبقى حاجزاً حتى اليوم. */
export function effectiveRentalEnd(r: Rental, today: string): string {
  const late = r.status === 'Delivered' || r.status === 'EarlyReturnRequested';
  return late && r.endDate < today ? today : r.endDate;
}

/** كمية الشراء المحجوزة بطلبات تحجز (AwaitingPayment سارٍ، Confirmed...) ولم تُدفع بعد. */
export function pendingSaleQty(
  productId: string,
  orders: Order[],
  now: Date,
  excludeOrderId?: string,
): number {
  return orders
    .filter((o) => o.id !== excludeOrderId && holdsCapacity(o, now) && !o.paidAt)
    .flatMap((o) => o.items)
    .filter((i) => i.productId === productId)
    .reduce((s, i) => s + i.quantity, 0);
}

/**
 * أعلى مجموع كميات في يوم واحد ضمن [from, to] (to اختياري = بلا نهاية).
 * الذروة تحدث دائماً عند بداية فترة ما، فيكفي فحص from وبدايات التأجيرات.
 */
function peakRentedQty(rentals: Rental[], from: string, to: string | null, today: string): number {
  const spans = rentals.map((r) => ({
    start: r.startDate,
    end: effectiveRentalEnd(r, today),
    qty: r.quantity,
  }));
  const candidates = new Set<string>([from]);
  for (const s of spans)
    if (s.start > from && (to === null || s.start <= to)) candidates.add(s.start);
  let peak = 0;
  for (const day of candidates) {
    const load = spans
      .filter((s) => s.start <= day && day <= s.end)
      .reduce((sum, s) => sum + s.qty, 0);
    peak = Math.max(peak, load);
  }
  return peak;
}

function activeRentalsOf(
  productId: string,
  rentals: Rental[],
  now: Date,
  excludeRentalId?: string,
) {
  return rentals.filter(
    (r) => r.productId === productId && r.id !== excludeRentalId && holdsCapacity(r, now),
  );
}

export interface AvailabilityOptions {
  now?: Date;
  /** يُستثنى الطلب نفسه عند الموافقة عليه. [ملحق §1] */
  excludeRentalId?: string;
  excludeOrderId?: string;
}

/** المتاح للتأجير في فترة. يحترم availableFrom و availableTo. */
export function availableForPeriod(
  p: Product,
  rentals: Rental[],
  orders: Order[],
  start: string,
  end: string,
  opts: AvailabilityOptions = {},
): number {
  const now = opts.now ?? new Date();
  if ((p.availableFrom && start < p.availableFrom) || (p.availableTo && end > p.availableTo))
    return 0;
  const active = activeRentalsOf(p.id, rentals, now, opts.excludeRentalId).filter(
    (r) => r.startDate <= end && start <= effectiveRentalEnd(r, todayLocal(now)),
  );
  const free =
    p.totalQuantity -
    p.soldQuantity -
    pendingSaleQty(p.id, orders, now, opts.excludeOrderId) -
    peakRentedQty(active, start, end, todayLocal(now));
  return Math.max(0, free);
}

/** المتاح للبيع = الأقل في أي يوم من اليوم فصاعداً. */
/** No units left at all (every unit sold). Cheap check for lists without orders/rentals. */
export function isOutOfStock(p: Pick<Product, 'totalQuantity' | 'soldQuantity'>): boolean {
  return (p.totalQuantity ?? 0) - (p.soldQuantity ?? 0) <= 0;
}

export function availableForSale(
  p: Product,
  rentals: Rental[],
  orders: Order[],
  opts: AvailabilityOptions = {},
): number {
  const now = opts.now ?? new Date();
  const today = todayLocal(now);
  const future = activeRentalsOf(p.id, rentals, now, opts.excludeRentalId).filter(
    (r) => effectiveRentalEnd(r, today) >= today,
  );
  const free =
    p.totalQuantity -
    p.soldQuantity -
    pendingSaleQty(p.id, orders, now, opts.excludeOrderId) -
    peakRentedQty(future, today, null, today);
  return Math.max(0, free);
}

/** هل الوقت داخل أيام وساعات عمل المزوّد؟ */
export function isWithinWorkingHours(
  s: ServiceItem,
  date: string,
  startTime: string,
  endTime: string,
): boolean {
  const day = parseLocalDate(date).getDay();
  if (!s.workingDays.includes(day)) return false;
  return (
    timeToMinutes(startTime) >= timeToMinutes(s.openTime) &&
    timeToMinutes(endTime) <= timeToMinutes(s.closeTime) &&
    timeToMinutes(endTime) > timeToMinutes(startTime)
  );
}

/** عدد الحجوزات الحاجزة المتزامنة في أكثر لحظة ازدحاماً ضمن الفترة. */
export function peakConcurrentBookings(
  s: ServiceItem,
  bookings: Booking[],
  date: string,
  startTime: string,
  endTime: string,
  opts: { now?: Date; excludeBookingId?: string } = {},
): number {
  const now = opts.now ?? new Date();
  const start = timeToMinutes(startTime);
  const end = timeToMinutes(endTime);
  const overlapping = bookings
    .filter((b) => b.serviceId === s.id && b.id !== opts.excludeBookingId && b.date === date)
    .filter((b) => holdsCapacity(b, now))
    .map((b) => ({ start: timeToMinutes(b.startTime), end: timeToMinutes(b.endTime) }))
    .filter((b) => b.start < end && start < b.end);
  const points = [start, ...overlapping.map((b) => b.start).filter((p) => p > start && p < end)];
  return Math.max(
    0,
    ...points.map((p) => overlapping.filter((b) => b.start <= p && p < b.end).length),
  );
}

/** يُقبل الحجز إذا كانت الحجوزات المتداخلة أقل من capacity، وداخل ساعات العمل. */
export function isSlotAvailable(
  s: ServiceItem,
  bookings: Booking[],
  date: string,
  startTime: string,
  endTime: string,
  opts: { now?: Date; excludeBookingId?: string } = {},
): boolean {
  return (
    isWithinWorkingHours(s, date, startTime, endTime) &&
    peakConcurrentBookings(s, bookings, date, startTime, endTime, opts) < s.capacity
  );
}

@Injectable({ providedIn: 'root' })
export class AvailabilityService {
  readonly forPeriod = availableForPeriod;
  readonly forSale = availableForSale;
  readonly isSlotAvailable = isSlotAvailable;
  readonly isWithinWorkingHours = isWithinWorkingHours;
}
