import { Category, Product, ServiceItem } from '../models';
import { inferCategoryIds, rankProducts, referencePrice } from './ai-shopping.utils';
import { foldText } from './text.utils';
import { itemTypeOf, onlyServiceTypes, requestedTypes, typeFits } from './item-types.utils';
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
  /** إن لم يدخل شيء في الحصة: أقرب خيارين حقيقيين أعلى منها (الأرخص أولاً). */
  stretch: BudgetAlternative[];
  /** المبلغ المطلوب إضافته لحصة البند ليدخل أرخص خيار مقترح (0 إن دخل). */
  gap: number;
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

/** بند بلا أي خيار حقيقي في الكتالوج: لا يُعرض للعميل، ويُبلَّغ به الأدمن. */
export interface BudgetPlan {
  lines: BudgetLine[];
  unmatched: BudgetLineRaw[];
}

/**
 * يوزّع الميزانية على البنود حسب الأوزان (المجموع = الميزانية بالضبط)، ويجد لكل بند
 * أرخص الخيارات الحقيقية التي تدخل في حصته. الكود يحسب كل المبالغ. [الدليل: القاعدة الذهبية]
 * يرجع البنود التي لها خيارات فقط. انظر planBudgetDetailed لمعرفة البنود الناقصة.
 */
export function planBudget(
  total: number,
  lines: BudgetLineRaw[],
  products: Product[],
  categories: Pick<Category, 'id' | 'nameAr' | 'nameEn'>[],
  services: ServiceItem[] = [],
  context: { guests?: number; hours?: number; days?: number } = {},
): BudgetLine[] {
  return planBudgetDetailed(total, lines, products, categories, services, context).lines;
}

/**
 * البحث يمرّ بمراحل حتى لا يرى العميل «لا يوجد»:
 * 1) مطابقة الكلمات والتصنيف في النوع نفسه. 2) قاعة/تموين: أي قاعة أو تموين مناسب للضيوف.
 * 3) النوع الآخر (النموذج قد يصنّف الإضاءة كخدمة أو المصوّر كمنتج). 4) التأجير بدل الشراء أو العكس.
 * الخيارات لا تتوقف على الحصة، فتُحسب أولاً ثم تُوزَّع الميزانية على البنود التي لها خيارات.
 * ما فوق الحصة يُعرض كاقتراح مع المبلغ المطلوب إضافته.
 */
export function planBudgetDetailed(
  total: number,
  lines: BudgetLineRaw[],
  products: Product[],
  categories: Pick<Category, 'id' | 'nameAr' | 'nameEn'>[],
  services: ServiceItem[] = [],
  context: { guests?: number; hours?: number; days?: number } = {},
): BudgetPlan {
  if (!lines.length || !Number.isFinite(total) || total <= 0) return { lines: [], unmatched: [] };
  const found = lines.map((line) => ({
    line,
    ...findOptions(line, products, categories, services, context),
  }));
  const kept = found.filter((f) => f.eligible.length);
  const unmatched = found.filter((f) => !f.eligible.length).map((f) => f.line);
  if (!kept.length) return { lines: [], unmatched };
  const amounts = allocateProportionally(
    roundMoney(total),
    kept.map((f) => f.line.weight),
  );
  return {
    unmatched,
    lines: kept.map((f, i) => {
      const amount = amounts[i];
      const alternatives = f.eligible.filter((a) => a.total <= amount).slice(0, 3);
      const cheapestOption = f.eligible[0];
      const fits = alternatives.length > 0;
      return {
        ...f.line,
        rent: f.rent,
        amount,
        alternatives,
        cheapestOption,
        fits,
        stretch: fits ? [] : f.eligible.slice(0, 2),
        gap: fits ? 0 : roundMoney(Math.max(0, cheapestOption.total - amount)),
      };
    }),
  };
}

export interface CatalogMatch {
  line: BudgetLineRaw;
  rent: boolean;
  /** خيارات حقيقية من الموقع، الأرخص أولاً (منتجات وخدمات وقاعات وتموين). */
  options: BudgetAlternative[];
}

/**
 * يطابق كل بند مع ما هو موجود فعلاً في الموقع. البند بلا أي خيار حقيقي يُرجَع في unmatched
 * ولا يُعرض للعميل. المخزون الأقل من الكمية لا يُسقط البند: يكفي أن يوجد المنتج.
 */
export function matchCatalogLines(
  lines: BudgetLineRaw[],
  products: Product[],
  categories: Pick<Category, 'id' | 'nameAr' | 'nameEn'>[],
  services: ServiceItem[] = [],
  context: { guests?: number; hours?: number; days?: number } = {},
): { matched: CatalogMatch[]; unmatched: BudgetLineRaw[] } {
  const matched: CatalogMatch[] = [];
  const unmatched: BudgetLineRaw[] = [];
  for (const line of lines) {
    const found = findOptions({ ...line, quantity: 1 }, products, categories, services, {
      guests: context.guests || line.quantity,
      ...context,
    });
    if (found.eligible.length) matched.push({ line, rent: found.rent, options: found.eligible });
    else unmatched.push(line);
  }
  return { matched, unmatched };
}

type Option = BudgetAlternative;
type Found = { eligible: Option[]; rent: boolean };

function findOptions(
  line: BudgetLineRaw,
  products: Product[],
  categories: Pick<Category, 'id' | 'nameAr' | 'nameEn'>[],
  services: ServiceItem[],
  context: { guests?: number; hours?: number; days?: number },
): Found {
  const isService = !!line.itemType && line.itemType !== 'product';
  if (isService) {
    const type = line.itemType as ServiceItem['type'];
    // First require a real textual/category match. A generic venue fallback must never turn
    // "chairs and tables" into a hall merely because the model mislabeled itemType.
    const exactService = serviceOptions(line, type, categories, services, context, true);
    const gear = productOptions(line, products, categories, context);
    const personService = onlyServiceTypes(requestedTypes([line.item, ...line.keywords]));
    if (line.itemType === 'service' && !personService && gear.eligible.length) {
      return {
        rent: exactService.eligible.length ? exactService.rent : gear.rent,
        eligible: [...exactService.eligible, ...gear.eligible].sort((x, y) => x.total - y.total),
      };
    }
    if (exactService.eligible.length) return exactService;
    if (gear.eligible.length) return gear;
    // A venue/catering request may still use any capacity-compatible option when no exact name
    // matches. Generic services deliberately have no such fallback.
    return serviceOptions(line, type, categories, services, context);
  }

  const own = productOptions(line, products, categories, context);
  // خدمة يقدّمها شخص (مصوّر، تموين، فرقة): لا تُستبدل بمعدات (خلفية تصوير ليست مصوّراً).
  if (own.eligible.length) return own;
  // النموذج أخطأ بنوع البند: نبحث في النوع الآخر بالكلمات فقط.
  if (!isService) {
    for (const type of ['service', 'venue', 'catering'] as const) {
      const asService = serviceOptions(line, type, categories, services, context, true);
      if (asService.eligible.length) return asService;
    }
  }
  return own;
}

function serviceOptions(
  line: BudgetLineRaw,
  type: ServiceItem['type'],
  categories: Pick<Category, 'id' | 'nameAr' | 'nameEn'>[],
  services: ServiceItem[],
  context: { guests?: number; hours?: number },
  strict = false,
): Found {
  const ids = inferCategoryIds(line.keywords, categories);
  const guests = Math.max(1, Math.round(context.guests || line.quantity));
  const hours = Math.max(0.5, Math.min(24, context.hours || 4));
  const pool = services.filter(
    (s) =>
      s.type === type &&
      s.capacity > 0 &&
      (!s.maxGuests || guests <= s.maxGuests) &&
      (!s.minOrder || guests >= s.minOrder),
  );
  const wanted = requestedTypes([line.item, ...line.keywords]);
  const matched = pool
    .filter(
      (s) =>
        ids.includes(s.categoryId) ||
        line.keywords.some((k) => foldText(`${s.name} ${s.description}`).includes(foldText(k))),
    )
    // نوع الخدمة من اسمها: «مصوّر» لا يقبل خدمة تنسيق ذُكر التصوير في وصفها.
    .filter((s) => typeFits(itemTypeOf(s.name), wanted) !== false);
  // قاعة أو تموين: أي خيار مناسب لعدد الضيوف أفضل من لا شيء. الخدمات العامة لا تُخمَّن.
  const chosen = matched.length || strict || type === 'service' ? matched : pool;
  const eligible = chosen
    .map((s) => {
      const menuPrices = (s.menu ?? [])
        .map((m) => m.pricePerPerson)
        .filter((p) => Number.isFinite(p) && p > 0);
      const unitPrice =
        s.pricingModel === 'perPerson' && menuPrices.length ? Math.min(...menuPrices) : s.basePrice;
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
  return { eligible, rent: line.rent };
}

function productOptions(
  line: BudgetLineRaw,
  products: Product[],
  categories: Pick<Category, 'id' | 'nameAr' | 'nameEn'>[],
  context: { days?: number },
): Found {
  const days = Math.max(1, Math.min(365, Math.round(context.days || 1)));
  const categoryIds = inferCategoryIds(line.keywords, categories);
  // المطلوب أولاً (تأجير أو شراء)، ثم الآخر إن لم يوجد شيء.
  for (const rent of [line.rent, !line.rent]) {
    const offer = rent ? 'rent' : 'sale';
    const candidates = rankProducts(
      products,
      { reply: '', keywords: line.keywords, categoryIds, maxPrice: null, offer, quantity: line.quantity },
      50,
      // التصنيف مستنتج من الكلمات: ما يطابق نصاً أولى (إضاءة لا تعرض سماعات).
      true,
    );
    const eligible = candidates
      .map((product) => {
        const unitPrice = referencePrice(product, offer) ?? 0;
        const rentalUnit =
          Math.floor(days / 7) * (product.weeklyPrice ?? unitPrice * 7) + (days % 7) * unitPrice;
        return {
          product,
          unitPrice,
          total: roundMoney((rent ? rentalUnit + (product.setupFee ?? 0) : unitPrice) * line.quantity),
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
    if (eligible.length) return { eligible, rent };
  }
  return { eligible: [], rent: line.rent };
}
