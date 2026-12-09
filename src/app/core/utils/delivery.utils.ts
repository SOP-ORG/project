import { Delivery, DeliveryStatus, DeliveryZone, Order, Product, Rental, User } from '../models';
import { nowIso } from './date.utils';
import { roundMoney } from './money.utils';
import { FlowError } from './request.utils';

/** مدن الأردن المعتمدة للعناوين ومناطق شركات التوصيل (المطابقة بالاسم). */
export const JORDAN_CITIES: readonly string[] = [
  'عمّان',
  'الزرقاء',
  'إربد',
  'العقبة',
  'السلط',
  'مادبا',
  'الكرك',
  'جرش',
  'عجلون',
  'المفرق',
  'معان',
  'الطفيلة',
];

/** يوحّد كتابة المدينة قبل المقارنة: مسافات وهمزات وتشكيل. */
export function normalizeCity(city: string | null | undefined): string {
  return (city ?? '')
    .trim()
    .replace(/[ً-ْ]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ّ/g, '')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

/** رسم التوصيل إلى مدينة، أو null إن كانت الشركة لا تخدمها. */
export function zoneFee(zones: DeliveryZone[] | undefined, city: string): number | null {
  const key = normalizeCity(city);
  const zone = (zones ?? []).find((z) => normalizeCity(z.city) === key);
  return zone ? roundMoney(zone.fee) : null;
}

/** عرض شركة توصيل لعنوان معيّن: الرسم الذي ستأخذه. */
export interface DeliveryOffer {
  company: User;
  fee: number;
}

/**
 * الشركات التي يمكن للعميل اختيارها: معتمدة، مسموحة لكل المنتجات، وتخدم مدينة العنوان.
 * excluded: شركات رفضت المهمة سابقاً.
 */
export function deliveryOffers(
  companies: User[],
  allowedIds: string[],
  city: string,
  excluded: string[] = [],
): DeliveryOffer[] {
  return companies
    .filter(
      (c) =>
        c.role === 'DeliveryCompany' &&
        c.status === 'Approved' &&
        allowedIds.includes(c.id) &&
        !excluded.includes(c.id),
    )
    .flatMap((company) => {
      const fee = zoneFee(company.business?.deliveryZones, city);
      return fee === null ? [] : [{ company, fee }];
    })
    .sort((a, b) => a.fee - b.fee);
}

/** تقاطع قوائم شركات التوصيل المسموحة (الباقة والطلب متعدد المنتجات: شركة واحدة مشتركة). */
export function commonCompanyIds(lists: string[][]): string[] {
  if (!lists.length) return [];
  return lists.reduce((acc, list) => acc.filter((id) => list.includes(id)));
}

/** هل المنتج جاهز للبيع: له شركة توصيل واحدة على الأقل. المنتجات القديمة بلا شركات تُخفى. */
export function hasDeliveryCompanies(p: Pick<Product, 'deliveryCompanyIds'>): boolean {
  return (p.deliveryCompanyIds?.length ?? 0) > 0;
}

/** رسم التركيب لبند: للوحدة × الكمية، أو صفر إن كان المنتج لا يحتاج تركيب. */
export function setupCost(setupFee: number | undefined, quantity: number): number {
  return setupFee && setupFee > 0 ? roundMoney(setupFee * quantity) : 0;
}

// ---------- حالات المهمة ----------

export const DELIVERY_TRANSITIONS: Record<DeliveryStatus, DeliveryStatus[]> = {
  Requested: ['Accepted', 'Rejected', 'Cancelled'],
  Accepted: ['Assigned', 'Cancelled'],
  Assigned: ['Assigned', 'PickedUp', 'Cancelled'],
  PickedUp: ['OnTheWay'],
  OnTheWay: ['Delivered'],
  Rejected: ['Requested', 'Cancelled'],
  Delivered: [],
  Cancelled: [],
};

export function canDeliveryTransition(from: DeliveryStatus, to: DeliveryStatus): boolean {
  return DELIVERY_TRANSITIONS[from].includes(to);
}

export function assertDeliveryTransition(from: DeliveryStatus, to: DeliveryStatus): void {
  if (!canDeliveryTransition(from, to)) throw new FlowError('INVALID_DELIVERY');
}

/** مهام ما زالت جارية (لا تنتظر إلا خطوة من أحد الأطراف). */
export const ACTIVE_DELIVERY_STATUSES: readonly DeliveryStatus[] = [
  'Requested',
  'Accepted',
  'Assigned',
  'PickedUp',
  'OnTheWay',
  'Rejected',
];

export function isDeliveryActive(d: Pick<Delivery, 'status'>): boolean {
  return ACTIVE_DELIVERY_STATUSES.includes(d.status);
}

/** مهلة اختيار شركة بديلة بعد الرفض. */
export const RESELECT_HOURS = 24;

/** هل انتهت مهلة اختيار البديلة؟ (تُفحص عند التحميل، الإلغاء كسول) */
export function isReselectExpired(d: Delivery, now: Date = new Date()): boolean {
  return d.status === 'Rejected' && !!d.reselectUntil && new Date(d.reselectUntil) <= now;
}

/** فرق الرسم عند تغيير الشركة: موجب = يدفعه العميل، سالب = يُرد إليه. */
export function feeDifference(oldFee: number, newFee: number): number {
  return roundMoney(newFee - oldFee);
}

/**
 * مهمة التوصيل لطلب مدفوع (أو مؤكد بالدفع عند الاستلام). الباقة رحلة واحدة لكل طلباتها.
 * الرسم يُجمع من الطلبات: يحمله الأول في الباقة، فلا يتكرر.
 */
export function buildDelivery(
  kind: 'order' | 'rental',
  requests: (Order | Rental)[],
): Omit<Delivery, 'id'> {
  const first = requests[0];
  return {
    purpose: 'delivery',
    kind,
    requestIds: requests.map((r) => r.id),
    bundleId: first.bundleId,
    customerId: first.customerId,
    ownerId: first.companyId,
    deliveryCompanyId: first.deliveryCompanyId,
    addressId: first.addressId,
    city: first.deliveryCity,
    fee: roundMoney(requests.reduce((s, r) => s + r.deliveryFee, 0)),
    setupRequired: requests.some((r) => r.setupFee > 0),
    status: 'Requested',
    rejectedBy: [],
    createdAt: nowIso(),
  };
}

/** مهمة استلام الإرجاع: من العميل إلى صاحب المنتج، بنفس شركة التوصيل وتبدأ مقبولة (الرسم مشمول). */
export function buildPickup(delivery: Delivery): Omit<Delivery, 'id'> {
  return {
    purpose: 'pickup',
    kind: delivery.kind,
    requestIds: delivery.requestIds,
    bundleId: delivery.bundleId,
    customerId: delivery.customerId,
    ownerId: delivery.ownerId,
    deliveryCompanyId: delivery.deliveryCompanyId,
    addressId: delivery.addressId,
    city: delivery.city,
    fee: 0,
    setupRequired: false,
    status: 'Accepted',
    rejectedBy: [],
    createdAt: nowIso(),
  };
}
