import {
  Delivery,
  DeliverySize,
  DeliveryStatus,
  DeliveryZone,
  Order,
  Product,
  Rental,
  User,
} from '../models';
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

/** مفتاح ترجمة كل مدينة (`cities.<key>`)؛ القيمة المحفوظة تبقى الاسم العربي لأن المطابقة بالاسم. */
const CITY_KEYS: readonly string[] = [
  'amman',
  'zarqa',
  'irbid',
  'aqaba',
  'salt',
  'madaba',
  'karak',
  'jerash',
  'ajloun',
  'mafraq',
  'maan',
  'tafilah',
];
const CITY_KEY_BY_NAME = new Map<string, string>([
  ...JORDAN_CITIES.map((c, i) => [normalizeCity(c), CITY_KEYS[i]] as [string, string]),
  ...CITY_KEYS.map((k) => [k, k] as [string, string]),
  [normalizeCity('عمان'), 'amman'],
  [normalizeCity('اربد'), 'irbid'],
  [normalizeCity('العاصمة'), 'amman'],
  ['tafila', 'tafilah'],
  ["ma'an", 'maan'],
]);

/** مفتاح الترجمة لاسم مدينة محفوظ، أو الاسم كما هو إن لم يُعرف (مثل القيم المكتوبة يدوياً). */
export function cityLabel(city: string | null | undefined): string {
  const key = CITY_KEY_BY_NAME.get(normalizeCity(city));
  return key ? `cities.${key}` : (city ?? '');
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

/**
 * عرض التوصيل للعميل: لا يرى اسم الشركة، فقط رسماً واحداً هو الأعلى بين الشركات المناسبة.
 * الشركة التي تقبل لاحقاً تأخذ رسمها، وفرق الرسم يُرد للعميل.
 */
export interface DeliveryQuote {
  fee: number;
  candidateIds: string[];
}

export function deliveryQuote(
  companies: User[],
  allowedIds: string[],
  city: string,
): DeliveryQuote | null {
  const offers = deliveryOffers(companies, allowedIds, city);
  if (!offers.length) return null;
  return {
    fee: Math.max(...offers.map((o) => o.fee)),
    candidateIds: offers.map((o) => o.company.id),
  };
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
  Requested: ['Accepted', 'Cancelled'],
  Accepted: ['Assigned', 'Cancelled'],
  Assigned: ['Assigned', 'PickedUp', 'Cancelled'],
  PickedUp: ['OnTheWay'],
  OnTheWay: ['Delivered'],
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
];

export function isDeliveryActive(d: Pick<Delivery, 'status'>): boolean {
  return ACTIVE_DELIVERY_STATUSES.includes(d.status);
}

/** مهلة قبول إحدى شركات التوصيل، وبعدها يُلغى الطلب ويُرد المبلغ كاملاً. */
export const ACCEPT_HOURS = 24;

/** هل انتهت مهلة قبول شركة للمهمة؟ (تُفحص عند التحميل، الإلغاء كسول) */
export function isAcceptExpired(d: Delivery, now: Date = new Date()): boolean {
  return (
    d.status === 'Requested' &&
    d.purpose === 'delivery' &&
    new Date(d.createdAt).getTime() + ACCEPT_HOURS * 3_600_000 <= now.getTime()
  );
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
    candidateIds: first.deliveryCandidateIds,
    addressId: first.addressId,
    city: first.deliveryCity,
    fee: roundMoney(requests.reduce((s, r) => s + r.deliveryFee, 0)),
    setupRequired: requests.some((r) => r.setupFee > 0),
    status: 'Requested',
    history: [{ status: 'Requested', at: nowIso() }],
    createdAt: nowIso(),
  };
}

/** مهمة استلام الإرجاع: من العميل إلى صاحب المنتج، بنفس شركة التوصيل (الرسم مشمول)، وتنتظر قبولها. */
export function buildPickup(delivery: Delivery): Omit<Delivery, 'id'> {
  return {
    purpose: 'pickup',
    kind: delivery.kind,
    requestIds: delivery.requestIds,
    bundleId: delivery.bundleId,
    customerId: delivery.customerId,
    ownerId: delivery.ownerId,
    candidateIds: delivery.deliveryCompanyId ? [delivery.deliveryCompanyId] : [],
    deliveryCompanyId: delivery.deliveryCompanyId,
    addressId: delivery.addressId,
    city: delivery.city,
    fee: 0,
    setupRequired: false,
    requiredSize: delivery.requiredSize,
    // الإرجاع تُرسله شركة التوصيل بقبولها، ولا يلزم أن يكون عامل التسليم نفسه.
    status: 'Requested',
    history: [{ status: 'Requested', at: nowIso() }],
    createdAt: nowIso(),
  };
}

// ---------- المركبات وأحجام المنتجات ----------

export const VEHICLE_TYPES = ['motorcycle', 'car', 'van', 'truck'] as const;
export const DELIVERY_SIZES: readonly DeliverySize[] = ['small', 'medium', 'large', 'xlarge'];

/** درجة المركبة: الأكبر تحمل ما تحمله الأصغر. */
export function vehicleRank(vehicle: string | undefined): number {
  const i = VEHICLE_TYPES.indexOf(vehicle as (typeof VEHICLE_TYPES)[number]);
  return i < 0 ? 0 : i + 1;
}

/** أصغر درجة مركبة يحتاجها الحجم. */
export function sizeRank(size: DeliverySize | undefined): number {
  return DELIVERY_SIZES.indexOf(size ?? 'medium') + 1;
}

/** أكبر حجم بين المنتجات (الرحلة تُحمَّل كلها معاً). */
export function maxSize(products: Pick<Product, 'deliverySize'>[]): DeliverySize {
  return products.reduce<DeliverySize>(
    (max, p) => (sizeRank(p.deliverySize) > sizeRank(max) ? (p.deliverySize ?? 'medium') : max),
    'small',
  );
}

/** هل مركبة العامل تكفي للمهمة؟ */
export function canCarry(worker: Pick<User, 'worker'>, size: DeliverySize | undefined): boolean {
  return vehicleRank(worker.worker?.vehicleType) >= sizeRank(size);
}

/** عامل صالح لاستلام مهمة شركته: معتمد وفعّال ومركبته تكفي. */
export function isEligibleWorker(
  worker: User,
  d: Pick<Delivery, 'deliveryCompanyId' | 'requiredSize'>,
): boolean {
  return (
    worker.role === 'DeliveryWorker' &&
    worker.status === 'Approved' &&
    !!worker.worker?.active &&
    worker.worker.deliveryCompanyId === d.deliveryCompanyId &&
    canCarry(worker, d.requiredSize)
  );
}

/** خطوات التتبع للعميل بالترتيب. */
export const TRACKING_STEPS: readonly DeliveryStatus[] = [
  'Requested',
  'Accepted',
  'Assigned',
  'PickedUp',
  'OnTheWay',
  'Delivered',
];

/** يضيف حالة جديدة إلى سجل المهمة. */
export function appendHistory(
  d: Pick<Delivery, 'history'>,
  status: DeliveryStatus,
): Delivery['history'] {
  return [...(d.history ?? []), { status, at: nowIso() }];
}
