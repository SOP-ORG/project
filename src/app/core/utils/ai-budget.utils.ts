import { Category, Product } from '../models';
import { inferCategoryIds, rankProducts, referencePrice } from './ai-shopping.utils';
import { allocateProportionally, roundMoney } from './money.utils';

/** بند من رد النموذج: وزن نسبي فقط، بلا مبالغ. */
export interface BudgetLineRaw {
  item: string;
  keywords: string[];
  weight: number;
  quantity: number;
  rent: boolean;
  note: string;
}

export interface BudgetAlternative {
  product: Product;
  /** سعر الوحدة المرجعي (يومي للتأجير، بيع للشراء). */
  unitPrice: number;
  /** التكلفة التقديرية للكمية كلها (يوم واحد للتأجير). */
  total: number;
}

export interface BudgetLine extends BudgetLineRaw {
  /** حصة البند من الميزانية (يحسبها الكود). */
  amount: number;
  /** أرخص المنتجات الحقيقية التي تدخل في الحصة (حتى 3). */
  alternatives: BudgetAlternative[];
  /** يوجد منتج حقيقي يدخل في حصة البند. */
  fits: boolean;
}

/** ينظّف بنود النموذج: 10 بنود كحد أقصى، أوزان موجبة، كميات صحيحة. */
export function normalizeBudgetLines(raw: unknown[] | undefined): BudgetLineRaw[] {
  return (raw ?? [])
    .map((x) => x as Partial<BudgetLineRaw>)
    .filter((x) => typeof x?.item === 'string' && x.item.trim())
    .slice(0, 10)
    .map((x) => ({
      item: String(x.item).trim().slice(0, 60),
      keywords: [
        ...new Set(
          (x.keywords ?? []).map((k) => String(k).trim().toLowerCase()).filter((k) => k.length > 1),
        ),
      ].slice(0, 6),
      weight: Math.max(0, Number(x.weight) || 0),
      quantity: Math.max(1, Math.round(Number(x.quantity) || 1)),
      rent: x.rent !== false,
      note: String(x.note ?? '')
        .trim()
        .slice(0, 200),
    }))
    .filter((x) => x.weight > 0);
}

/**
 * يوزّع الميزانية على البنود حسب الأوزان (المجموع = الميزانية بالضبط)، ويجد لكل بند
 * أرخص المنتجات الحقيقية التي تدخل في حصته. الكود يحسب كل المبالغ. [الدليل: القاعدة الذهبية]
 */
export function planBudget(
  total: number,
  lines: BudgetLineRaw[],
  products: Product[],
  categories: Pick<Category, 'id' | 'nameAr' | 'nameEn'>[],
): BudgetLine[] {
  if (!lines.length || total <= 0) return [];
  const amounts = allocateProportionally(
    roundMoney(total),
    lines.map((l) => l.weight),
  );
  return lines.map((line, i) => {
    const amount = amounts[i];
    const offer = line.rent ? 'rent' : 'sale';
    const candidates = rankProducts(
      products,
      {
        reply: '',
        keywords: line.keywords,
        categoryIds: inferCategoryIds(line.keywords, categories),
        maxPrice: null,
        offer,
        quantity: line.quantity,
      },
      50,
    );
    const alternatives = candidates
      .map((product) => {
        const unitPrice = referencePrice(product, offer) ?? 0;
        return { product, unitPrice, total: roundMoney(unitPrice * line.quantity) };
      })
      .filter((a) => a.unitPrice > 0 && a.total <= amount)
      .sort((a, b) => a.total - b.total)
      .slice(0, 3);
    return { ...line, amount, alternatives, fits: alternatives.length > 0 };
  });
}
