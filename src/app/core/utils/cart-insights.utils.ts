import type { CartItem } from '../services/cart.service';
import { topicWords } from './market-gaps.utils';

export type CartIssueKind = 'duplicate' | 'overlap' | 'dates' | 'tables' | 'extraTables';

export interface CartIssue {
  kind: CartIssueKind;
  /** مفتاح ثابت لإخفاء التنبيه بعد تجاهله. */
  id: string;
  params: Record<string, string | number>;
  /** البند المقترح حذفه (زر «احذف»). */
  removeKey?: string;
  /** كمية مقترحة لبند (زر «اضبط الكمية»). */
  setQty?: { key: string; quantity: number };
}

const JOINERS = /\s+(?:مع|و|with|and|plus|\+|&)\s+|\s*\+\s*/;
const BUNDLE_WORDS = /(طقم|مجموعه|مجموعة|باكيج|بكج|set|kit|bundle|combo|package)/i;
const CHAIR = /(كرسي|كراسي|chair)/i;
const TABLE = /(طاول|طاوله|طاولة|table)/i;

/** الكلمة الأساسية للبند: أول كلمة نوع في اسمه. */
function head(name: string): string | null {
  return topicWords(name)[0] ?? null;
}

/** مكوّنات بند مركّب: «شاشة مع حامل» → [شاشه، حامل]. البند البسيط ليس له مكوّنات. */
export function bundleParts(name: string, knownHeads: string[] = []): string[] {
  const parts = name.split(JOINERS).filter(Boolean);
  // «شاشة وحامل»: الواو ملتصقة بالكلمة التالية. لا نعتمدها إلا إذا كان الباقي نوع بند آخر
  // في السلة، لأن كلمات كثيرة تبدأ بالواو أصلاً («كرسي وردي»).
  const words = topicWords(name);
  const glued = words
    .slice(1)
    .filter((w) => w.startsWith('و') && w.length > 3)
    .map((w) => w.slice(1))
    .filter((w) => knownHeads.some((h) => same(w, h)));
  if (parts.length < 2 && !glued.length && !BUNDLE_WORDS.test(name)) return [];
  const fromParts = parts.flatMap((p) => topicWords(p).slice(0, 1));
  return [...new Set([...fromParts, ...glued, ...(BUNDLE_WORDS.test(name) ? words : [])])];
}

function same(a: string, b: string): boolean {
  return a === b || (a.length > 3 && b.length > 3 && (a.startsWith(b) || b.startsWith(a)));
}

/** عدد أشخاص الطاولة من اسمها («طاولة مستديرة 10 أشخاص»)، وإلا 8. */
export function tableCapacity(name: string): number {
  const m = name.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).match(/(\d{1,2})\s*(?:أشخاص|اشخاص|شخص|كرسي|كراسي|persons?|people|seats?|pax)/i);
  const n = m ? +m[1] : 8;
  return n >= 2 && n <= 30 ? n : 8;
}

function overlapsPeriod(a: CartItem, b: CartItem): boolean {
  if (a.kind !== 'rent' || b.kind !== 'rent') return true;
  return a.startDate <= b.endDate && b.startDate <= a.endDate;
}

/**
 * يحلّل السلة قبل الشراء ويكشف ما قد يكون خطأ: نفس المنتج مرتين، بند مركّب يتضمن بنداً
 * آخر في السلة («شاشة مع حامل» + «شاشة»)، تواريخ إيجار مختلفة لنفس المناسبة، وعدد طاولات
 * لا يناسب عدد الكراسي. التحليل محلي وفوري، والقرار للعميل.
 */
export function analyzeCart(items: CartItem[]): CartIssue[] {
  const issues: CartIssue[] = [];

  // 1) نفس المنتج مرتين (شراء وإيجار، أو إيجاران في فترتين متداخلتين).
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i];
      const b = items[j];
      if (a.productId !== b.productId || !overlapsPeriod(a, b)) continue;
      issues.push({
        kind: 'duplicate',
        id: `dup:${a.key}|${b.key}`,
        params: { name: a.name, a: a.kind, b: b.kind },
        removeKey: b.key,
      });
    }
  }

  // 2) بند مركّب يتضمن بنداً آخر.
  const heads = items.map((i) => head(i.name)).filter((h): h is string => !!h);
  for (const x of items) {
    const parts = bundleParts(x.name, heads);
    if (!parts.length) continue;
    for (const y of items) {
      if (y === x || y.productId === x.productId || bundleParts(y.name).length) continue;
      const h = head(y.name);
      if (!h || !parts.some((p) => same(p, h))) continue;
      issues.push({
        kind: 'overlap',
        id: `ovl:${x.key}|${y.key}`,
        params: { bundle: x.name, item: y.name },
        removeKey: y.key,
      });
    }
  }

  // 3) إيجارات بفترات مختلفة: غالباً مناسبة واحدة اختير لها تاريخان بالخطأ.
  const rents = items.filter((i): i is Extract<CartItem, { kind: 'rent' }> => i.kind === 'rent');
  const periods = [...new Set(rents.map((r) => `${r.startDate}→${r.endDate}`))];
  if (periods.length > 1) {
    issues.push({
      kind: 'dates',
      id: `dates:${periods.sort().join(',')}`,
      params: { periods: periods.join('، '), n: periods.length },
    });
  }

  // 4) الكراسي والطاولات.
  const chairs = items.filter((i) => CHAIR.test(i.name) && !TABLE.test(i.name));
  const tables = items.filter((i) => TABLE.test(i.name));
  const chairCount = chairs.reduce((s, i) => s + i.quantity, 0);
  if (chairCount >= 10 && tables.length === 1) {
    const t = tables[0];
    const cap = tableCapacity(t.name);
    const need = Math.ceil(chairCount / cap);
    if (t.quantity * cap < chairCount * 0.8) {
      issues.push({
        kind: 'tables',
        id: `tables:${t.key}:${chairCount}:${t.quantity}`,
        params: { chairs: chairCount, tables: t.quantity, cap, need },
        setQty: { key: t.key, quantity: need },
      });
    } else if (t.quantity > need + Math.max(2, Math.ceil(need * 0.25))) {
      issues.push({
        kind: 'extraTables',
        id: `xtables:${t.key}:${chairCount}:${t.quantity}`,
        params: { chairs: chairCount, tables: t.quantity, cap, need },
        setQty: { key: t.key, quantity: need },
      });
    }
  }
  return issues;
}
