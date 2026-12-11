/**
 * تدقيق نتيجة محلل العقود بالكود مقابل نص العقد نفسه (QA 2026-12-11):
 * أدوار البنود، شرط الإلغاء بدليله من النص، والتاريخ/الوقت الناقص فعلاً.
 */
import type { ContractAnalysis } from '../services/ai-tools.service';
import { explicitDates, latinDigits } from './ai-facts.utils';
import { classifyContractLine } from './ai-tools.utils';
import { roundMoney } from './money.utils';
import { foldText } from './text.utils';

export interface CancellationCheck {
  /** جملة الإلغاء كما وردت في العقد، أو null إن لم توجد أو لا نص (صور). */
  evidence: string | null;
  /** «N% من X» محسوبة بالكود من الجملة نفسها. */
  penalty: number | null;
  /** true: كلام النموذج لا يخالف الجملة. false: يخالفها (يُعرض الدليل بدلاً منه). null: لا نص للتحقق. */
  verified: boolean | null;
}

/** جمل النص (بلا قطع الأرقام العشرية). */
function sentences(text: string): string[] {
  return text
    .split(/(?<=[.;!?؟\n])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

const CANCEL = /cancel|الغاء|إلغاء|يلغي|تلغي/i;
const WITHIN = /less than|within|fewer than|no later than|اقل من|أقل من|خلال|غضون/i;
const REFUND = /(?<![\p{L}])(?:refund\w*|reimburs\w*|return(?:ed)?|رد|يرد|ترد|يسترد|تسترد|استرداد|استرجاع|مسترد|ارجاع|إرجاع|يعاد|تعاد)(?![\p{L}])/iu;
const NOT_STATED = /not stated|not mentioned|not specified|none stated|غير مذكور|لم يذكر|لم تذكر|لا يوجد|غير محدد/i;
const PENALTY = /(\d+(?:\.\d+)?)\s*%\s*(?:of\s+(?:the\s+)?|من\s+)?[^\d%]{0,12}?(\d+(?:\.\d+)?)/i;

/** جملة الإلغاء من نص العقد، وقيمة «N% من X» إن وُجدت. */
export function cancellationClause(source: string): { evidence: string; penalty: number | null } | null {
  const hit = sentences(source).filter((s) => CANCEL.test(s));
  if (!hit.length) return null;
  const evidence = hit.join(' ');
  // النسبة من الجملة التي وردت فيها فعلاً.
  const m = hit.map((s) => latinDigits(s).match(PENALTY)).find(Boolean);
  const penalty = m ? roundMoney((Number(m[1]) * Number(m[2])) / 100) : null;
  return { evidence, penalty };
}

/**
 * يقارن جملة النموذج بجملة العقد: لا يعكس الشرط (المصدر «أقل من 48 ساعة» والنموذج «قبل 48 ساعة»)،
 * ولا يدّعي استرداداً لا تذكره جملة الإلغاء نفسها (ذكر «التأمين مسترد» في جملة أخرى لا يكفي).
 */
export function checkCancellation(modelText: string, source: string | null): CancellationCheck {
  if (source === null) return { evidence: null, penalty: null, verified: null };
  const clause = cancellationClause(source);
  const said = modelText.trim();
  // لا شرط في العقد: «غير مذكور» صحيح بلا تحذير؛ أما شروط يدّعيها النموذج فتُعلَّم غير موجودة في النص.
  if (!clause) return { evidence: null, penalty: null, verified: !said || NOT_STATED.test(foldText(said)) || NOT_STATED.test(said) ? true : false };
  if (!said) return { ...clause, verified: false };
  const reversed = WITHIN.test(clause.evidence) && !WITHIN.test(said);
  const inventedRefund = REFUND.test(said) && !REFUND.test(clause.evidence);
  return { ...clause, verified: !reversed && !inventedRefund };
}

const DATE_WORD = /\bdates?\b|تاريخ/i;
const TIME_WORD = /\btimes?\b|وقت|توقيت|ساعة|ساعه/i;
const HAS_TIME = /\b\d{1,2}:\d{2}\b|\b\d{1,2}\s*(?:am|pm)\b|o'?clock|الساعه\s*\d|\d\s*(?:صباحا|مساء)/;

/** يحذف «التاريخ» من النواقص إن كان مكتوباً، ويُبقي «الوقت» وحده إن لم يُكتب. */
export function fixMissing(missing: string[], source: string | null, today: string): string[] {
  if (source === null) return missing;
  const t = foldText(latinDigits(source));
  const hasDate = explicitDates(source, today).length > 0;
  const hasTime = HAS_TIME.test(t);
  const out: string[] = [];
  for (const item of missing) {
    const date = DATE_WORD.test(item);
    const time = TIME_WORD.test(item);
    if (date && hasDate) {
      if (time && !hasTime) out.push(/[؀-ۿ]/.test(item) ? 'وقت بدء الفعالية وانتهائها' : 'Event start and end time');
      continue;
    }
    if (time && !date && hasTime) continue;
    out.push(item);
  }
  return [...new Set(out)];
}

/** «200 جد» → «200 دينار»: النموذج يختصر JOD خطأً. لا يمس الاقتباسات الحرفية. */
export function fixCurrency(text: string): string {
  return text
    .replace(/(\d[\d.,]*)\s*جد(?![\p{L}])/gu, '$1 دينار')
    .replace(/(?<![\p{L}])جد(?=\s*\d)/gu, 'دينار');
}

/** يطبّق كل التدقيقات على نتيجة النموذج. source = النص المحلَّل (null للصور). */
export function reviewContract(a: ContractAnalysis, source: string | null, today: string): ContractAnalysis {
  const fix = (x: string) => fixCurrency(x);
  const cancellation = fix(a.cancellation);
  return {
    ...a,
    lines: a.lines.map((l) => ({ ...l, kind: classifyContractLine(l.description, l.kind, l.amount) })),
    summary: fix(a.summary),
    hiddenCosts: a.hiddenCosts.map(fix),
    risks: a.risks.map(fix),
    missing: fixMissing(a.missing.map(fix), source, today),
    cancellation,
    cancellationCheck: checkCancellation(cancellation, source),
  };
}
