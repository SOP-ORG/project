import type { Product } from '../models';
import { tableCapacity } from './cart-insights.utils';
import { topicWords } from './market-gaps.utils';
import { foldText } from './text.utils';

/** سطر فرق بين منتجين: مفتاح ترجمة وقيم. */
export interface DiffLine {
  key: string;
  params: Record<string, string | number>;
}

/** السعر الذي يقارَن به: الإيجار اليومي إن وُجد، وإلا سعر الشراء. */
export function refPrice(p: Product): { amount: number; per: 'day' | 'unit' } | null {
  const day = p.dailyPrice ?? (p.weeklyPrice ? p.weeklyPrice / 7 : p.monthlyPrice ? p.monthlyPrice / 30 : undefined);
  if (p.offerType !== 'sale' && day) return { amount: Math.round(day * 100) / 100, per: 'day' };
  if (p.salePrice) return { amount: p.salePrice, per: 'unit' };
  return null;
}

function stock(p: Product): number {
  return Math.max(0, p.totalQuantity - (p.soldQuantity ?? 0));
}

const CONDITION_RANK: Record<Product['condition'], number> = { New: 4, Excellent: 3, Good: 2, Fair: 1 };

/**
 * الفروق المؤثرة على المناسبة فقط (لا كل المواصفات): السعر، التقييم، الحالة، التأمين،
 * التركيب، الكمية المتاحة، وسعة الطاولة إن وُجدت. ثم خلاصة: متى تختار كل واحد.
 */
export function compareProducts(a: Product, b: Product): { lines: DiffLine[]; pickA: string[]; pickB: string[] } {
  const lines: DiffLine[] = [];
  const pickA: string[] = [];
  const pickB: string[] = [];
  const pa = refPrice(a);
  const pb = refPrice(b);
  if (pa && pb && pa.per === pb.per && pa.amount !== pb.amount) {
    const cheaper = pa.amount < pb.amount ? a : b;
    const diff = Math.abs(pa.amount - pb.amount);
    const pct = Math.round((diff / Math.max(pa.amount, pb.amount)) * 100);
    lines.push({
      key: `coach.diff.price_${pa.per}`,
      params: { cheap: cheaper.name, diff: Math.round(diff * 100) / 100, pct },
    });
    (cheaper === a ? pickA : pickB).push('price');
  }
  if (a.ratingCount + b.ratingCount > 0 && Math.abs(a.ratingAvg - b.ratingAvg) >= 0.3) {
    const better = a.ratingAvg > b.ratingAvg ? a : b;
    lines.push({
      key: 'coach.diff.rating',
      params: {
        best: better.name,
        r1: a.ratingAvg.toFixed(1),
        n1: a.ratingCount,
        r2: b.ratingAvg.toFixed(1),
        n2: b.ratingCount,
        a: a.name,
        b: b.name,
      },
    });
    (better === a ? pickA : pickB).push('rating');
  }
  if (CONDITION_RANK[a.condition] !== CONDITION_RANK[b.condition]) {
    const better = CONDITION_RANK[a.condition] > CONDITION_RANK[b.condition] ? a : b;
    lines.push({
      key: 'coach.diff.condition',
      params: { best: better.name, a: `condition.${a.condition}`, b: `condition.${b.condition}` },
    });
    (better === a ? pickA : pickB).push('condition');
  }
  if (a.deposit !== b.deposit && a.offerType !== 'sale' && b.offerType !== 'sale') {
    const lower = a.deposit < b.deposit ? a : b;
    lines.push({ key: 'coach.diff.deposit', params: { low: lower.name, d1: a.deposit, d2: b.deposit } });
  }
  if ((a.setupFee ?? 0) !== (b.setupFee ?? 0)) {
    const lower = (a.setupFee ?? 0) < (b.setupFee ?? 0) ? a : b;
    lines.push({ key: 'coach.diff.setup', params: { low: lower.name, s1: a.setupFee ?? 0, s2: b.setupFee ?? 0 } });
  }
  const sa = stock(a);
  const sb = stock(b);
  if (Math.min(sa, sb) < 50 && sa !== sb) {
    const more = sa > sb ? a : b;
    lines.push({ key: 'coach.diff.stock', params: { more: more.name, s1: sa, s2: sb } });
    (more === a ? pickA : pickB).push('stock');
  }
  const ca = /طاول|table/i.test(a.name) ? tableCapacity(a.name) : 0;
  const cb = /طاول|table/i.test(b.name) ? tableCapacity(b.name) : 0;
  if (ca && cb && ca !== cb) {
    lines.push({ key: 'coach.diff.capacity', params: { a: a.name, b: b.name, c1: ca, c2: cb } });
  }
  return { lines, pickA, pickB };
}

/** كلمات «التصميم» في اسم المنتج: كل ما عدا كلمة النوع الأولى (لون، خامة، شكل…). */
export function designWords(name: string): string[] {
  return topicWords(name).slice(1);
}

/**
 * بديل أرخص يحافظ على التصميم: نفس الفئة، سعر أقل بـ15% على الأقل، يشارك كلمة النوع،
 * ويفضَّل من يشارك كلمات التصميم (اللون/الخامة/الشكل) ثم الأعلى تقييماً.
 */
export function cheaperAlternative(removed: Product, catalog: Product[]): Product | null {
  const price = refPrice(removed);
  if (!price) return null;
  const head = topicWords(removed.name)[0];
  const design = designWords(removed.name);
  const scored = catalog
    .filter((p) => p.id !== removed.id && p.categoryId === removed.categoryId)
    .map((p) => {
      const rp = refPrice(p);
      if (!rp || rp.per !== price.per || rp.amount > price.amount * 0.85) return null;
      const text = foldText(`${p.name} ${(p.keywords ?? []).join(' ')}`);
      const sameType = head ? text.includes(head) : true;
      const shared = design.filter((w) => text.includes(w)).length;
      return { p, score: (sameType ? 10 : 0) + shared * 3 + p.ratingAvg };
    })
    .filter((x): x is { p: Product; score: number } => !!x && x.score >= 10);
  scored.sort((x, y) => y.score - x.score);
  return scored[0]?.p ?? null;
}

/**
 * الكمية الملائمة لبند حسب عدد الضيوف: كرسي لكل ضيف مع احتياط 5%، طاولة لكل سعتها،
 * أطباق وكاسات وأدوات +10%. null إن لم يكن للبند قاعدة واضحة.
 */
export function recommendQuantity(name: string, guests: number): { quantity: number; rule: string } | null {
  const n = foldText(name);
  if (/طاول|table/.test(n)) {
    const cap = tableCapacity(name);
    return { quantity: Math.ceil(guests / cap), rule: `table:${cap}` };
  }
  if (/كرسي|كراسي|chair/.test(n)) return { quantity: Math.ceil(guests * 1.05), rule: 'chair' };
  if (/صحن|صحون|اطباق|طبق|plate|كاس|اكواب|كوب|cup|glass|شوك|ملاعق|سكاكين|cutlery|fork|spoon|منديل|napkin/.test(n)) {
    return { quantity: Math.ceil(guests * 1.1), rule: 'tableware' };
  }
  if (/مفرش|غطاء طاوله|tablecloth/.test(n)) return { quantity: Math.ceil(guests / 8), rule: 'cloth' };
  if (/مروح|مكيف|fan|cooler|heater|دفاي/.test(n)) return { quantity: Math.max(1, Math.ceil(guests / 25)), rule: 'climate' };
  return null;
}
