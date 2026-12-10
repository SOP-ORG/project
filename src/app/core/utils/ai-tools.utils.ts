import { EventPlan, Product } from '../models';
import { calculateRentalCost, pricingSnapshotOf } from '../services/pricing.service';
import { addDays, daysInclusive, todayLocal } from './date.utils';
import { roundMoney, sumMoney } from './money.utils';
import { canRent as canRentProduct } from './rent-price.utils';

// ===== (3) شراء أم تأجير؟ =====

export interface RentOrBuyInput {
  quantity: number;
  /** عدد مرات الاستخدام في السنة. */
  usesPerYear: number;
  /** أيام كل استخدام. */
  daysPerUse: number;
  /** مدة المقارنة بالسنوات. */
  years: number;
}

export interface RentOrBuyResult {
  /** تكلفة الشراء مرة واحدة (بلا توصيل). */
  buyTotal: number;
  /** تكلفة الاستئجار لكل المرات (بلا التأمين المسترد). */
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
  const buyTotal = canBuy ? roundMoney(p.salePrice! * quantity) : 0;
  const start = '2030-01-01';
  const rentPerUse = canRent
    ? calculateRentalCost(pricingSnapshotOf(p), start, addDays(start, days - 1), quantity)
        .rentalCost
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

// ===== (7) محلل العقود والعروض =====

export interface ContractLine {
  description: string;
  amount: number | null;
}

/** هل مجموع البنود يساوي الإجمالي المذكور؟ فرق أكبر من 0.01 = تنبيه. */
export function checkContractTotal(
  lines: ContractLine[],
  statedTotal: number | null,
): { sum: number; statedTotal: number | null; difference: number | null } {
  const sum = sumMoney(lines.map((l) => (typeof l.amount === 'number' ? l.amount : 0)));
  if (statedTotal === null || !Number.isFinite(statedTotal)) {
    return { sum, statedTotal: null, difference: null };
  }
  const diff = roundMoney(statedTotal - sum);
  return { sum, statedTotal, difference: Math.abs(diff) > 0.01 ? diff : 0 };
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
