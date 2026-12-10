import { Booking, EventType, ServiceItem } from '../models';
import { peakConcurrentBookings } from '../services/availability.service';
import { parseLocalDate, timeToMinutes } from './date.utils';
import { normalizeCity } from './delivery.utils';

/** فلاتر إضافية لقوائم الخدمات والقاعات والتموين. */
export interface ServiceFilters {
  /** مدينة الشركة أو منطقة تغطيها. '' = الكل. */
  city: string;
  minPrice: number | null;
  maxPrice: number | null;
  /** للقاعات فقط. '' = الكل. */
  eventType: EventType | '';
  /** للقاعات فقط: يجب أن تتوفر كلها. */
  amenities: string[];
  /** yyyy-mm-dd: يعمل ذلك اليوم وفيه وقت غير محجوز. '' = الكل. */
  date: string;
}

export const EMPTY_SERVICE_FILTERS: ServiceFilters = {
  city: '',
  minPrice: null,
  maxPrice: null,
  eventType: '',
  amenities: [],
  date: '',
};

export function activeServiceFilterCount(f: ServiceFilters): number {
  return [
    !!f.city,
    f.minPrice != null,
    f.maxPrice != null,
    !!f.eventType,
    f.amenities.length > 0,
    !!f.date,
  ].filter(Boolean).length;
}

/** توحيد كتابة المرفق للمقارنة (مسافات وحالة أحرف). */
export function normalizeAmenity(a: string): string {
  return normalizeCity(a);
}

/** المرافق المتاحة في القائمة (بدون تكرار بالإملاء)، مرتبة أبجدياً. */
export function amenityOptions(services: ServiceItem[]): string[] {
  const seen = new Map<string, string>();
  for (const s of services) {
    for (const a of s.amenities ?? []) {
      const t = a.trim();
      if (t && !seen.has(normalizeAmenity(t))) seen.set(normalizeAmenity(t), t);
    }
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
}

function toTime(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * هل في هذا اليوم وقت يمكن حجزه؟ يعمل المزوّد ذلك اليوم، وتوجد لحظة واحدة على الأقل
 * ضمن ساعات العمل تكون فيها الحجوزات الحاجزة أقل من السعة. bookings = null: لا نعرف
 * الحجوزات، فيُكتفى بأيام العمل.
 */
export function hasFreeTimeOn(
  s: ServiceItem,
  bookings: Booking[] | null,
  date: string,
  now: Date = new Date(),
): boolean {
  if (!s.workingDays?.includes(parseLocalDate(date).getDay())) return false;
  if (!bookings) return true;
  const open = timeToMinutes(s.openTime);
  const close = timeToMinutes(s.closeTime);
  if (!(close > open)) return false;
  // الازدحام يتغير فقط عند بداية العمل أو انتهاء حجز، فيكفي فحص هذه اللحظات.
  const ends = bookings
    .filter((b) => b.serviceId === s.id && b.date === date)
    .map((b) => timeToMinutes(b.endTime))
    .filter((m) => m > open && m < close);
  return [open, ...ends].some(
    (m) =>
      peakConcurrentBookings(s, bookings, date, toTime(m), toTime(m + 1), { now }) <
      Math.max(1, s.capacity ?? 1),
  );
}

export function matchesServiceFilters(
  s: ServiceItem,
  f: ServiceFilters,
  ownerCity: string | undefined,
  bookings: Booking[] | null,
  now: Date = new Date(),
): boolean {
  if (f.city) {
    const want = normalizeCity(f.city);
    const places = [ownerCity ?? '', ...(s.coveredAreas ?? [])];
    if (!places.some((c) => normalizeCity(c) === want)) return false;
  }
  if (f.minPrice != null && !((s.basePrice ?? 0) >= f.minPrice)) return false;
  if (f.maxPrice != null && !((s.basePrice ?? 0) <= f.maxPrice)) return false;
  // قاعة لم يحدد صاحبها أنواع الفعاليات تُعتبر مناسبة لكل الأنواع (البيانات القديمة).
  if (f.eventType && s.eventTypes?.length && !s.eventTypes.includes(f.eventType)) return false;
  if (f.amenities.length) {
    const has = new Set((s.amenities ?? []).map(normalizeAmenity));
    if (!f.amenities.every((a) => has.has(normalizeAmenity(a)))) return false;
  }
  if (f.date && !hasFreeTimeOn(s, bookings, f.date, now)) return false;
  return true;
}
