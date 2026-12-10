import { Category, Product, ServiceItem } from '../models';
import { inferCategoryIds, rankProducts, referencePrice } from './ai-shopping.utils';
import { foldText } from './text.utils';
import { allocateProportionally, roundMoney } from './money.utils';

/** بند من رد النموذج: وزن نسبي فقط، بلا مبالغ. */
export interface BudgetLineRaw {
  itemType?: 'product' | 'service' | 'venue' | 'catering';
  item: string;
  keywords: string[];
  weight: number;
  quantity: number;
  rent: boolean;
  note: string;
}

export interface BudgetAlternative {
  product: Product | ServiceItem;
  route: string;
  /** سعر الوحدة المرجعي (يومي للتأجير، بيع للشراء). */
  unitPrice: number;
  /** التكلفة التقديرية للكمية كلها (يوم واحد للتأجير). */
  total: number;
}

export interface BudgetLine extends BudgetLineRaw {
  cheapestOption?: BudgetAlternative;
  /** حصة البند من الميزانية (يحسبها الكود). */
  amount: number;
  /** أرخص المنتجات الحقيقية التي تدخل في الحصة (حتى 3). */
  alternatives: BudgetAlternative[];
  /** يوجد منتج حقيقي يدخل في حصة البند. */
  fits: boolean;
}

/** ينظّف بنود النموذج: 10 بنود كحد أقصى، أوزان موجبة، كميات صحيحة. */
export function normalizeBudgetLines(raw: unknown[] | undefined): BudgetLineRaw[] {
  return (Array.isArray(raw) ? raw : [])
    .map((x) => x as Partial<BudgetLineRaw>)
    .filter((x) => typeof x?.item === 'string' && x.item.trim())
    .slice(0, 10)
    .map((x) => ({
      itemType: (['service', 'venue', 'catering'].includes(String(x.itemType))
        ? x.itemType
        : 'product') as BudgetLineRaw['itemType'],
      item: String(x.item).trim().slice(0, 60),
      keywords: [
        ...new Set(
          (Array.isArray(x.keywords) ? x.keywords : [])
            .map((k) => String(k).trim().toLowerCase())
            .filter((k) => k.length > 1),
        ),
      ].slice(0, 6),
      weight: Number.isFinite(Number(x.weight)) ? Math.max(0, Number(x.weight) || 0) : 0,
      quantity: Number.isFinite(Number(x.quantity))
        ? Math.max(1, Math.min(10000, Math.round(Number(x.quantity) || 1)))
        : 1,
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
  services: ServiceItem[] = [],
  context: { guests?: number; hours?: number; days?: number } = {},
): BudgetLine[] {
  if (!lines.length || !Number.isFinite(total) || total <= 0) return [];
  const amounts = allocateProportionally(
    roundMoney(total),
    lines.map((l) => l.weight),
  );
  return lines.map((line, i) => {
    const amount = amounts[i];
    if (line.itemType && line.itemType !== 'product') {
      const ids = inferCategoryIds(line.keywords, categories);
      const guests = Math.max(1, Math.round(context.guests || line.quantity));
      const hours = Math.max(0.5, Math.min(24, context.hours || 4));
      const eligible = services
        .filter(
          (s) =>
            s.type === line.itemType &&
            s.capacity > 0 &&
            (!s.maxGuests || guests <= s.maxGuests) &&
            (!s.minOrder || guests >= s.minOrder),
        )
        .filter(
          (s) =>
            ids.includes(s.categoryId) ||
            line.keywords.some((k) => foldText(`${s.name} ${s.description}`).includes(foldText(k))),
        )
        .map((s) => {
          const menuPrices = (s.menu ?? [])
            .map((m) => m.pricePerPerson)
            .filter((p) => Number.isFinite(p) && p > 0);
          const unitPrice =
            s.pricingModel === 'perPerson' && menuPrices.length
              ? Math.min(...menuPrices)
              : s.basePrice;
          const multiplier =
            s.pricingModel === 'perPerson' ? guests : s.pricingModel === 'perHour' ? hours : 1;
          const root = { service: '/services', venue: '/venues', catering: '/catering' }[s.type];
          return {
            product: s,
            unitPrice,
            total: roundMoney(unitPrice * multiplier),
            route: `${root}/${s.id}`,
          };
        })
        .filter((a) => a.unitPrice > 0 && Number.isFinite(a.total))
        .sort((a, b) => a.total - b.total);
      const alternatives = eligible.filter((a) => a.total <= amount).slice(0, 3);
      return {
        ...line,
        amount,
        alternatives,
        cheapestOption: eligible[0],
        fits: alternatives.length > 0,
      };
    }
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
      // التصنيف مستنتج من الكلمات: ما يطابق نصاً أولى (إضاءة لا تعرض سماعات).
      true,
    );
    const eligible = candidates
      .map((product) => {
        const unitPrice = referencePrice(product, offer) ?? 0;
        const days = Math.max(1, Math.min(365, Math.round(context.days || 1)));
        const rentalUnit =
          Math.floor(days / 7) * (product.weeklyPrice ?? unitPrice * 7) + (days % 7) * unitPrice;
        return {
          product,
          unitPrice,
          total: roundMoney(
            (line.rent ? rentalUnit + (product.setupFee ?? 0) : unitPrice) * line.quantity,
          ),
          route: `/products/${product.id}`,
        };
      })
      .filter(
        (a) =>
          a.unitPrice > 0 &&
          Number.isFinite(a.total) &&
          a.product.totalQuantity - a.product.soldQuantity >= line.quantity,
      )
      .sort((a, b) => a.total - b.total);
    const alternatives = eligible.filter((a) => a.total <= amount).slice(0, 3);
    return {
      ...line,
      amount,
      alternatives,
      cheapestOption: eligible[0],
      fits: alternatives.length > 0,
    };
  });
}
