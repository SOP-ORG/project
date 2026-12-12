import { Category, Order, Product, Rental } from '../models';
import { availableForPeriod, availableForSale } from '../services/availability.service';
import { addDays, daysInclusive, todayLocal } from './date.utils';
import { exactMatchIds, inferCategoryIds, rankProducts } from './ai-shopping.utils';
import { rentDailyRate } from './rent-price.utils';

/**
 * مساعد التوفّر (الميزة 8): النموذج يفهم الطلب فقط (ماذا، كم، متى، شراء أم إيجار).
 * التوفّر الفعلي يُحسب بنفس دوال النظام (availableForPeriod / availableForSale) على بيانات
 * الطلبات والإيجارات الحقيقية، والتقسيم بين الشركات والبدائل يقرّرهما الكود.
 */

export const MAX_AVAIL_QUANTITY = 5000;
export const MAX_AVAIL_DAYS = 365;
/** أبعد إزاحة للبحث عن تاريخ بديل (أيام). */
export const MAX_DATE_SHIFT = 21;

export type AvailMode = 'buy' | 'rent';

export interface AvailabilityRequest {
  keywords: string[];
  categoryIds: string[];
  mode: AvailMode;
  quantity: number;
  /** للإيجار فقط. */
  start: string | null;
  end: string | null;
}

/** رد النموذج الخام (كل حقل قد يكون أي شيء). */
export interface RawAvailability {
  keywords?: unknown;
  categoryIds?: unknown;
  mode?: unknown;
  quantity?: unknown;
  start?: unknown;
  end?: unknown;
}

/**
 * Relative dates are business facts, so resolve the common explicit phrases in code instead of
 * trusting a small model to count from today. Keep a multi-day duration returned by the model.
 */
export function resolveAvailabilityRelativeDate(
  request: AvailabilityRequest,
  text: string,
  today: string,
): AvailabilityRequest {
  if (request.mode !== 'rent') return request;
  const value = text.normalize('NFKC');
  let shift: number | null = null;
  if (/day\s+after\s+tomorrow|بعد\s+(?:بكر[ةا]|غد(?:ا|اً)?)/iu.test(value)) shift = 2;
  else if (/tomorrow|بكر[ةا]|غد(?:ا|اً)?/iu.test(value)) shift = 1;
  else if (/today|اليوم/iu.test(value)) shift = 0;
  if (shift == null) return request;

  const duration =
    request.start && request.end ? Math.max(1, daysInclusive(request.start, request.end)) : 1;
  const start = addDays(today, shift);
  return { ...request, start, end: addDays(start, duration - 1) };
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function validDate(v: unknown): string | null {
  if (typeof v !== 'string' || !DATE.test(v)) return null;
  const d = new Date(`${v}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v ? null : v;
}

/** ينظّف رد النموذج. التواريخ الماضية أو المعكوسة تُهمَل فيُطلب من العميل تحديدها. */
export function normalizeAvailabilityRequest(
  raw: RawAvailability | null | undefined,
  categories: Pick<Category, 'id' | 'nameAr' | 'nameEn'>[],
  today: string = todayLocal(),
): AvailabilityRequest {
  const keywords = [
    ...new Set(
      (Array.isArray(raw?.keywords) ? raw.keywords : [])
        .map((k) => String(k).trim().toLowerCase())
        .filter((k) => k.length > 1 && !/\d/.test(k)),
    ),
  ].slice(0, 8);
  const valid = new Set(categories.map((c) => c.id));
  const picked = [
    ...new Set((Array.isArray(raw?.categoryIds) ? raw.categoryIds : []).map(String)),
  ].filter((id) => valid.has(id));
  const qty = Math.round(Number(raw?.quantity));
  let start = validDate(raw?.start);
  let end = validDate(raw?.end);
  if (start && start < today) start = null;
  if (start && end && end < start) end = start;
  if (end && !start) end = null;
  if (start && end && daysInclusive(start, end) > MAX_AVAIL_DAYS)
    end = addDays(start, MAX_AVAIL_DAYS - 1);
  return {
    keywords,
    categoryIds: picked.length ? picked : inferCategoryIds(keywords, categories),
    mode: raw?.mode === 'rent' ? 'rent' : 'buy',
    quantity: Number.isFinite(qty) && qty >= 1 ? Math.min(qty, MAX_AVAIL_QUANTITY) : 1,
    start,
    end: start ? (end ?? start) : null,
  };
}

/** ما ينقص الطلب ليُفحص: الإيجار يحتاج تاريخ بداية. */
export function missingFields(r: AvailabilityRequest): 'dates' | 'what' | null {
  if (!r.keywords.length && !r.categoryIds.length) return 'what';
  if (r.mode === 'rent' && !r.start) return 'dates';
  return null;
}

export interface OfferAvailability {
  product: Product;
  available: number;
  /** يطابق مواصفات الطلب كلها؛ false = بديل من النوع نفسه بمواصفات أخرى. */
  exact?: boolean;
}

export interface Allocation {
  product: Product;
  take: number;
}

export type AvailabilityStatus = 'full' | 'split' | 'partial' | 'none' | 'noMatch';

export interface AvailabilityPlan {
  status: AvailabilityStatus;
  /** كل العروض المطابقة مع المتاح منها، الأكثر توفراً أولاً. */
  offers: OfferAvailability[];
  /** عروض تكفي وحدها (الأرخص أولاً). */
  singles: OfferAvailability[];
  /** تقسيم الكمية بين عدة شركات حين لا يكفي عرض واحد. */
  split: Allocation[];
  /** مجموع المتاح عبر كل العروض. */
  totalAvailable: number;
  /** أقرب تاريخ بديل (إيجار) فيه عرض واحد يكفي. */
  alternativeStart: string | null;
}

function priceOf(p: Product, mode: AvailMode): number {
  return (mode === 'rent' ? rentDailyRate(p) : p.salePrice) ?? Number.POSITIVE_INFINITY;
}

function availableOf(
  p: Product,
  req: AvailabilityRequest,
  rentals: Rental[],
  orders: Order[],
  start: string | null,
  end: string | null,
  now: Date,
): number {
  if (req.mode === 'buy') return availableForSale(p, rentals, orders, { now });
  return availableForPeriod(
    p,
    rentals,
    orders,
    start ?? todayLocal(now),
    end ?? start ?? todayLocal(now),
    {
      now,
    },
  );
}

function offersFor(
  candidates: Product[],
  req: AvailabilityRequest,
  rentals: Rental[],
  orders: Order[],
  start: string | null,
  end: string | null,
  now: Date,
): OfferAvailability[] {
  return candidates
    .map((product) => ({
      product,
      available: availableOf(product, req, rentals, orders, start, end, now),
    }))
    .sort(
      (a, b) =>
        b.available - a.available || priceOf(a.product, req.mode) - priceOf(b.product, req.mode),
    );
}

/** الأرخص أولاً من الأقل سعراً حتى تُغطّى الكمية. */
export function splitAcross(
  offers: OfferAvailability[],
  quantity: number,
  mode: AvailMode,
): Allocation[] {
  const usable = offers
    .filter((o) => o.available > 0)
    .sort(
      (a, b) => priceOf(a.product, mode) - priceOf(b.product, mode) || b.available - a.available,
    );
  const out: Allocation[] = [];
  let left = quantity;
  for (const o of usable) {
    if (left <= 0) break;
    const take = Math.min(o.available, left);
    out.push({ product: o.product, take });
    left -= take;
  }
  return left > 0 ? [] : out;
}

export function planAvailability(
  products: Product[],
  rentals: Rental[],
  orders: Order[],
  req: AvailabilityRequest,
  now: Date = new Date(),
): AvailabilityPlan {
  const intent = {
    reply: '',
    categoryIds: req.categoryIds,
    keywords: req.keywords,
    maxPrice: null,
    offer: req.mode === 'rent' ? ('rent' as const) : ('sale' as const),
    quantity: null,
  };
  // الاسم/التصنيف يحدّدان المرشّحين، وليس الكمية (الكمية هي موضوع الفحص نفسه)
  // ما يطابق نصاً أولى: «كراسي» لا تعرض طاولة من نفس التصنيف.
  const candidates = rankProducts(products, intent, 50, true);
  const empty: AvailabilityPlan = {
    status: 'noMatch',
    offers: [],
    singles: [],
    split: [],
    totalAvailable: 0,
    alternativeStart: null,
  };
  if (!candidates.length) return empty;

  // المطابق لوصف العميل أولاً، ثم ما يكفي الكمية، ثم الأرخص: الترتيب المعلن في الصفحة.
  const exact = exactMatchIds(candidates, req.keywords);
  const order = (a: OfferAvailability, b: OfferAvailability) =>
    Number(!!b.exact) - Number(!!a.exact) ||
    Number(b.available >= req.quantity) - Number(a.available >= req.quantity) ||
    priceOf(a.product, req.mode) - priceOf(b.product, req.mode);
  const offers = offersFor(candidates, req, rentals, orders, req.start, req.end, now)
    .map((o) => ({ ...o, exact: exact.has(o.product.id) }))
    .sort(order);
  const singles = offers.filter((o) => o.available >= req.quantity).sort(order);
  const totalAvailable = offers.reduce((s, o) => s + o.available, 0);
  const base = { offers, singles, totalAvailable };

  if (singles.length) return { ...base, status: 'full', split: [], alternativeStart: null };
  const split = splitAcross(offers, req.quantity, req.mode);
  if (split.length) return { ...base, status: 'split', split, alternativeStart: null };

  let alternativeStart: string | null = null;
  if (req.mode === 'rent' && req.start && req.end) {
    const length = daysInclusive(req.start, req.end);
    for (let shift = 1; shift <= MAX_DATE_SHIFT && !alternativeStart; shift++) {
      const s = addDays(req.start, shift);
      const e = addDays(s, length - 1);
      const shifted = offersFor(candidates, req, rentals, orders, s, e, now);
      if (shifted.some((o) => o.available >= req.quantity)) alternativeStart = s;
    }
  }
  return {
    ...base,
    status: totalAvailable > 0 ? 'partial' : 'none',
    split: [],
    alternativeStart,
  };
}
