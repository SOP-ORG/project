import { Category, Product, Review, ServiceItem, User } from '../../../core/models';
import { isOutOfStock } from '../../../core/services/availability.service';
import { rentDisplay } from '../../../core/utils/rent-price.utils';
import { SupplierScore } from '../../../core/utils/supplier-score.utils';

/**
 * اختيار محتوى أقسام الرئيسية من البيانات الحية. دوال بلا حالة ومغطاة باختبارات.
 * [الدليل: الصفحة الرئيسية]
 */

const newestFirst = <T extends { createdAt: string }>(a: T, b: T) =>
  b.createdAt.localeCompare(a.createdAt);

export type HomeOfferKind = 'all' | 'sale' | 'rent';

/** Actual listings, not promotional discounts. Catalog already filters approved owners. */
export function featuredProductOffers(
  products: Product[],
  kind: HomeOfferKind = 'all',
  limit = 3,
): Product[] {
  const positive = (amount: number | undefined) =>
    typeof amount === 'number' && Number.isFinite(amount) && amount > 0;
  return products
    .filter((p) => {
      if (isOutOfStock(p) || !['sale', 'rent', 'both'].includes(p.offerType)) return false;
      const rent = rentDisplay(p);
      if (p.offerType !== 'rent' && !positive(p.salePrice)) return false;
      if (p.offerType !== 'sale' && !positive(rent?.amount)) return false;
      return kind === 'all' || p.offerType === kind || p.offerType === 'both';
    })
    .sort(
      (a, b) =>
        (kind === 'all' ? Number(b.offerType === 'both') - Number(a.offerType === 'both') : 0) ||
        newestFirst(a, b),
    )
    .slice(0, limit);
}

/** تصنيفات المعدات التي فيها منتجات، الأكثر منتجات أولاً. */
export function categoriesWithCounts(
  products: Pick<Product, 'categoryId'>[],
  categories: Category[],
  limit = 8,
): { category: Category; count: number }[] {
  const counts = new Map<string, number>();
  for (const p of products) counts.set(p.categoryId, (counts.get(p.categoryId) ?? 0) + 1);
  return categories
    .filter((c) => c.appliesTo === 'product' && counts.has(c.id))
    .map((category) => ({ category, count: counts.get(category.id)! }))
    .sort((a, b) => b.count - a.count)
    .slice(0, limit);
}

/** منتجات للبيع أو للإيجار: المتوفر أولاً، ثم الأحدث. */
export function productsFor(products: Product[], offer: 'sale' | 'rent', limit = 4): Product[] {
  return products
    .filter((p) => p.offerType === offer || p.offerType === 'both')
    .sort((a, b) => Number(isOutOfStock(a)) - Number(isOutOfStock(b)) || newestFirst(a, b))
    .slice(0, limit);
}

/** الأكثر طلباً: بالمبيعات والتقييمات (مقياس الشعبية نفسه في البحث). بلا نشاط = لا يظهر. */
export function mostRequested(products: Product[], limit = 4): Product[] {
  const pop = (p: Product) => (p.soldQuantity ?? 0) + (p.ratingCount ?? 0);
  return products
    .filter((p) => pop(p) > 0)
    .sort((a, b) => pop(b) - pop(a) || (b.ratingAvg ?? 0) - (a.ratingAvg ?? 0))
    .slice(0, limit);
}

/** الأعلى تقييماً من الخدمات، والأحدث للتعادل (الخدمة بلا تقييم تأتي بعد المقيَّمة). */
export function topServices(services: ServiceItem[], limit = 4): ServiceItem[] {
  return [...services]
    .sort(
      (a, b) =>
        Number((b.ratingCount ?? 0) > 0) - Number((a.ratingCount ?? 0) > 0) ||
        (b.ratingAvg ?? 0) - (a.ratingAvg ?? 0) ||
        newestFirst(a, b),
    )
    .slice(0, limit);
}

/** الشركات المميزة: الأعلى درجة من المقيَّمين فقط (المورّد الجديد لا يُعرض كمميز). */
export function featuredSuppliers(
  owners: User[],
  scores: Map<string, SupplierScore>,
  limit = 4,
): { owner: User; score: SupplierScore }[] {
  return owners
    .filter((o) => o.business?.name)
    .map((owner) => ({ owner, score: scores.get(owner.id) }))
    .filter((x): x is { owner: User; score: SupplierScore } => !!x.score && x.score.level !== 'new')
    .sort((a, b) => b.score.score - a.score.score || b.score.ratingCount - a.score.ratingCount)
    .slice(0, limit);
}

/**
 * آراء العملاء: تقييمات 4 نجوم فأكثر فيها تعليق، الأحدث أولاً، رأي واحد لكل عميل،
 * وعلى عنصر ما زال معروضاً (له اسم).
 */
export function featuredReviews(
  reviews: Review[],
  nameOf: (r: Review) => string | undefined,
  limit = 3,
): { review: Review; name: string }[] {
  const seen = new Set<string>();
  const out: { review: Review; name: string }[] = [];
  for (const review of [...reviews].sort(newestFirst)) {
    if (review.rating < 4 || !review.comment?.trim() || seen.has(review.customerId)) continue;
    const name = nameOf(review);
    if (!name) continue;
    seen.add(review.customerId);
    out.push({ review, name });
    if (out.length === limit) break;
  }
  return out;
}
