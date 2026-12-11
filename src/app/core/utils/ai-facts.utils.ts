import { addDays } from './date.utils';
import { foldText } from './text.utils';
import { resolveRelativeDate } from './voice-fill.utils';

/**
 * وقائع صريحة في نص المستخدم (تاريخ، مدة، ميزانية إجمالية، مساء، تأجير فقط) تُستخرج بالكود
 * لا بالنموذج: النموذج كان يعيد التاريخ صحيحاً في رده بينما تذهب حقول الحجز للغد، ويعامل
 * «ميزانيتي 300» كسعر للقطعة. ما يجده الكود هنا يتقدّم على ما يستنتجه النموذج.
 */

/** أرقام عربية/فارسية → لاتينية، والفاصلة العربية العشرية → نقطة. */
export function latinDigits(text: string): string {
  return text
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/(\d)٫(\d)/g, '$1.$2');
}

const MONTHS: [RegExp, number][] = [
  [/كانون (?:ال)?ثاني|يناير|january|\bjan\b/u, 1],
  [/شباط|فبراير|february|\bfeb\b/u, 2],
  [/اذار|مارس|march|\bmar\b/u, 3],
  [/نيسان|ابريل|april|\bapr\b/u, 4],
  [/ايار|مايو|\bmay\b/u, 5],
  [/حزيران|يونيو|يونيه|june|\bjun\b/u, 6],
  [/تموز|يوليو|يوليه|july|\bjul\b/u, 7],
  [/(?<!\p{L})اب(?!\p{L})|اغسطس|august|\baug\b/u, 8],
  [/ايلول|سبتمبر|september|\bsept?\b/u, 9],
  [/تشرين (?:ال)?اول|اكتوبر|october|\boct\b/u, 10],
  [/تشرين (?:ال)?ثاني|نوفمبر|november|\bnov\b/u, 11],
  [/كانون (?:ال)?اول|ديسمبر|december|\bdec\b/u, 12],
];

function iso(y: number, m: number, d: number): string | null {
  const s = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const dt = new Date(`${s}T00:00:00Z`);
  return Number.isNaN(dt.getTime()) || dt.toISOString().slice(0, 10) !== s ? null : s;
}

/** بلا سنة: أقرب موعد قادم (اليوم أو بعده). */
function withYear(m: number, d: number, today: string): string | null {
  const y = Number(today.slice(0, 4));
  const thisYear = iso(y, m, d);
  if (thisYear && thisYear >= today) return thisYear;
  return iso(y + 1, m, d);
}

/** كل التواريخ الصريحة في النص بترتيب ظهورها (ISO، رقمية، أو بأسماء الأشهر). */
export function explicitDates(text: string, today: string): string[] {
  const t = foldText(latinDigits(text));
  const found: { at: number; date: string }[] = [];
  const push = (at: number, date: string | null) => {
    if (date && !found.some((f) => f.at === at)) found.push({ at, date });
  };
  for (const m of t.matchAll(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/g)) push(m.index!, iso(+m[1], +m[2], +m[3]));
  for (const m of t.matchAll(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\b/g)) push(m.index!, iso(+m[3], +m[2], +m[1]));
  // «25 ديسمبر 2026» و«December 25, 2026» و«25 كانون الاول»
  const monthAlt = MONTHS.map(([re]) => re.source).join('|');
  const dayFirst = new RegExp(`(?<!\\d)(\\d{1,2})\\s*(?:من\\s+)?(${monthAlt})(?:\\s*,?\\s*(\\d{4}))?`, 'gu');
  for (const m of t.matchAll(dayFirst)) {
    const month = MONTHS.find(([re]) => re.test(m[2]))?.[1];
    if (!month) continue;
    push(m.index!, m[3] ? iso(+m[3], month, +m[1]) : withYear(month, +m[1], today));
  }
  const monthFirst = new RegExp(`(${monthAlt})\\s+(\\d{1,2})(?!\\d)(?:st|nd|rd|th)?(?:\\s*,?\\s*(\\d{4}))?`, 'gu');
  for (const m of t.matchAll(monthFirst)) {
    const month = MONTHS.find(([re]) => re.test(m[1]))?.[1];
    if (!month) continue;
    push(m.index!, m[3] ? iso(+m[3], month, +m[2]) : withYear(month, +m[2], today));
  }
  found.sort((a, b) => a.at - b.at);
  return found.map((f) => f.date);
}

/** عدد الأيام: «ليوم واحد»، «يومين»، «3 أيام»، «for 2 days». */
export function explicitDays(text: string): number | null {
  const t = foldText(latinDigits(text));
  if (/(?:ل|لمده )?يوم واحد|(?:for )?(?:one|a single|1) day\b/.test(t)) return 1;
  if (/يومين|(?:two|2) days/.test(t)) return 2;
  const m = t.match(/(\d{1,3})\s*(?:ايام|يوم|days?)/);
  if (m && +m[1] >= 1 && +m[1] <= 365) return +m[1];
  return null;
}

/** الميزانية الإجمالية إن ذكرها صراحةً بكلمة «ميزانية/budget». */
export function explicitTotalBudget(text: string): number | null {
  const t = foldText(latinDigits(text)).replace(/(\d),(\d{3})\b/g, '$1$2');
  const m =
    t.match(/(?:ميزاني\S*|بجت|budget)\D{0,25}?(\d+(?:\.\d+)?)/) ??
    t.match(/(\d+(?:\.\d+)?)\s*(?:دينار|jod|jd)?\s*(?:ميزاني\S*|budget)/);
  const n = m ? Number(m[1]) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** ذكر سعر للقطعة الواحدة («5 دنانير للكرسي»، «per item»): غير الميزانية الإجمالية. */
export function mentionsUnitPrice(text: string): boolean {
  return /للقطعه|للحبه|لكل (?:قطعه|واحد|كرسي|حبه)|للكرسي|للواحد|per (?:item|unit|piece|chair)|each\b|a day each/.test(
    foldText(text),
  );
}

export interface ExplicitPeriod {
  start: string;
  end: string;
}

/**
 * فترة التأجير الصريحة: «من X إلى Y»، أو «يوم X ليوم واحد/لـ3 أيام»، أو تاريخ نسبي («بكرا»).
 * التاريخ الماضي يُهمل.
 */
export function explicitPeriod(text: string, today: string): ExplicitPeriod | null {
  const dates = explicitDates(text, today);
  let start = dates[0] ?? resolveRelativeDate(text, today);
  if (!start || start < today) return null;
  let end = dates[1] && dates[1] >= start ? dates[1] : null;
  if (!end) {
    const days = explicitDays(text);
    end = days ? addDays(start, days - 1) : start;
  }
  return { start, end };
}

/** حدث مسائي أو ليلي: لا «إضاءة طبيعية». */
export function isEvening(text: string): boolean {
  return /مساء|مسائي|(?<!\p{L})(?:ب|في |وال|بال|ال)?ليل(?:ي|يه|ا)?(?!\p{L})|سهره|عشاء|بعد المغرب|evening|night|dinner|sunset/u.test(foldText(text));
}

/** «لا أريد شراء»، «تأجير فقط»: كل البنود تأجير. */
export function rentOnly(text: string): boolean {
  return /(?:لا|ما|مش) (?:اريد|بدي|ابغى|ابي|بدنا|نريد) (?:ان )?(?:اشتري|شراء|نشتري)|بدون شراء|تاجير فقط|ايجار فقط|بس (?:تاجير|ايجار)|rent(?:al)? only|no (?:buying|purchase)|(?:don'?t|do not) (?:want to )?buy/.test(
    foldText(text),
  );
}
