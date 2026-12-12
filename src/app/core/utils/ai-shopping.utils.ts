import { Category, Product, ServiceItem } from '../models';
import { rentDailyRate } from './rent-price.utils';
import { foldText } from './text.utils';
import type { EventStyle } from './ai-plan.utils';
import { explicitPeriod, explicitTotalBudget, mentionsUnitPrice } from './ai-facts.utils';
import { ItemType, itemTypeOf, onlyServiceTypes, requestedTypes, typeFits } from './item-types.utils';
/** ما يستخرجه النموذج من رسالة التسوق. النموذج لا يخترع منتجات: يعطي معايير فقط. */
export interface ShoppingIntent {
  reply: string;
  categoryIds: string[];
  keywords: string[];
  maxPrice: number | null;
  offer: 'sale' | 'rent' | 'any';
  quantity: number | null;
  /**
   * تجهيز فعالية كاملة (حفلة، عرس…): كل بند مطلوب بكلماته بالعربية والإنجليزية،
   * فيُبحث عن أفضل منتج لكل بند. فارغ أو غائب = طلب منتج واحد.
   */
  needs?: string[][];
  /** أولوية الفعالية: اقتصادي (الأرخص أولاً)، فاخر (الأعلى سعراً وتقييماً)، أنيق (الطابع الأنيق). */
  style?: EventStyle;
  /** فترة التأجير كما كتبها العميل (يستخرجها الكود، لا النموذج). */
  startDate?: string;
  endDate?: string;
  /** الميزانية الإجمالية للطلب كله (لا سعر القطعة). */
  totalBudget?: number;
  /** كميات ذكرها العميل لأنواع بعينها («100 كرسي و10 طاولات»). */
  quantities?: Partial<Record<import('./item-types.utils').ItemType, number>>;
}

/**
 * يطبّق على نية النموذج ما كتبه العميل صراحةً: التاريخ والمدة يذهبان لحقول الحجز، والميزانية
 * الإجمالية لا تُعامل كسعر أقصى للقطعة («ميزانيتي 300» لـ100 كرسي ليست 300 للكرسي)، وكلمة
 * «أستأجر» تعني تأجيراً.
 */
export function applyExplicitFacts(intent: ShoppingIntent, text: string, today: string): ShoppingIntent {
  const out: ShoppingIntent = { ...intent };
  const period = explicitPeriod(text, today);
  if (period) {
    out.startDate = period.start;
    out.endDate = period.end;
  }
  const budget = explicitTotalBudget(text);
  if (budget && !mentionsUnitPrice(text)) {
    out.totalBudget = budget;
    // النموذج وضع الميزانية الإجمالية كسعر للقطعة: نلغيه.
    if (out.maxPrice !== null && Math.abs(out.maxPrice - budget) < 0.01) out.maxPrice = null;
  }
  if (out.offer === 'any' && /استاجر|نستاجر|اتاجر|ستئجار|تاجير|ايجار|اجار|(?:^|\s)rent/u.test(foldText(text))) {
    out.offer = 'rent';
  }
  return out;
}

/** ينظّف بنود الفعالية: كلمات بلا أرقام، بحد أقصى 8 بنود. */
export function normalizeNeeds(raw: unknown): string[][] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((n) => {
      const words: unknown[] =
        n && typeof n === 'object' && !Array.isArray(n)
          ? Object.values(n as Record<string, unknown>)
          : Array.isArray(n)
            ? n
            : [n];
      return [
        ...new Set(
          words
            .filter((w): w is string => typeof w === 'string')
            .map((w) => w.trim().toLowerCase())
            .filter((w) => w.length > 1 && !/\d/.test(w)),
        ),
      ];
    })
    .filter((w) => w.length)
    .slice(0, 8);
}

/**
 * التصنيفات التي يذكرها أحد الكلمات المفتاحية (أو العكس) بالعربية أو الإنجليزية.
 * احتياط للنماذج الصغيرة التي لا تختار معرّفات التصنيفات.
 */
export function inferCategoryIds(
  keywords: string[],
  categories: Pick<Category, 'id' | 'nameAr' | 'nameEn'>[],
): string[] {
  const words = keywords.map(foldText).filter(Boolean);
  return categories
    .filter((c) => {
      const names = [c.nameAr, c.nameEn].map(foldText).filter(Boolean);
      return words.some((k) => names.some((n) => n.includes(k) || k.includes(n)));
    })
    .map((c) => c.id);
}

/**
 * ينظّف رد النموذج: معرّفات تصنيفات موجودة فقط، وكلمات بلا أرقام ولا تكرار، وقيم ضمن الحدود.
 * إن لم يختر النموذج تصنيفاً، تُستنتج التصنيفات من الكلمات المفتاحية.
 */
export function normalizeIntent(
  raw: Partial<ShoppingIntent>,
  categories: Pick<Category, 'id' | 'nameAr' | 'nameEn'>[],
): ShoppingIntent {
  raw = raw && typeof raw === 'object' ? raw : {};
  const valid = new Set(categories.map((c) => c.id));
  const offer = raw.offer === 'sale' || raw.offer === 'rent' ? raw.offer : 'any';
  const maxPrice = typeof raw.maxPrice === 'number' && raw.maxPrice > 0 ? raw.maxPrice : null;
  const quantity =
    typeof raw.quantity === 'number' && raw.quantity > 0 ? Math.round(raw.quantity) : null;
  const keywords = [
    ...new Set(
      (Array.isArray(raw.keywords) ? raw.keywords : [])
        .map((k) => String(k).trim().toLowerCase())
        .filter((k) => k.length > 1 && !/\d/.test(k)),
    ),
  ].slice(0, 8);
  const picked = [
    ...new Set(
      (Array.isArray(raw.categoryIds) ? raw.categoryIds : [])
        .map(String)
        .filter((id) => valid.has(id)),
    ),
  ];
  return {
    reply: typeof raw.reply === 'string' ? raw.reply : '',
    categoryIds: picked.length ? picked : inferCategoryIds(keywords, categories),
    keywords,
    maxPrice,
    offer,
    quantity,
    needs: normalizeNeeds((raw as { needs?: unknown }).needs),
  };
}

/**
 * ذاكرة المحادثة: رسالة تعدّل البحث السابق («أرخص»، «صاروا 80»، «ذهبي») ترث ما لم تذكره.
 * إن ذكرت تصنيفاً جديداً لا علاقة له بالسابق فهي بحث جديد.
 */
export function mergeIntent(previous: ShoppingIntent | null, next: ShoppingIntent): ShoppingIntent {
  if (!previous) return next;
  const newTopic =
    next.categoryIds.length > 0 &&
    !next.categoryIds.some((id) => previous.categoryIds.includes(id));
  if (newTopic) return next;
  return {
    reply: next.reply,
    categoryIds: next.categoryIds.length ? next.categoryIds : previous.categoryIds,
    keywords: [...new Set([...next.keywords, ...previous.keywords])].slice(0, 8),
    maxPrice: next.maxPrice ?? previous.maxPrice,
    offer: next.offer === 'any' ? previous.offer : next.offer,
    quantity: next.quantity ?? previous.quantity,
    needs: next.needs?.length ? next.needs : previous.needs,
    style: next.style ?? previous.style,
  };
}

/** Only real, matching service listings; displayed prices keep their actual pricing unit. */
export function rankServices(
  services: ServiceItem[],
  intent: ShoppingIntent,
  limit = 3,
): ServiceItem[] {
  if (!intent.keywords.length && !intent.categoryIds.length) return [];
  const wanted = requestedTypes(intent.keywords);
  return services
    .filter((s) => s.capacity > 0 && (intent.maxPrice === null || s.basePrice <= intent.maxPrice))
    // نوع الخدمة من اسمها: طلب «مصوّر» لا يقبل خدمة ديكور لأنها في تصنيف قريب.
    .filter((s) => typeFits(itemTypeOf(s.name), wanted) !== false)
    .map((s) => ({
      s,
      category: intent.categoryIds.includes(s.categoryId) ? 1 : 0,
      text: intent.keywords.filter((k) => `${s.name} ${s.description}`.toLowerCase().includes(k))
        .length,
    }))
    .filter((x) => x.category || x.text)
    .sort((a, b) => b.category - a.category || b.text - a.text || b.s.ratingAvg - a.s.ratingAvg)
    .slice(0, limit)
    .map((x) => x.s);
}

/** السعر المرجعي للمقارنة مع الحد: سعر البيع للشراء، والسعر اليومي للتأجير. */
export function referencePrice(p: Product, offer: ShoppingIntent['offer']): number | null {
  if (offer === 'rent') return rentDailyRate(p);
  if (offer === 'sale') return p.salePrice ?? null;
  return p.salePrice ?? rentDailyRate(p);
}

const CHEAPER = /أرخص|ارخص|cheaper|less expensive|lower price/i;

export function wantsCheaper(message: string): boolean {
  return CHEAPER.test(message);
}

/**
 * «أرخص» تُحسب في الكود لا في النموذج: سقف السعر تحت أغلى ما عُرض في الرد السابق.
 */
export function cheaperThan(intent: ShoppingIntent, shown: number[]): ShoppingIntent {
  if (!shown.length) return intent;
  return { ...intent, maxPrice: Math.round((Math.max(...shown) - 0.01) * 100) / 100 };
}

function offerMatches(p: Product, offer: ShoppingIntent['offer']): boolean {
  if (offer === 'any') return true;
  return p.offerType === 'both' || p.offerType === offer;
}

/** درجة تطابق النص: عدد الكلمات المفتاحية الموجودة في الاسم أو الوصف أو الكلمات المفتاحية. */
function textScore(p: Product, keywords: string[]): number {
  return wordMatches([p.name, p.description, ...(p.keywords ?? [])].join(' '), keywords);
}

/**
 * كم كلمة مفتاحية موجودة في النص ككلمة كاملة لا مقطع: «table» لا تطابق «portable».
 * الكلمة تبدأ بالمفتاح (tables)، بعد حذف «ال» وما يسبقها من حروف الجر والعطف (الطاولة، والإضاءة).
 */
export function wordMatches(text: string, keywords: string[]): number {
  if (!keywords.length) return 0;
  const hay = foldText(text);
  const words = hay
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map((w) => w.replace(/^(?:و|ب|ل|ف|ك)?ال(?=\p{L}{2})/u, ''));
  return keywords.map(foldText).filter((k) =>
    // عبارة من أكثر من كلمة («round table»): تُطابق كما هي في النص.
    k.includes(' ')
      ? hay.includes(k)
      : !!k && words.some((w) => w.startsWith(k.replace(/^ال(?=\p{L}{2})/u, ''))),
  ).length;
}

/**
 * يرتّب المنتجات الحقيقية حسب نيّة المستخدم: الكود يختار ويرتّب، والنموذج يعطي المعايير فقط.
 * [الدليل: القاعدة الذهبية]
 * - يُستبعد ما لا يطابق نوع العرض أو يتجاوز السعر، أو ما لا تكفي كميته.
 * - إن حُدّدت تصنيفات يُقبل ما فيها، أو ما يطابق كلمة مفتاحية واحدة على الأقل.
 * - الترتيب: تطابق التصنيف، ثم تطابق النص، ثم التقييم.
 */
export function rankProducts(
  products: Product[],
  intent: ShoppingIntent,
  limit = 6,
  preferText = false,
): Product[] {
  const cats = new Set(intent.categoryIds);
  const wanted = requestedTypes(intent.keywords);
  // «مصوّر» أو «تموين»: خدمات أشخاص، لا يحلّ محلها منتج (خلفية تصوير ليست مصوّراً).
  if (onlyServiceTypes(wanted)) return [];
  let scored = products
    .filter((p) => offerMatches(p, intent.offer))
    .filter((p) => {
      if (intent.maxPrice === null) return true;
      const price = referencePrice(p, intent.offer);
      return price !== null && price <= intent.maxPrice;
    })
    .filter((p) => {
      if (intent.quantity === null) return true;
      return p.totalQuantity - p.soldQuantity >= intent.quantity;
    })
    .map((p) => ({
      p,
      cat: cats.has(p.categoryId) ? 1 : 0,
      text: textScore(p, intent.keywords),
      fit: typeFits(itemTypeOf(p.name, p.keywords ?? []), wanted),
    }))
    .filter(({ cat, text }) => (!cats.size && !intent.keywords.length) || cat > 0 || text > 0)
    // حاجز النوع: كرسي لا يطابق طاولة بالصفة («ذهبي»)، وصوت الفعالية لا يقبل سماعات رأس.
    .filter(({ fit }) => fit !== false);
  // نوع مجهول (اسم لا يدل على نوعه) يُقبل فقط إن لم يوجد بند معروف النوع يطابق الطلب.
  const typed = scored.filter((x) => x.fit === true);
  if (typed.length) scored = typed;
  // preferText: التصنيف مستنتج من الكلمات (لا اختيار صريح)، فما يطابق نصاً يكفي وحده:
  // «كراسي» لا تعرض طاولة لأنها في تصنيف الأثاث. التصنيف وحده يُستعمل إن لم يطابق شيء نصاً.
  const textual = scored.filter((s) => s.text > 0);
  const pool = preferText && intent.keywords.length && textual.length ? textual : scored;
  pool.sort(
    (a, b) =>
      b.cat - a.cat ||
      b.text - a.text ||
      styleOrder(a.p, b.p, intent) ||
      (b.p.ratingAvg ?? 0) - (a.p.ratingAvg ?? 0),
  );
  return pool.slice(0, limit).map((s) => s.p);
}

/**
 * التطابق الدقيق مقابل البدائل: كلمات الطلب التي ليست نوعاً («ذهبي»، «تيفاني») هي المواصفات.
 * الأدق = من يطابق أكبر عدد منها. البقية من النوع نفسه تُعرض كبدائل بعنوان صريح.
 * بلا مواصفات: كل المنتجات دقيقة.
 */
export function exactMatchIds(products: Product[], keywords: string[], avoid: string[] = []): Set<string> {
  // «مش أسود»: ما ذُكر فيه اللون المرفوض لا يُعدّ مطابقاً تاماً.
  const clean = (ids: Set<string>) =>
    avoid.length
      ? new Set(
          [...ids].filter((id) => {
            const p = products.find((x) => x.id === id);
            return !p || !wordMatches([p.name, p.description ?? '', ...(p.keywords ?? [])].join(' '), avoid);
          }),
        )
      : ids;
  const attrs = keywords.filter((k) => !requestedTypes(k).size);
  if (!attrs.length) return clean(new Set(products.map((p) => p.id)));
  // الوصف يحسب أيضاً: «تيفاني بإطار ذهبي ومقعد أبيض» يطابق «أبيض».
  const scores = products.map((p) => ({ id: p.id, n: wordMatches([p.name, p.description ?? '', ...(p.keywords ?? [])].join(' '), attrs) }));
  const best = Math.max(0, ...scores.map((x) => x.n));
  return clean(new Set(best > 0 ? scores.filter((x) => x.n === best).map((x) => x.id) : []));
}

/** نوع بند (للعرض والاختبار). */
export function productType(p: Pick<Product, 'name' | 'keywords'>): ItemType | null {
  return itemTypeOf(p.name, p.keywords ?? []);
}

const ELEGANT_WORDS = ['elegant', 'gold', 'crystal', 'white', 'tiffany', 'chiavari', 'velvet', 'satin', 'انيق', 'ذهبي', 'كريستال', 'ابيض', 'تيفاني', 'مخمل', 'ساتان', 'راقي'];

/**
 * ترتيب حسب أولوية الفعالية بين منتجين بنفس درجة التطابق. سالب = a أولاً.
 * economy: الأرخص، luxury: الأغلى، elegant: ما في اسمه أو وصفه طابع أنيق.
 */
export function styleOrder(a: Product, b: Product, intent: Pick<ShoppingIntent, 'style' | 'offer'>): number {
  if (!intent.style) return 0;
  if (intent.style === 'elegant') {
    const score = (p: Product) => wordMatches([p.name, p.description, ...(p.keywords ?? [])].join(' '), ELEGANT_WORDS);
    return score(b) - score(a);
  }
  const pa = referencePrice(a, intent.offer) ?? Number.POSITIVE_INFINITY;
  const pb = referencePrice(b, intent.offer) ?? Number.POSITIVE_INFINITY;
  if (pa === pb) return 0;
  if (intent.style === 'economy') return pa - pb;
  // luxury: السعر المجهول يأتي أخيراً
  if (!Number.isFinite(pa)) return 1;
  if (!Number.isFinite(pb)) return -1;
  return pb - pa;
}

/**
 * منتجات تشبه صورة: النموذج يعطي نوع القطعة أولاً (إنجليزي ثم عربي) ثم اللون والخامة.
 * كل منتج من النوع نفسه يظهر (كل الكراسي لا كرسي واحد)، الأقرب وصفاً أولاً. إن قلّت
 * النتائج عن MIN_VISUAL نكمّل بما في التصنيف نفسه. عبارة من كلمتين تُفكَّك إلى كلمات.
 */
const MIN_VISUAL = 4;
export function rankVisualMatches(
  products: Product[],
  intent: ShoppingIntent,
  categories: Pick<Category, 'id' | 'nameAr' | 'nameEn'>[],
  limit = 12,
): Product[] {
  if (!intent.keywords.length && !intent.categoryIds.length) return [];
  const words = [
    ...new Set(intent.keywords.flatMap((k) => k.split(/\s+/)).filter((w) => w.length > 1)),
  ];
  const base: ShoppingIntent = {
    ...intent,
    keywords: words,
    categoryIds: intent.categoryIds.length ? intent.categoryIds : inferCategoryIds(words, categories),
    offer: 'any',
    maxPrice: null,
    quantity: null,
  };
  const head = [
    ...new Set(intent.keywords.slice(0, 2).flatMap((k) => k.split(/\s+/)).filter((w) => w.length > 1)),
  ];
  const typed = head.length
    ? products.filter((p) =>
        wordMatches([p.name, p.description, ...(p.keywords ?? [])].join(' '), head),
      )
    : [];
  const exact = rankProducts(typed, base, limit);
  if (exact.length >= MIN_VISUAL) return exact;
  // التكملة من التصنيف نفسه فقط، لا من كلمة لون صادفت منتجاً آخر.
  const rest = rankProducts(products, base, limit).filter(
    (p) => !exact.includes(p) && base.categoryIds.includes(p.categoryId),
  );
  return [...exact, ...rest].slice(0, limit);
}
