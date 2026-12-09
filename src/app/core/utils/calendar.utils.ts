import { Booking, Rental } from '../models';
import { addDays } from './date.utils';
import { holdsCapacity } from './status.utils';

/** حدث تقويم بالشكل الذي يقبله FullCalendar (حقول عامة فقط). */
export interface CalendarItem {
  id: string;
  title: string;
  start: string;
  end: string;
  allDay: boolean;
  /** confirmed = يحجز السعة (مؤكد/بانتظار الدفع ضمن المهلة)، tentative = بانتظار الرد. */
  kind: 'confirmed' | 'tentative';
  url: string;
}

/**
 * تأجيرات الشركة كأحداث يوم كامل. نهاية FullCalendar حصرية، فنضيف يوماً لتاريخ الإرجاع.
 * تظهر فقط الطلبات التي تحجز السعة أو بانتظار الرد (المرفوض والمنتهي والمكتمل لا يشغل التقويم).
 */
export function rentalEvents(
  rentals: Rental[],
  productNames: Map<string, string>,
  now: Date = new Date(),
): CalendarItem[] {
  return rentals
    .filter((r) => r.status === 'Pending' || holdsCapacity(r, now))
    .map((r) => ({
      id: `rental-${r.id}`,
      title: `${productNames.get(r.productId) ?? '#' + r.productId} × ${r.quantity}`,
      start: r.startDate,
      end: addDays(r.endDate, 1),
      allDay: true,
      kind: r.status === 'Pending' ? 'tentative' : 'confirmed',
      url: '/company/rentals',
    }));
}

/** حجوزات المزوّد كأحداث بوقت بداية ونهاية في اليوم نفسه. */
export function bookingEvents(
  bookings: Booking[],
  serviceNames: Map<string, string>,
  now: Date = new Date(),
): CalendarItem[] {
  return bookings
    .filter((b) => b.status === 'Pending' || holdsCapacity(b, now))
    .map((b) => ({
      id: `booking-${b.id}`,
      title: `${serviceNames.get(b.serviceId) ?? '#' + b.serviceId} (${b.guests})`,
      start: `${b.date}T${b.startTime}`,
      end: `${b.date}T${b.endTime}`,
      allDay: false,
      kind: b.status === 'Pending' ? 'tentative' : 'confirmed',
      url: '/provider/bookings',
    }));
}
