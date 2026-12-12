import { Product } from '../models';
import { isOutOfStock } from '../services/availability.service';
import { displayPrice } from './product-filter.utils';

/** كلمات المنتج للمقارنة: الكلمات المفتاحية + كلمات الاسم (3 أحرف فأكثر)، بأحرف صغيرة. */
function wordsOf(p: Product): Set<string> {
  const words = [...(p.keywords ?? []), ...p.name.split(/[\s,،/\-()]+/)]
    .map((w) => w.trim().toLowerCase())
    .filter((w) => w.length >= 3);
  return new Set(words);
}

/**
 * درجة التشابه مع المنتج المعروض. 0 = غير مشابه (لا يُعرض).
 * التصنيف نفسه هو الأساس، ثم الكلمات المشتركة ونوع العرض وقرب السعر والتقييم.
 */
export function similarityScore(target: Product, p: Product): number {
  const sameCategory = p.categoryId === target.categoryId;
  const tw = wordsOf(target);
  const shared = [...wordsOf(p)].filter((w) => tw.has(w)).length;
  if (!sameCategory && shared === 0) return 0;

  let score = sameCategory ? 10 : 0;
  score += Math.min(shared, 3) * 3;
  // نوع العرض متوافق (بيع/تأجير/الاثنان) يعني أن العميل يستطيع استبداله فعلاً.
  const offers = (x: Product) => (x.offerType === 'both' ? ['sale', 'rent'] : [x.offerType]);
  if (offers(p).some((o) => offers(target).includes(o))) score += 2;
  // قرب السعر: حتى 3 نقاط عند التساوي، وتنقص كلما ابتعد (نسبة الفرق).
  const a = displayPrice(target);
  const b = displayPrice(p);
  if (Number.isFinite(a) && Number.isFinite(b) && a > 0 && b > 0) {
    const ratio = Math.min(a, b) / Math.max(a, b);
    score += ratio * 3;
  }
  score += ((p.ratingAvg ?? 0) / 5) * 1.5;
  return score;
}

/**
 * أكثر المنتجات تشابهاً، دون المنتج نفسه. المتوفر قبل النافد دائماً (البديل يجب أن يُشترى)،
 * ثم الأعلى تشابهاً، ثم الأعلى تقييماً، ثم الأحدث.
 */
export function similarProducts(target: Product, all: Product[], limit = 4): Product[] {
  return all
    .filter((p) => p.id !== target.id)
    .map((p) => ({ p, s: similarityScore(target, p) }))
    .filter((x) => x.s > 0)
    .sort(
      (x, y) =>
        Number(isOutOfStock(x.p)) - Number(isOutOfStock(y.p)) ||
        y.s - x.s ||
        (y.p.ratingAvg ?? 0) - (x.p.ratingAvg ?? 0) ||
        (y.p.createdAt ?? '').localeCompare(x.p.createdAt ?? ''),
    )
    .slice(0, limit)
    .map((x) => x.p);
}
