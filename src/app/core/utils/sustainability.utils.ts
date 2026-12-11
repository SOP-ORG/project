// =====================================================================
// مستشار الاستدامة (الميزة 18): مؤشرات يحسبها الكود من طلبات الفعالية الفعلية،
// والنموذج يكتب النصائح فقط. لا أرقام كربون مخترعة: المؤشرات نسب وأعداد قابلة للتحقق.
// =====================================================================
import { Order, Rental, RequestStatus } from '../models';
import type { EventRequest } from '../services/event-planning.service';

const FAILED: RequestStatus[] = ['Rejected', 'Expired', 'Cancelled'];

export interface GreenMetrics {
  /** قطع مستأجرة ومشتراة (الطلبات النشطة فقط). */
  rentedUnits: number;
  boughtUnits: number;
  /** نسبة القطع المستأجرة من كل القطع، 0..100 (null بلا قطع). */
  rentShare: number | null;
  /** عدد الموردين المختلفين للمنتجات = رحلات توصيل منفصلة على الأقل. */
  deliveries: number;
  /** موردون مدينتهم مدينة التوصيل نفسها، ومن عُرفت مدينته. */
  localSuppliers: number;
  knownSuppliers: number;
  /** حجوزات الخدمات (لا توصيل لها). */
  bookings: number;
  /** 0..100: الاستئجار 50، قلة رحلات التوصيل 25، الموردون المحليون 25. */
  score: number | null;
}

/**
 * @param cityOf مدينة المورّد من ملفه التجاري (undefined = غير معروفة).
 */
export function greenMetrics(
  requests: EventRequest[],
  cityOf: (ownerId: string) => string | undefined,
): GreenMetrics {
  const active = requests.filter((x) => !FAILED.includes(x.r.status));
  let rentedUnits = 0;
  let boughtUnits = 0;
  // المورد ← مدينة التوصيل (أول طلب له)
  const suppliers = new Map<string, string>();
  let bookings = 0;
  for (const x of active) {
    if (x.kind === 'booking') {
      bookings++;
      continue;
    }
    const r = x.r as Order | Rental;
    if (x.kind === 'rental') rentedUnits += Math.max(0, (r as Rental).quantity);
    else boughtUnits += (r as Order).items.reduce((s, i) => s + Math.max(0, i.quantity), 0);
    if (!suppliers.has(r.companyId)) suppliers.set(r.companyId, r.deliveryCity ?? '');
  }
  const units = rentedUnits + boughtUnits;
  const rentShare = units ? Math.round((rentedUnits / units) * 100) : null;
  let localSuppliers = 0;
  let knownSuppliers = 0;
  for (const [owner, city] of suppliers) {
    const own = cityOf(owner)?.trim().toLowerCase();
    if (!own || !city) continue;
    knownSuppliers++;
    if (own === city.trim().toLowerCase()) localSuppliers++;
  }
  const deliveries = suppliers.size;
  let score: number | null = null;
  if (units) {
    // رحلة واحدة = كامل النقاط، وكل مورد إضافي ينقص 5 (حتى الصفر).
    const trips = Math.max(0, 25 - (deliveries - 1) * 5);
    const local = knownSuppliers ? (localSuppliers / knownSuppliers) * 25 : 12.5;
    score = Math.round((rentShare! / 100) * 50 + trips + local);
  }
  return {
    rentedUnits,
    boughtUnits,
    rentShare,
    deliveries,
    localSuppliers,
    knownSuppliers,
    bookings,
    score,
  };
}

/** هل يوجد ما يُقيَّم؟ بلا طلبات ولا إيجارات ولا حجوزات = لا حكم على الخطة. */
export function hasGreenData(m: GreenMetrics): boolean {
  return m.rentedUnits + m.boughtUnits + m.bookings > 0;
}

/** وصف المؤشرات للنموذج (أرقام دقيقة يعتمد عليها). */
export function greenFacts(m: GreenMetrics): string {
  if (!hasGreenData(m)) {
    return [
      'NO DATA: this event has no active orders, rentals or bookings yet, so its current plan CANNOT be assessed.',
      'Do NOT say the plan is or is not environmentally friendly, and do not list its negatives or positives.',
      'summary: say clearly that there is not enough data yet to assess the plan.',
      'ideas: phrase them as conditional suggestions for when they start ordering ("when you order…, prefer…").',
    ].join('\n');
  }
  return [
    `Rented units: ${m.rentedUnits}. Bought units: ${m.boughtUnits}. Rent share: ${m.rentShare ?? 'n/a'}%.`,
    `Separate supplier deliveries: ${m.deliveries}.`,
    `Local suppliers (same city as the delivery): ${m.localSuppliers} of ${m.knownSuppliers} with a known city.`,
    `Service bookings: ${m.bookings}. Green score (0-100): ${m.score ?? 'n/a'}.`,
  ].join('\n');
}
