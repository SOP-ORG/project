/**
 * ردود البائع المحترف من بيانات حقيقية فقط (AI-SALES-UX 2026-12-11): توصية واحدة بسبب حقيقي،
 * بديل أوفر بفرق محسوب، تنبيه الميزانية والتأمين، وخطوة تالية واحدة. لا خصم ولا توفر ولا وعد
 * لم تُثبته البيانات. النصوص من مفاتيح الترجمة (لهجة أردنية محترمة / إنجليزية مهنية).
 */
import { roundMoney } from './money.utils';
import type { SessionFacts } from './chat-session.utils';

export type Translate = (key: string, params?: Record<string, unknown>) => string;

export interface OfferView {
  name: string;
  /** يطابق مواصفات الطلب (لون، مادة، اسم). */
  exact: boolean;
  /** تكلفة الكمية المطلوبة للفترة (إيجار/شراء + تركيب)، بلا تأمين ولا توصيل. */
  cost: number;
  deposit: number;
  rating?: number | null;
  ratingCount?: number;
  quantity: number;
}

export interface ShopReplyInput {
  offers: OfferView[];
  budget: number | null;
  /** أيام التأجير، أو null للشراء. */
  days: number | null;
  /** كلمات مطلوبة لم تظهر في أي خيار (لون، مادة…). */
  missingWords: string[];
  /** اسم البند المطلوب للعرض («كراسي»). */
  item: string;
}

/** 200 أو 90.10: بلا كسور زائدة، وبخانتين حين يوجد كسر. */
export const money = (n: number) => {
  const r = roundMoney(n);
  return Number.isInteger(r) ? String(r) : r.toFixed(2);
};

/** أفضل توصية: مطابق ضمن الميزانية، ثم مطابق، ثم ضمن الميزانية، ثم الأول (الترتيب الموجود). */
export function recommendedIndex(offers: OfferView[], budget: number | null): number {
  const fits = (o: OfferView) => budget === null || o.cost <= budget;
  const order = [
    (o: OfferView) => o.exact && fits(o),
    (o: OfferView) => o.exact,
    (o: OfferView) => fits(o),
  ];
  for (const test of order) {
    const i = offers.findIndex(test);
    if (i >= 0) return i;
  }
  return 0;
}

function reasonKey(o: OfferView, budget: number | null, cheapest: boolean): string {
  const fits = budget !== null && o.cost <= budget;
  if (o.exact && fits) return 'ai.sales.reason.exactFits';
  if (o.exact) return 'ai.sales.reason.exact';
  if (fits) return 'ai.sales.reason.fits';
  if ((o.rating ?? 0) >= 4.5 && (o.ratingCount ?? 0) >= 3) return 'ai.sales.reason.rated';
  return cheapest ? 'ai.sales.reason.cheapest' : 'ai.sales.reason.closest';
}

/** رد عرض البدائل: توصية + أوفر بديل + الميزانية + التأمين + خطوة تالية. */
export function composeShopReply(i: ShopReplyInput, t: Translate): string {
  const { offers, budget } = i;
  if (!offers.length) return t('ai.sales.none', { item: i.item });
  const lines: string[] = [];
  const anyExact = offers.some((o) => o.exact);
  if (!anyExact && i.missingWords.length) {
    lines.push(t('ai.sales.noExact', { words: i.missingWords.join(' '), item: i.item }));
  }
  const r = recommendedIndex(offers, budget);
  const rec = offers[r];
  const minCost = Math.min(...offers.map((o) => o.cost));
  const period = i.days && i.days > 1 ? t('ai.sales.forDays', { n: i.days }) : '';
  const reason = t(reasonKey(rec, budget, rec.cost === minCost), {
    rating: rec.rating ?? '',
    count: rec.ratingCount ?? 0,
  });
  lines.push(
    t(offers.length > 1 ? 'ai.sales.recommend' : 'ai.sales.single', {
      name: rec.name,
      cost: money(rec.cost),
      qty: rec.quantity,
      period,
      reason,
    }),
  );
  // أوفر بديل غير التوصية، بفرق محسوب وتنازل واضح.
  const cheaper = offers
    .filter((o, k) => k !== r && o.cost < rec.cost)
    .sort((a, b) => a.cost - b.cost)[0];
  if (cheaper) {
    const tradeoff =
      rec.exact && !cheaper.exact
        ? t('ai.sales.tradeoff.notExact')
        : (cheaper.rating ?? 0) + 0.3 < (rec.rating ?? 0)
          ? t('ai.sales.tradeoff.lowerRating', { rating: cheaper.rating })
          : '';
    lines.push(
      t('ai.sales.cheaper', { name: cheaper.name, cost: money(cheaper.cost), save: money(rec.cost - cheaper.cost), tradeoff }).trim(),
    );
  }
  if (budget !== null && minCost > budget) {
    lines.push(t('ai.sales.overBudget', { budget: money(budget), over: money(minCost - budget) }));
  }
  if (rec.deposit > 0) lines.push(t('ai.sales.deposit', { deposit: money(rec.deposit) }));
  lines.push(t(offers.length > 1 ? 'ai.sales.next.pick' : 'ai.sales.next.single'));
  return lines.filter(Boolean).join('\n');
}

/** «تمام، سجّلت: 30 ضيف، 25-12-2026، حديقة البيت بعمان، ميزانية 200 دينار، إيجار فقط.» */
export function factsLine(f: SessionFacts, t: Translate): string {
  // فاصل حسب اللغة: «، » بالعربي و«, » بالإنجليزي.
  const sep = t('ai.sales.facts.sep') === 'ai.sales.facts.sep' ? '، ' : t('ai.sales.facts.sep');
  const parts: string[] = [];
  if (f.occasion && f.occasion !== 'other') parts.push(t(`ai.plan.occasion.${f.occasion}`));
  if (f.guests) parts.push(t('ai.sales.facts.guests', { n: f.guests }));
  if (f.start) parts.push(f.end && f.end !== f.start ? t('ai.sales.facts.range', { start: f.start, end: f.end }) : f.start);
  const place = [
    f.venue ? t(`ai.sales.facts.${f.venue}`) : '',
    f.home ? t('ai.sales.facts.home') : '',
    f.city ? t('ai.sales.facts.in', { city: t(`cities.${f.city}`) }) : '',
  ].filter(Boolean);
  if (place.length) parts.push(place.join(' '));
  if (f.budget) parts.push(t('ai.sales.facts.budget', { n: money(f.budget) }));
  if (f.offer === 'rent') parts.push(t('ai.sales.facts.rentOnly'));
  if (f.offer === 'sale') parts.push(t('ai.sales.facts.buy'));
  if (f.exclusions?.length) parts.push(t('ai.sales.facts.without', { items: f.exclusions.map((x) => t(`ai.sales.type.${x}`)).join(sep) }));
  return parts.join(sep);
}

/** نص الاعتراض على السعر: أوفر بديل من نفس النوع بتوفير محسوب، أو صراحة أنه لا أرخص. */
export function composeObjection(
  current: { name: string; cost: number },
  cheaper: { name: string; cost: number }[],
  t: Translate,
  discountAsked = false,
): string {
  const lines: string[] = [];
  if (discountAsked) lines.push(t('ai.sales.noDiscount'));
  const best = [...cheaper].filter((c) => c.cost < current.cost).sort((a, b) => a.cost - b.cost)[0];
  if (best) {
    lines.push(t('ai.sales.objection.cheaper', { name: best.name, cost: money(best.cost), save: money(current.cost - best.cost), current: current.name }));
    lines.push(t('ai.sales.objection.next'));
  } else {
    lines.push(t('ai.sales.objection.none', { name: current.name }));
  }
  return lines.join('\n');
}

/** مقارنة خيارين بالفروق الحقيقية: السعر، المطابقة، التقييم. */
export function composeCompare(a: OfferView, b: OfferView, t: Translate): string {
  const lines = [t('ai.sales.compare.head', { a: a.name, b: b.name })];
  const diff = roundMoney(Math.abs(a.cost - b.cost));
  lines.push(
    diff < 0.01
      ? t('ai.sales.compare.samePrice', { cost: money(a.cost) })
      : t('ai.sales.compare.price', { cheaper: a.cost < b.cost ? a.name : b.name, diff: money(diff) }),
  );
  if (a.exact !== b.exact) lines.push(t('ai.sales.compare.exact', { name: a.exact ? a.name : b.name }));
  if (a.rating && b.rating && Math.abs(a.rating - b.rating) >= 0.2) {
    const hi = a.rating > b.rating ? a : b;
    lines.push(t('ai.sales.compare.rating', { name: hi.name, rating: hi.rating }));
  }
  if (a.deposit !== b.deposit) lines.push(t('ai.sales.compare.deposit', { a: money(a.deposit), b: money(b.deposit) }));
  lines.push(t('ai.sales.compare.next'));
  return lines.join('\n');
}
