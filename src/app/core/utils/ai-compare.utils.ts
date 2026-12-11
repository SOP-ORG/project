import { Order, Product, Rental, User } from '../models';
import { availableForPeriod } from '../services/availability.service';
import { calculateRentalCost, pricingSnapshotOf } from '../services/pricing.service';
import { addDays, todayLocal } from './date.utils';
import { deliveryQuote, JORDAN_CITIES } from './delivery.utils';
import { roundMoney } from './money.utils';
import { canRent } from './rent-price.utils';

/**
 * مقارنة العروض (الميزة 4): الأرقام والترتيب والأسباب كلها من الكود، والنموذج يفهم معيار
 * العميل فقط (الأولوية والكمية والمدة). لا يكتب الأسباب، فلا يخترع معلومات.
 */

export type CompareMode = 'buy' | 'rent';
export type CompareFocus = 'balanced' | 'price' | 'rating' | 'availability' | 'deposit';

export const COMPARE_FOCUSES: CompareFocus[] = [
  'balanced',
  'price',
  'rating',
  'availability',
  'deposit',
];
export const MAX_COMPARE = 4;
export const MAX_COMPARE_QUANTITY = 5000;
export const MAX_COMPARE_DAYS = 365;

export interface CompareCriteria {
  mode: CompareMode;
  quantity: number;
  days: number;
  focus: CompareFocus;
  /** مدينة التوصيل، أو فارغة: عندها لا يدخل رسم التوصيل في التكلفة. */
  city: string;
  /** أول يوم إيجار، أو فارغ: عندها يُعرض المخزون الحالي لا المتاح في الفترة. */
  startDate: string;
}

export const DEFAULT_CRITERIA: CompareCriteria = {
  mode: 'buy',
  quantity: 1,
  days: 1,
  focus: 'balanced',
  city: '',
  startDate: '',
};

/** نظّف معيار العميل القادم من النموذج أو من الحقول. */
export function normalizeCriteria(
  raw: Partial<Record<keyof CompareCriteria, unknown>> | null | undefined,
  base: CompareCriteria = DEFAULT_CRITERIA,
): CompareCriteria {
  const int = (v: unknown, min: number, max: number, fallback: number): number => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) && n >= min ? Math.min(n, max) : fallback;
  };
  return {
    mode: raw?.mode === 'rent' ? 'rent' : raw?.mode === 'buy' ? 'buy' : base.mode,
    quantity: int(raw?.quantity, 1, MAX_COMPARE_QUANTITY, base.quantity),
    days: int(raw?.days, 1, MAX_COMPARE_DAYS, base.days),
    focus: COMPARE_FOCUSES.includes(raw?.focus as CompareFocus)
      ? (raw?.focus as CompareFocus)
      : base.focus,
    city:
      raw?.city === '' || JORDAN_CITIES.includes(raw?.city as string)
        ? String(raw?.city)
        : base.city,
    startDate:
      raw?.startDate === ''
        ? ''
        : /^\d{4}-\d{2}-\d{2}$/.test(String(raw?.startDate)) &&
            String(raw?.startDate) >= todayLocal()
          ? String(raw?.startDate)
          : base.startDate,
  };
}

export type ReasonCode = 'cheapest' | 'topRated' | 'inStock' | 'mostStock' | 'lowestDeposit';

export interface CompareRow {
  product: Product;
  /** هل يدعم هذا العرض الوضع المطلوب (شراء/إيجار)؟ */
  comparable: boolean;
  /** تكلفة الوحدات المطلوبة (شراء، أو إيجار للمدة بدون التأمين). */
  cost: number | null;
  /** التأمين للوحدات المطلوبة (للإيجار فقط). */
  deposit: number;
  stock: number;
  enough: boolean;
  setupFee: number;
  /** رسم التوصيل للمدينة المختارة، أو null إن لم تُختر مدينة أو لا تُخدم. */
  deliveryFee: number | null;
  deliverable: boolean;
  /** فترة الإيجار المطلوبة خارج فترة إتاحة المنتج. */
  outOfPeriod: boolean;
  /** التكلفة المرتَّبة: الوحدات + التركيب + التوصيل (بدون التأمين المسترد). */
  total: number | null;
  score: number;
  rank: number | null;
  reasons: ReasonCode[];
}

export interface Comparison {
  rows: CompareRow[];
  best: CompareRow | null;
}

const WEIGHTS: Record<
  CompareFocus,
  { cost: number; rating: number; stock: number; deposit: number }
> = {
  balanced: { cost: 0.35, rating: 0.3, stock: 0.25, deposit: 0.1 },
  price: { cost: 0.6, rating: 0.15, stock: 0.15, deposit: 0.1 },
  rating: { cost: 0.2, rating: 0.5, stock: 0.2, deposit: 0.1 },
  availability: { cost: 0.2, rating: 0.15, stock: 0.55, deposit: 0.1 },
  deposit: { cost: 0.3, rating: 0.1, stock: 0.1, deposit: 0.5 },
};

export function stockOf(p: Product): number {
  return Math.max(0, p.totalQuantity - p.soldQuantity);
}

function costOf(p: Product, c: CompareCriteria): number | null {
  if (c.mode === 'buy') {
    return p.offerType !== 'rent' && p.salePrice ? roundMoney(p.salePrice * c.quantity) : null;
  }
  if (!canRent(p)) return null;
  const end = new Date(Date.UTC(2000, 0, c.days)).toISOString().slice(0, 10);
  return calculateRentalCost(pricingSnapshotOf(p), '2000-01-01', end, c.quantity).rentalCost;
}

/** أقل قيمة موجبة في القائمة، أو null. */
function minOf(values: (number | null)[]): number | null {
  const v = values.filter((x): x is number => x !== null);
  return v.length ? Math.min(...v) : null;
}

/** بيانات من MockAPI تلزم لرسم التوصيل ولتوفر الفترة. */
export interface CompareContext {
  companies?: User[];
  rentals?: Rental[];
  orders?: Order[];
}

export function compareProducts(
  products: Product[],
  criteria: CompareCriteria,
  context: CompareContext = {},
): Comparison {
  const w = WEIGHTS[criteria.focus];
  const base = products.map((product) => {
    const cost = costOf(product, criteria);
    const deposit = criteria.mode === 'rent' ? roundMoney(product.deposit * criteria.quantity) : 0;
    const { rentals, orders, companies } = context;
    const stock =
      criteria.mode === 'rent' && criteria.startDate && rentals && orders
        ? availableForPeriod(
            product,
            rentals,
            orders,
            criteria.startDate,
            addDays(criteria.startDate, criteria.days - 1),
          )
        : stockOf(product);
    const outOfPeriod =
      criteria.mode === 'rent' &&
      !!criteria.startDate &&
      ((!!product.availableFrom && criteria.startDate < product.availableFrom) ||
        (!!product.availableTo &&
          addDays(criteria.startDate, criteria.days - 1) > product.availableTo));
    const quote =
      criteria.city && companies
        ? deliveryQuote(companies, product.deliveryCompanyIds ?? [], criteria.city)
        : undefined;
    const deliveryFee = quote?.fee ?? null;
    const setupFee = roundMoney((product.setupFee ?? 0) * criteria.quantity);
    return {
      product,
      cost,
      deposit,
      stock,
      enough: stock >= criteria.quantity,
      setupFee,
      deliveryFee,
      deliverable: quote !== null,
      outOfPeriod,
      total: cost === null ? null : roundMoney(cost + setupFee + (deliveryFee ?? 0)),
    };
  });
  const comparable = base.filter((r) => r.cost !== null);
  const minCost = minOf(comparable.map((r) => r.total));
  const minDeposit = minOf(comparable.map((r) => r.deposit));
  const maxRating = Math.max(0, ...comparable.map((r) => r.product.ratingAvg));
  const maxStock = Math.max(0, ...comparable.map((r) => r.stock));

  const rows: CompareRow[] = base.map((r) => {
    if (r.cost === null) {
      return { ...r, comparable: false, score: 0, rank: null, reasons: [] };
    }
    const total = r.total ?? r.cost;
    const costScore = total > 0 && minCost !== null ? minCost / total : 1;
    const ratingScore = r.product.ratingAvg / 5;
    const stockScore = r.enough ? 1 : Math.min(1, r.stock / criteria.quantity);
    const depositScore = r.deposit > 0 && minDeposit !== null ? minDeposit / r.deposit : 1;
    const score = Math.round(
      (costScore * w.cost +
        ratingScore * w.rating +
        stockScore * w.stock +
        depositScore * w.deposit) *
        100,
    );
    // سبب «الأفضل في كذا» لا يظهر إلا عند وجود فرق فعلي مع عرض آخر (لا عند التعادل).
    const beats = (better: (o: (typeof comparable)[number]) => boolean) =>
      comparable.some((o) => o !== r && better(o));
    const reasons: ReasonCode[] = [];
    if (r.deliverable && total === minCost && beats((o) => (o.total ?? 0) > total))
      reasons.push('cheapest');
    if (
      r.product.ratingAvg > 0 &&
      r.product.ratingAvg === maxRating &&
      beats((o) => o.product.ratingAvg < r.product.ratingAvg)
    ) {
      reasons.push('topRated');
    }
    if (r.enough) reasons.push('inStock');
    if (r.enough && r.stock === maxStock && beats((o) => o.stock < r.stock))
      reasons.push('mostStock');
    if (
      criteria.mode === 'rent' &&
      r.deposit > 0 &&
      r.deposit === minDeposit &&
      beats((o) => o.deposit > r.deposit)
    ) {
      reasons.push('lowestDeposit');
    }
    return { ...r, comparable: true, score, rank: null, reasons };
  });

  // الأفضل أولاً؛ عند التعادل الأرخص ثم الأعلى تقييماً. غير القابلة للمقارنة في النهاية.
  const sorted = [...rows].sort((a, b) => {
    if (a.comparable !== b.comparable) return a.comparable ? -1 : 1;
    return (
      b.score - a.score ||
      (a.total ?? 0) - (b.total ?? 0) ||
      b.product.ratingAvg - a.product.ratingAvg
    );
  });
  sorted.forEach((r, i) => (r.rank = r.comparable ? i + 1 : null));
  const best =
    sorted.find((r) => r.comparable && r.enough && r.deliverable) ??
    sorted.find((r) => r.comparable && r.deliverable) ??
    sorted.find((r) => r.comparable) ??
    null;
  return { rows: sorted, best };
}
