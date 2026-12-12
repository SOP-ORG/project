import { EventPlan, Product } from '../models';
import { calculateRentalCost, pricingSnapshotOf } from '../services/pricing.service';
import { addDays, daysInclusive, todayLocal } from './date.utils';
import { roundMoney, sumMoney } from './money.utils';
import { canRent as canRentProduct } from './rent-price.utils';
import { isInLanguage, keepSentencesIn, OutputLang } from './text-lang.utils';

// ===== (3) شراء أم تأجير؟ =====

export interface RentOrBuyInput {
  quantity: number;
  /** عدد مرات الاستخدام في السنة. */
  usesPerYear: number;
  /** أيام كل استخدام. */
  daysPerUse: number;
  /** مدة المقارنة بالسنوات. */
  years: number;
  /** رسم النقل في المرة الواحدة (حسب المدينة). */
  deliveryFee?: number;
  /** إضافات أخرى في المرة الواحدة يكتبها العميل (عمال، مستلزمات...). */
  extras?: number;
}

export interface RentOrBuyResult {
  /** تكلفة الشراء: مرة واحدة، مع التوصيل والتركيب والإضافات. */
  buyTotal: number;
  /** تكلفة الاستئجار لكل المرات مع رسوم كل مرة (بلا التأمين المسترد). */
  rentTotal: number;
  /** تكلفة استئجار مرة واحدة. */
  rentPerUse: number;
  /** عدد مرات الاستخدام التي يتساوى عندها الشراء والتأجير (null إن كان أحدهما غير متاح). */
  breakEvenUses: number | null;
  totalUses: number;
  cheaper: 'buy' | 'rent' | 'equal' | null;
}

/**
 * مقارنة رقمية بالكامل بالكود: سعر الشراء مقابل مجموع الاستئجار بنفس دالة التسعير
 * (السعر الأسبوعي يُحتسب تلقائياً). التأمين لا يدخل لأنه مسترد. النموذج يشرح فقط.
 */
export function rentOrBuy(p: Product, input: RentOrBuyInput): RentOrBuyResult {
  const quantity = Math.max(1, Math.round(input.quantity));
  const totalUses = Math.max(1, Math.round(input.usesPerYear * input.years));
  const days = Math.max(1, Math.round(input.daysPerUse));
  const canBuy = p.offerType !== 'rent' && !!p.salePrice;
  const canRent = canRentProduct(p);
  const fee = (v: number | undefined) => (Number.isFinite(v) && v! > 0 ? v! : 0);
  const setup = fee(p.setupFee) * quantity;
  const delivery = fee(input.deliveryFee);
  const extras = fee(input.extras);
  // الشراء: رسوم مرة واحدة. الإيجار: تتكرر في كل استخدام.
  const buyTotal = canBuy ? roundMoney(p.salePrice! * quantity + setup + delivery + extras) : 0;
  const start = '2030-01-01';
  const rentPerUse = canRent
    ? calculateRentalCost(pricingSnapshotOf(p), start, addDays(start, days - 1), quantity)
        .rentalCost +
      setup +
      delivery +
      extras
    : 0;
  const rentTotal = roundMoney(rentPerUse * totalUses);
  const breakEvenUses =
    canBuy && canRent && rentPerUse > 0 ? Math.ceil(buyTotal / rentPerUse) : null;
  let cheaper: RentOrBuyResult['cheaper'] = null;
  if (canBuy && canRent) {
    cheaper = buyTotal < rentTotal ? 'buy' : buyTotal > rentTotal ? 'rent' : 'equal';
  } else if (canBuy) cheaper = 'buy';
  else if (canRent) cheaper = 'rent';
  return { buyTotal, rentTotal, rentPerUse, breakEvenUses, totalUses, cheaper };
}

export type ContractRisk = 'low' | 'medium' | 'high';

export interface ContractRiskInput {
  hiddenCosts: unknown[];
  risks: unknown[];
  missing: unknown[];
  /** فرق مجموع البنود عن الإجمالي المكتوب (null = لا يوجد إجمالي، 0 = متطابق). */
  difference: number | null;
}

/**
 * مستوى الانتباه العام للعقد، يحسبه الكود من عدد ما وجده النموذج وتطابق المجموع. إرشادي لا قانوني.
 * مخاطر الشروط أثقل من التكاليف المخفية، وهذه أثقل من النواقص، وعدم تطابق المجموع ينذر بخطأ أو تلاعب.
 */
export function contractRisk(i: ContractRiskInput): { level: ContractRisk; score: number } {
  const mismatch = i.difference !== null && i.difference !== 0 ? 3 : 0;
  const score = i.risks.length * 2 + i.hiddenCosts.length * 1.5 + i.missing.length + mismatch;
  return { score, level: score >= 8 ? 'high' : score >= 3 ? 'medium' : 'low' };
}

export interface RentOrBuyYear {
  year: number;
  uses: number;
  rent: number;
  buy: number;
  cheaper: 'buy' | 'rent' | 'equal' | null;
}

/** أرقام الرسوم والمؤشرات، كلها بالكود من نتيجة rentOrBuy. */
export interface RentOrBuyTimeline {
  /** محور الرسم: عدد الاستخدامات. */
  uses: number[];
  /** تكلفة الاستئجار التراكمية عند كل نقطة. */
  rentCumulative: number[];
  /** سعر الشراء (ثابت) عند كل نقطة. */
  buyFlat: number[];
  /** مقارنة سنة بعد سنة. */
  years: RentOrBuyYear[];
  /** كلفة الاستخدام الواحد لو اشتريت (تقل كلما زاد الاستخدام). */
  buyPerUse: number;
  /** الفرق بين الخيارين، وكنسبة من الأغلى. */
  savings: number;
  savingsPercent: number;
  /** بعد كم سنة يعوّض الشراء ثمنه (null إن لم تتوفر المقارنة). */
  breakEvenYears: number | null;
}

/** منحنى التكلفة التراكمية وجدول السنوات للمقارنة بين الشراء والتأجير. */
export function rentOrBuyTimeline(r: RentOrBuyResult, input: RentOrBuyInput): RentOrBuyTimeline {
  const perYear = Math.max(1, Math.round(input.usesPerYear));
  const horizon = Math.max(
    r.totalUses,
    r.breakEvenUses ? Math.ceil(r.breakEvenUses * 1.3) : 0,
    2,
  );
  const step = Math.max(1, Math.ceil(horizon / 12));
  const uses: number[] = [];
  for (let u = 0; u < horizon; u += step) uses.push(u);
  uses.push(horizon);
  const verdict = (buy: number, rent: number): RentOrBuyYear['cheaper'] =>
    r.buyTotal && r.rentPerUse ? (buy < rent ? 'buy' : buy > rent ? 'rent' : 'equal') : r.cheaper;
  const yearCount = Math.min(10, Math.max(5, Math.round(input.years)));
  const years = Array.from({ length: yearCount }, (_, i) => {
    const y = i + 1;
    const used = perYear * y;
    const rent = roundMoney(r.rentPerUse * used);
    return { year: y, uses: used, rent, buy: r.buyTotal, cheaper: verdict(r.buyTotal, rent) };
  });
  const dearer = Math.max(r.buyTotal, r.rentTotal);
  const both = r.buyTotal > 0 && r.rentPerUse > 0;
  const savings = both ? roundMoney(Math.abs(r.buyTotal - r.rentTotal)) : 0;
  return {
    uses,
    rentCumulative: uses.map((u) => roundMoney(r.rentPerUse * u)),
    buyFlat: uses.map(() => r.buyTotal),
    years,
    buyPerUse: r.buyTotal ? roundMoney(r.buyTotal / Math.max(1, r.totalUses)) : 0,
    savings,
    savingsPercent: both && dearer > 0 ? Math.round((savings / dearer) * 100) : 0,
    breakEvenYears: r.breakEvenUses ? Math.round((r.breakEvenUses / perYear) * 10) / 10 : null,
  };
}

/** شرح النموذج المفصّل: لا يحمل أرقاماً جديدة، فقط تفسير للأرقام المحسوبة. */
export interface RentOrBuyAnalysis {
  verdict: string;
  summary: string;
  buyPros: string[];
  buyCons: string[];
  rentPros: string[];
  rentCons: string[];
  tips: string[];
}

export function normalizeRentOrBuyAnalysis(
  raw: Partial<Record<keyof RentOrBuyAnalysis, unknown>>,
): RentOrBuyAnalysis {
  const text = (v: unknown, max: number) => String(v ?? '').trim().slice(0, max);
  const list = (v: unknown, n: number) =>
    (Array.isArray(v) ? v : [])
      .map((x) => text(x, 220))
      .filter(Boolean)
      .slice(0, n);
  return {
    verdict: text(raw.verdict, 300),
    summary: text(raw.summary, 900),
    buyPros: list(raw.buyPros, 4),
    buyCons: list(raw.buyCons, 4),
    rentPros: list(raw.rentPros, 4),
    rentCons: list(raw.rentCons, 4),
    tips: list(raw.tips, 5),
  };
}

/**
 * النموذج المحلي الصغير يخلط أحياناً كلمات بلغة أخرى (صينية مثلاً) داخل الرد.
 * نحذف ما ليس بلغة الواجهة بدل عرضه مشوّهاً، ونخبر هل حذفنا شيئاً لنعيد الطلب.
 */
export function keepAnalysisLanguage(
  a: RentOrBuyAnalysis,
  lang: OutputLang,
): { analysis: RentOrBuyAnalysis; dropped: boolean } {
  let dropped = false;
  const para = (t: string) => {
    const r = keepSentencesIn(t, lang);
    dropped ||= r.dropped;
    return r.text;
  };
  const list = (l: string[]) =>
    l.filter((x) => {
      const ok = isInLanguage(x, lang);
      dropped ||= !ok;
      return ok;
    });
  return {
    dropped,
    analysis: {
      verdict: para(a.verdict),
      summary: para(a.summary),
      buyPros: list(a.buyPros),
      buyCons: list(a.buyCons),
      rentPros: list(a.rentPros),
      rentCons: list(a.rentCons),
      tips: list(a.tips),
    },
  };
}

// ===== (7) محلل العقود والعروض =====

/**
 * دور السطر في العقد: بند يُجمع، خصم يُطرح، ومجموع فرعي أو مبلغ مطلوب أو تأمين مسترد لا تُجمع
 * كبنود (QA 2026-12-11: «المطلوب الآن 350» جُمع مع البنود فصار المجموع 700).
 */
export type ContractLineKind = 'item' | 'discount' | 'subtotal' | 'payable' | 'deposit';

export interface ContractLine {
  description: string;
  amount: number | null;
  kind?: ContractLineKind;
}

const PAYABLE = /payable|amount due|balance due|due now|grand total|total due|total amount due|المطلوب|المستحق|الاجمالي الكلي|المبلغ الاجمالي|واجب الدفع/;
const DEPOSIT = /deposit|security|تامين|وديعه|عربون/;
const SUBTOTAL = /subtotal|sub-total|(?<![a-z])total(?![a-z])|المجموع|مجموع|الاجمالي|اجمالي/;
const DISCOUNT = /discount|(?<![\p{L}])خصم/u;

/** يصنّف السطر من وصفه أولاً (أوثق من النموذج)، ثم من تصنيف النموذج إن لم يدل الوصف على شيء. */
export function classifyContractLine(description: string, modelKind?: unknown, amount?: number | null): ContractLineKind {
  const t = description
    .toLowerCase()
    .replace(/[ً-ْـ]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه');
  if (PAYABLE.test(t)) return 'payable';
  if (DEPOSIT.test(t)) return 'deposit';
  if (SUBTOTAL.test(t)) return 'subtotal';
  if (DISCOUNT.test(t) || (typeof amount === 'number' && amount < 0)) return 'discount';
  const kinds: ContractLineKind[] = ['discount', 'subtotal', 'payable', 'deposit'];
  return kinds.includes(modelKind as ContractLineKind) ? (modelKind as ContractLineKind) : 'item';
}

export interface ContractTotals {
  /** مجموع البنود الفعلية ناقص الخصومات (تكلفة الخدمات). */
  sum: number;
  /** الإجمالي المكتوب للمقارنة: المطلوب دفعه إن وُجد، وإلا المجموع الفرعي المكتوب. */
  statedTotal: number | null;
  /** 0 = متطابق، null = لا إجمالي مكتوب، غير ذلك = الفرق. */
  difference: number | null;
  /** مجموع فرعي مكتوب في العقد (يُقارن بمجموع البنود). */
  subtotal: number | null;
  /** المبلغ المطلوب دفعه كما كُتب. */
  payable: number | null;
  /** تأمين مسترد: منفصل عن تكلفة الخدمات. */
  deposit: number;
  /** المطلوب دفعه يساوي الخدمات + التأمين. */
  includesDeposit: boolean;
}

const near = (a: number, b: number) => Math.abs(a - b) <= 0.01;

/**
 * يطابق البنود مع ما كُتب في العقد دون جمع إجمالي مرتين: البنود (ناقص الخصم) تُقارن بالمجموع الفرعي،
 * والمطلوب دفعه يُقبل إن ساوى الخدمات وحدها أو الخدمات + التأمين المسترد.
 */
export function checkContractTotal(lines: ContractLine[], statedTotal: number | null): ContractTotals {
  const of = (kind: ContractLineKind) =>
    lines.filter((l) => (l.kind ?? 'item') === kind && typeof l.amount === 'number').map((l) => l.amount as number);
  const sum = roundMoney(sumMoney(of('item')) - sumMoney(of('discount').map(Math.abs)));
  const deposit = sumMoney(of('deposit'));
  const subtotal = of('subtotal').at(-1) ?? null;
  const stated = statedTotal !== null && Number.isFinite(statedTotal) ? statedTotal : null;
  // إجمالي النموذج يساوي المجموع الفرعي المكتوب: ليس مبلغاً مطلوباً منفصلاً.
  let difference: number | null = null;
  let includesDeposit = false;
  const payable = of('payable').at(-1) ?? (stated !== null && (subtotal === null || !near(stated, subtotal)) ? stated : null);
  if (subtotal !== null) {
    // «Total: 350» قد يشمل التأمين المسترد: ليس فرقاً.
    if (near(subtotal, sum)) difference = 0;
    else if (deposit > 0 && near(subtotal, sum + deposit)) {
      difference = 0;
      includesDeposit = true;
    } else difference = roundMoney(subtotal - sum);
  }
  if (payable !== null) {
    let diff = 0;
    if (near(payable, sum)) diff = 0;
    else if (deposit > 0 && near(payable, sum + deposit)) includesDeposit = true;
    else diff = roundMoney(payable - sum - (deposit > 0 && payable > sum ? deposit : 0));
    difference = difference ? difference : diff;
  }
  return { sum, statedTotal: payable ?? subtotal, difference, subtotal, payable, deposit, includesDeposit };
}

export interface TextSegment {
  text: string;
  kind: 'cost' | 'risk' | null;
}

/**
 * يقسّم النص إلى مقاطع ويميّز المقتطفات التي أعادها النموذج (بحث غير حساس لحالة الأحرف).
 * مقتطف غير موجود حرفياً في النص يُتجاهل، والمقاطع المتداخلة يفوز أولها.
 */
export function highlightSegments(
  text: string,
  highlights: { quote: string; kind: 'cost' | 'risk' }[],
): TextSegment[] {
  const lower = text.toLowerCase();
  const ranges: { start: number; end: number; kind: 'cost' | 'risk' }[] = [];
  for (const h of highlights) {
    const q = h.quote.trim().toLowerCase();
    if (q.length < 3) continue;
    const start = lower.indexOf(q);
    if (start < 0) continue;
    const end = start + q.length;
    if (ranges.some((r) => start < r.end && r.start < end)) continue;
    ranges.push({ start, end, kind: h.kind });
  }
  ranges.sort((a, b) => a.start - b.start);
  const out: TextSegment[] = [];
  let pos = 0;
  for (const r of ranges) {
    if (r.start > pos) out.push({ text: text.slice(pos, r.start), kind: null });
    out.push({ text: text.slice(r.start, r.end), kind: r.kind });
    pos = r.end;
  }
  if (pos < text.length) out.push({ text: text.slice(pos), kind: null });
  return out;
}

// ===== (8) محلل الفعالية =====

export interface EventMetrics {
  daysLeft: number;
  budgetPerGuest: number;
  tasksDone: number;
  tasksTotal: number;
  requirementsMet: number;
  requirementsTotal: number;
}

/** أرقام الفعالية يحسبها الكود، ويبني عليها النموذج المخاطر والاقتراحات. */
export function eventMetrics(e: EventPlan, today: string = todayLocal()): EventMetrics {
  const daysLeft =
    e.date >= today ? daysInclusive(today, e.date) - 1 : -(daysInclusive(e.date, today) - 1);
  const tasks = e.tasks ?? [];
  const reqs = e.requirements ?? [];
  return {
    daysLeft,
    budgetPerGuest: e.attendees > 0 ? roundMoney(e.budget / e.attendees) : 0,
    tasksDone: tasks.filter((t) => t.done).length,
    tasksTotal: tasks.length,
    // مرتبط بطلب أو منجز = مغطّى
    requirementsMet: reqs.filter((r) => r.status !== 'Needed').length,
    requirementsTotal: reqs.length,
  };
}
