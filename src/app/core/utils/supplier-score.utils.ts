import { toLocalDateString } from './date.utils';
import { Booking, Delivery, Order, Product, Rental, Review, ServiceItem } from '../models';
import { BusinessStats, businessStats, KindedRequest, qualityScore } from './stats.utils';

/**
 * درجة المورّد كما يراها العميل (الميزة 29). الرقم نفسه الذي يراه المورّد في لوحته (qualityScore)،
 * مع تفصيل مكوّناته حتى يفهم العميل من أين جاء.
 */
export type SupplierLevel = 'new' | 'excellent' | 'good' | 'fair' | 'low';

export interface SupplierScore {
  /** 0–100. لا يُعرض للعميل حين level = 'new'. */
  score: number;
  level: SupplierLevel;
  /** رضا العملاء: متوسط التقييمات (0 بلا تقييمات). */
  ratingAvg: number;
  ratingCount: number;
  /** نسبة الإكمال من الطلبات التي حُسم أمرها. null = لا طلبات محسومة بعد. */
  completionRate: number | null;
  /** نسبة القبول: 1 − نسبة الرفض من كل الطلبات المستلمة. null = لا طلبات. */
  acceptanceRate: number | null;
  completed: number;
  totalReceived: number;
  /** التسليم في موعد بدء الإيجار. null = لا تسليمات تأجير بعد. */
  onTimeRate: number | null;
}

/**
 * أقل نشاط لعرض الدرجة: تقييم واحد على الأقل أو 3 طلبات محسومة.
 * دونه يظهر «مورّد جديد» بدل درجة لا تعبّر عن شيء (طلب مرفوض واحد لا يحكم على مورّد).
 */
export const MIN_DECIDED_REQUESTS = 3;

export const LEVEL_THRESHOLDS: { level: Exclude<SupplierLevel, 'new'>; min: number }[] = [
  { level: 'excellent', min: 85 },
  { level: 'good', min: 70 },
  { level: 'fair', min: 50 },
  { level: 'low', min: 0 },
];

/** الدرجة ومكوّناتها من إحصاءات الطلبات والتقييمات. */
export function supplierScore(
  stats: BusinessStats,
  ratingAvg: number,
  ratingCount: number,
  onTime: number | null = null,
): SupplierScore {
  const b = stats.byBucket;
  const decided = b.completed + b.rejected + b.cancelled + b.expired;
  const score = qualityScore({
    ratingAvg,
    ratingCount,
    completed: b.completed,
    rejected: b.rejected,
    cancelled: b.cancelled,
    expired: b.expired,
    totalReceived: stats.total,
    onTimeRate: onTime,
  });
  const isNew = ratingCount === 0 && decided < MIN_DECIDED_REQUESTS;
  return {
    score,
    level: isNew ? 'new' : LEVEL_THRESHOLDS.find((t) => score >= t.min)!.level,
    ratingAvg: ratingCount ? Math.round(ratingAvg * 10) / 10 : 0,
    ratingCount,
    completionRate: decided ? b.completed / decided : null,
    acceptanceRate: stats.total ? 1 - b.rejected / stats.total : null,
    completed: b.completed,
    totalReceived: stats.total,
    onTimeRate: onTime,
  };
}

/** نسبة تسليمات التأجير التي وصلت يوم بدء الإيجار أو قبله. الشراء بلا موعد متفق عليه فلا يُحسب. */
export function onTimeDeliveryRate(
  requests: KindedRequest[],
  deliveries: Delivery[],
): number | null {
  const due = new Map(
    requests.filter((x) => x.kind === 'rental').map((x) => [x.r.id, (x.r as Rental).startDate]),
  );
  let total = 0;
  let onTime = 0;
  for (const d of deliveries) {
    if (d.kind !== 'rental' || d.purpose !== 'delivery' || !d.deliveredAt) continue;
    const dates = d.requestIds.flatMap((id) => due.get(id) ?? []);
    if (!dates.length) continue;
    total++;
    // موعد التسليم المحلي، لا UTC.
    if (toLocalDateString(new Date(d.deliveredAt)) <= dates.sort()[0]) onTime++;
  }
  return total ? onTime / total : null;
}

/**
 * هل التقييم يخص هذا المورّد: تقييم ملفه التجاري، أو تقييم أحد عناصره من النوع الصحيح.
 * النوع ضروري: معرّفات المنتجات والخدمات والمستخدمين مجموعات منفصلة وقد تتكرر الأرقام بينها.
 */
export function isSupplierReview(
  rv: Pick<Review, 'targetType' | 'targetId'>,
  ownerId: string,
  itemType: 'product' | 'service',
  itemIds: Set<string>,
): boolean {
  return (
    (rv.targetType === 'business' && rv.targetId === ownerId) ||
    (rv.targetType === itemType && itemIds.has(rv.targetId))
  );
}

/** مالك الطلب: الشركة للشراء والتأجير، والمزوّد للحجز. */
export function requestOwner({ kind, r }: KindedRequest): string {
  return kind === 'booking' ? (r as Booking).providerId : (r as Order | Rental).companyId;
}

/**
 * درجات كل المورّدين دفعة واحدة (لقائمة الشركات).
 * التقييمات المحسوبة: تقييم الشركة نفسها وتقييمات عناصرها، كما في لوحة المورّد.
 */
export function supplierScores(
  ownerIds: Iterable<string>,
  requests: KindedRequest[],
  reviews: Review[],
  itemOwner: Map<string, string>,
  now: Date = new Date(),
  deliveries: Delivery[] = [],
): Map<string, SupplierScore> {
  const reqBy = new Map<string, KindedRequest[]>();
  for (const req of requests) {
    const id = requestOwner(req);
    reqBy.set(id, [...(reqBy.get(id) ?? []), req]);
  }
  const ratingsBy = new Map<string, number[]>();
  for (const rv of reviews) {
    const owner =
      rv.targetType === 'business'
        ? rv.targetId
        : rv.targetType === 'product' || rv.targetType === 'service'
          ? itemOwner.get(rv.targetId)
          : undefined;
    if (owner) ratingsBy.set(owner, [...(ratingsBy.get(owner) ?? []), rv.rating]);
  }
  const out = new Map<string, SupplierScore>();
  for (const id of ownerIds) {
    const ratings = ratingsBy.get(id) ?? [];
    const avg = ratings.length ? ratings.reduce((s, x) => s + x, 0) / ratings.length : 0;
    const own = reqBy.get(id) ?? [];
    const punctual = onTimeDeliveryRate(
      own,
      deliveries.filter((d) => d.ownerId === id),
    );
    out.set(id, supplierScore(businessStats(own, now), avg, ratings.length, punctual));
  }
  return out;
}

/** ترتيب «الأعلى درجة»: المقيَّمون أولاً حسب الدرجة، ثم الجدد. */
export function compareByScore(a: SupplierScore | undefined, b: SupplierScore | undefined): number {
  const rank = (s?: SupplierScore) => (!s || s.level === 'new' ? -1 : s.score);
  return rank(b) - rank(a) || (b?.ratingCount ?? 0) - (a?.ratingCount ?? 0);
}

/** عدد ما يعرضه كل مورّد: منتجات الشركة، وخدمات المزوّد. */
export interface ItemCount {
  products: number;
  services: number;
}

export interface SupplierDirectory {
  scores: Map<string, SupplierScore>;
  itemCounts: Map<string, ItemCount>;
}

export function itemCounts(
  products: Pick<Product, 'companyId'>[],
  services: Pick<ServiceItem, 'providerId'>[],
): Map<string, ItemCount> {
  const out = new Map<string, ItemCount>();
  const get = (id: string) => {
    if (!out.has(id)) out.set(id, { products: 0, services: 0 });
    return out.get(id)!;
  };
  for (const p of products) get(p.companyId).products++;
  for (const s of services) get(s.providerId).services++;
  return out;
}
