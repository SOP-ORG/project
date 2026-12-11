import { Product } from '../models';
import type { BudgetLineRaw } from './ai-budget.utils';
import { recommendQuantity } from './coach.utils';
import { itemTypeOf } from './item-types.utils';
import { foldText } from './text.utils';

export interface DesignContext {
  guests: number;
  /** حفل مسائي/ليلي: لا «إضاءة طبيعية». */
  evening: boolean;
  /** «لا أريد شراء أي معدات»: كل المعدات تأجير. */
  rentOnly: boolean;
}

export interface RefinedLine extends BudgetLineRaw {
  products: Product[];
  /** افتراض الكمية المعروض للعميل (مفتاح ترجمة ومعاملاته). */
  assumption?: { key: string; params: Record<string, string | number> };
}

/** «شموع وشموع» ← «شموع»: كلمات مكررة متتالية بعطف أو بدونه. */
export function collapseRepeats(text: string): string {
  const words = text.trim().split(/\s+/);
  const out: string[] = [];
  for (const w of words) {
    const bare = foldText(w).replace(/^و(?=\p{L}{2})/u, '');
    const prev = out.length ? foldText(out[out.length - 1]).replace(/^و(?=\p{L}{2})/u, '') : null;
    if (prev !== null && bare === prev) continue;
    out.push(w);
  }
  // «X و» في الآخر بعد الحذف
  return out.join(' ').replace(/\s+و$/u, '').trim();
}

/**
 * يهذّب بنود المصمم بعد ربطها بالمنتجات الحقيقية:
 * - الكميات العملية من عدد الضيوف وسعة الطاولة الفعلية (لا 20 طاولة لـ50 شخصاً)، مع الافتراض.
 * - بند واحد لكل نوع، وبلا تكرار كلمات، وبلا بنود معدات لا نوع لها ولا منتج يطابقها.
 * - «لا أريد شراء» تجعل كل المعدات تأجيراً.
 */
export function refineDesignLines<T extends BudgetLineRaw & { products: Product[] }>(
  lines: T[],
  ctx: DesignContext,
): (T & Pick<RefinedLine, 'assumption'>)[] {
  const seen = new Set<string>();
  const out: (T & Pick<RefinedLine, 'assumption'>)[] = [];
  for (const raw of lines) {
    const item = collapseRepeats(raw.item);
    const isProduct = !raw.itemType || raw.itemType === 'product';
    const type = itemTypeOf(item, raw.keywords);
    if (isProduct && !type && !raw.products.length) continue;
    const key = type ?? foldText(item);
    if (seen.has(key)) continue;
    seen.add(key);
    const line: T & Pick<RefinedLine, 'assumption'> = {
      ...raw,
      item,
      rent: isProduct && ctx.rentOnly ? true : raw.rent,
    };
    if (isProduct) {
      const ref = raw.products[0]?.name ?? item;
      const rec = recommendQuantity(ref, ctx.guests);
      if (rec) {
        line.quantity = rec.quantity;
        const [rule, cap] = rec.rule.split(':');
        line.assumption = {
          key: `ai.designer.qty.${rule}`,
          params: { guests: ctx.guests, n: rec.quantity, ...(cap ? { cap: Number(cap) } : {}) },
        };
      }
    }
    out.push(line);
  }
  return out;
}

const NATURAL_LIGHT = /ضوء (?:ال)?(?:طبيعي|نهار|شمس)|(?:ال)?اضاء\S* (?:ال)?طبيعي|(?:ال)?نور (?:ال)?طبيعي|ضوء الشمس|natural (?:light|lighting)|daylight|sunlight/u;

/** حفل مسائي: تُحذف النصائح التي تعتمد على ضوء النهار. */
export function refineTips(tips: string[], ctx: Pick<DesignContext, 'evening'>): string[] {
  return ctx.evening ? tips.filter((t) => !NATURAL_LIGHT.test(foldText(t))) : tips;
}
