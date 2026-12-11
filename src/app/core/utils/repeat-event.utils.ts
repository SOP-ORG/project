import type { Product } from '../models';
import { recommendQuantity, refPrice } from './coach.utils';
import { topicWords } from './market-gaps.utils';
import { foldText } from './text.utils';

/** بند من مناسبة سابقة (من طلب في الحساب أو من فاتورة مرفوعة). */
export interface PastItem {
  productId?: string;
  name: string;
  quantity: number;
  kind: 'buy' | 'rent';
  /** سعر الوحدة القديم إن عُرف (للمقارنة ولاختيار بديل قريب السعر). */
  oldUnitPrice?: number;
}

export type RebuildStatus = 'same' | 'replaced' | 'short' | 'missing';

export interface RebuildRow {
  source: PastItem;
  product: Product | null;
  kind: 'buy' | 'rent';
  status: RebuildStatus;
  /** الكمية المطلوبة بعد التعديل على عدد الحضور الجديد. */
  wanted: number;
  /** الكمية التي ستُضاف (محدودة بالمتاح). */
  quantity: number;
  available: number;
}

/**
 * الكمية للمناسبة الجديدة مع المحافظة على تفضيل العميل السابق: البنود المرتبطة بعدد
 * الحضور (كراسي، طاولات، أطباق…) أو الكبيرة العدد تتغير بنفس النسبة، والبنود الثابتة
 * (شاشة، نظام صوت، منصة) تبقى كما هي.
 */
export function scaleQuantity(item: PastItem, oldGuests: number, newGuests: number): number {
  if (!oldGuests || !newGuests || oldGuests === newGuests) return item.quantity;
  const perGuest = recommendQuantity(item.name, 100) !== null;
  if (!perGuest && item.quantity < 5) return item.quantity;
  const scaled = (item.quantity * newGuests) / oldGuests;
  return Math.max(1, /طاول|table/i.test(item.name) ? Math.ceil(scaled) : Math.round(scaled));
}

function offers(p: Product, kind: 'buy' | 'rent'): boolean {
  return kind === 'buy' ? p.offerType !== 'rent' && !!p.salePrice : p.offerType !== 'sale';
}

/** أقرب بديل: نفس الفئة أو نفس كلمة النوع، يشارك كلمات التصميم، وقريب من السعر القديم. */
export function findReplacement(
  item: PastItem,
  original: Product | null,
  candidates: Product[],
): Product | null {
  const words = topicWords(original?.name ?? item.name);
  const head = words[0];
  const design = words.slice(1);
  const oldPrice = original ? refPrice(original)?.amount : item.oldUnitPrice;
  let best: { p: Product; score: number } | null = null;
  for (const p of candidates) {
    if (p.id === original?.id) continue;
    const text = foldText(`${p.name} ${(p.keywords ?? []).join(' ')}`);
    const sameType = head ? text.includes(head) : false;
    const sameCategory = !!original && p.categoryId === original.categoryId;
    if (!sameType && !sameCategory) continue;
    const shared = design.filter((w) => text.includes(w)).length;
    const price = refPrice(p)?.amount;
    const closeness = oldPrice && price ? 1 - Math.min(1, Math.abs(price - oldPrice) / oldPrice) : 0;
    const score = (sameType ? 6 : 0) + (sameCategory ? 3 : 0) + shared * 2 + closeness * 2 + p.ratingAvg / 5;
    if (!best || score > best.score) best = { p, score };
  }
  return best?.p ?? null;
}

/**
 * يعيد بناء طلب مناسبة سابقة لمناسبة جديدة: يحدّث الكميات حسب الحضور الجديد، ويستخدم
 * نفس المنتج إن كان ما زال متوفراً ويوصَل للمدينة الجديدة، وإلا أقرب بديل، ويحدد ما ينقص.
 * available(p, kind) و deliversTo(p) من الصفحة (بيانات الحجوزات وشركات التوصيل الحالية).
 */
export function rebuildOrder(
  items: PastItem[],
  oldGuests: number,
  newGuests: number,
  catalog: Product[],
  available: (p: Product, kind: 'buy' | 'rent') => number,
  deliversTo: (p: Product) => boolean,
): RebuildRow[] {
  const byId = new Map(catalog.map((p) => [p.id, p]));
  return items.map((item) => {
    const wanted = scaleQuantity(item, oldGuests, newGuests);
    const original = item.productId ? (byId.get(item.productId) ?? null) : null;
    const usable = (p: Product) => offers(p, item.kind) && deliversTo(p) && available(p, item.kind) > 0;

    // من فاتورة بلا معرّف: نبحث بالاسم، والأفضل يُعامل كأنه «نفس المنتج».
    const direct = original ?? (item.productId ? null : findReplacement(item, null, catalog.filter(usable)));
    let product = direct && usable(direct) ? direct : null;
    let status: RebuildStatus = product ? 'same' : 'missing';
    if (!product) {
      product = findReplacement(item, original, catalog.filter(usable));
      if (product) status = 'replaced';
    }
    if (!product) {
      return { source: item, product: null, kind: item.kind, status, wanted, quantity: 0, available: 0 };
    }
    // من فاتورة: المطابقة بالاسم «نفس الصنف» فقط إن تشاركا كلمة النوع.
    if (!item.productId && status === 'same') {
      const head = topicWords(item.name)[0];
      if (!head || !foldText(product.name).includes(head)) status = 'replaced';
    }
    const free = available(product, item.kind);
    const quantity = Math.min(wanted, free);
    return {
      source: item,
      product,
      kind: item.kind,
      status: quantity < wanted ? 'short' : status,
      wanted,
      quantity,
      available: free,
    };
  });
}

/** المدينة من نص حر («عمان - الصويفية»، «in Amman») ضمن قائمة المدن. */
export function matchCity(text: string, cities: readonly string[]): string | null {
  const t = foldText(text);
  const latin: Record<string, string> = {
    amman: 'عمّان',
    zarqa: 'الزرقاء',
    irbid: 'إربد',
    aqaba: 'العقبة',
    salt: 'السلط',
    madaba: 'مادبا',
    karak: 'الكرك',
    jerash: 'جرش',
    ajloun: 'عجلون',
    mafraq: 'المفرق',
    maan: 'معان',
    tafilah: 'الطفيلة',
  };
  for (const c of cities) if (t.includes(foldText(c).replace(/^ال/, ''))) return c;
  for (const [k, v] of Object.entries(latin)) if (t.includes(k) && cities.includes(v)) return v;
  return null;
}
