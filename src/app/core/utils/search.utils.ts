import { normalizeCity } from './delivery.utils';

/** نوع نتيجة البحث المتقدم. */
export type SearchKind = 'product' | 'service' | 'venue' | 'catering' | 'company';
export type SearchSort = 'relevance' | 'priceAsc' | 'priceDesc' | 'rating' | 'popularity';

/** نتيجة موحّدة (منتج، خدمة، قاعة، تموين، شركة) ليعمل عليها الفلتر والترتيب. */
export interface SearchHit {
  kind: SearchKind;
  id: string;
  /** النصوص التي يُبحث فيها (الاسم أولاً). */
  texts: string[];
  /** أقل سعر ظاهر بالدينار؛ null للشركات. */
  price: number | null;
  rating: number;
  ratingCount: number;
  /** الشعبية: عدد التقييمات + الوحدات المباعة (لا يوجد عدّاد طلبات في البيانات). */
  popularity: number;
  /** مدن ترتبط بها النتيجة: مدينة الشركة + المناطق المخدومة. */
  cities: string[];
  createdAt: string;
}

export interface SearchFilters {
  text: string;
  /** أنواع مختارة؛ فارغ = الكل. */
  kinds: SearchKind[];
  minPrice: number | null;
  maxPrice: number | null;
  minRating: number;
  city: string;
}

/** درجة تطابق النص: 0 = لا تطابق. الاسم أعلى من الوصف، وبداية الاسم أعلى من وسطه. */
export function textScore(text: string, texts: string[]): number {
  const q = text.trim().toLowerCase();
  if (!q) return 1;
  const [name = '', ...rest] = texts.map((t) => (t ?? '').toLowerCase());
  if (name === q) return 4;
  if (name.startsWith(q)) return 3;
  if (name.includes(q)) return 2;
  return rest.some((t) => t.includes(q)) ? 1 : 0;
}

export function matchesSearch(h: SearchHit, f: SearchFilters): boolean {
  if (f.kinds.length && !f.kinds.includes(h.kind)) return false;
  if (textScore(f.text, h.texts) === 0) return false;
  // فلاتر السعر لا تنطبق على الشركات (لا سعر لها)، فتُستبعد عند استخدامها.
  if (f.minPrice != null && !(h.price != null && h.price >= f.minPrice)) return false;
  if (f.maxPrice != null && !(h.price != null && h.price <= f.maxPrice)) return false;
  if (f.minRating > 0 && h.rating < f.minRating) return false;
  if (f.city) {
    const want = normalizeCity(f.city);
    if (!h.cities.some((c) => normalizeCity(c) === want)) return false;
  }
  return true;
}

/** يفلتر ثم يرتب. التعادل يُكسر بالأحدث ثم بالاسم ليبقى الترتيب ثابتاً. */
export function searchHits(hits: SearchHit[], f: SearchFilters, sort: SearchSort): SearchHit[] {
  const scored = hits
    .filter((h) => matchesSearch(h, f))
    .map((h) => ({ h, score: textScore(f.text, h.texts) }));
  const price = (h: SearchHit, dir: 1 | -1) => (h.price == null ? Infinity : dir * h.price);
  const by: Record<SearchSort, (a: (typeof scored)[0], b: (typeof scored)[0]) => number> = {
    relevance: (a, b) => b.score - a.score || b.h.rating - a.h.rating,
    priceAsc: (a, b) => price(a.h, 1) - price(b.h, 1),
    priceDesc: (a, b) => price(a.h, -1) - price(b.h, -1),
    rating: (a, b) => b.h.rating - a.h.rating || b.h.ratingCount - a.h.ratingCount,
    popularity: (a, b) => b.h.popularity - a.h.popularity || b.h.rating - a.h.rating,
  };
  return scored
    .sort(
      (a, b) =>
        by[sort](a, b) ||
        b.h.createdAt.localeCompare(a.h.createdAt) ||
        (a.h.texts[0] ?? '').localeCompare(b.h.texts[0] ?? ''),
    )
    .map((x) => x.h);
}

/** متوسط تقييم مرجّح بعدد التقييمات (لتقييم الشركة من عناصرها). */
export function weightedRating(items: { ratingAvg: number; ratingCount: number }[]): {
  rating: number;
  count: number;
} {
  const count = items.reduce((s, i) => s + (i.ratingCount ?? 0), 0);
  if (!count) return { rating: 0, count: 0 };
  const sum = items.reduce((s, i) => s + (i.ratingAvg ?? 0) * (i.ratingCount ?? 0), 0);
  return { rating: Math.round((sum / count) * 10) / 10, count };
}
