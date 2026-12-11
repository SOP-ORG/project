import { addDays } from './date.utils';
import { foldText } from './text.utils';

/** حقل نموذج يمكن للذكاء الاصطناعي تعبئته مما قاله المستخدم. */
export interface VoiceFieldSpec {
  kind: 'text' | 'textarea' | 'number' | 'date' | 'time' | 'select' | 'boolean';
  label: string;
  /** القيمة الحالية كنص (تساعد النموذج على عدم مسح ما كُتب). */
  current?: string;
  /** للقوائم: القيمة كما تُرسَل للحقل ونصها الظاهر. */
  options?: { value: string; label: string }[];
  min?: number | null;
  max?: number | null;
  maxLength?: number | null;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^\d{2}:\d{2}$/;

/** يحوّل الأرقام العربية-الهندية إلى لاتينية. */
function latinDigits(s: string): string {
  return s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
}

/** قيمة حقل واحد بعد التحقق، أو undefined إن كانت غير صالحة (فلا يُلمس الحقل). */
export function coerceFieldValue(
  value: unknown,
  f: VoiceFieldSpec,
): string | number | boolean | undefined {
  if (value === null || value === undefined || value === '') return undefined;
  switch (f.kind) {
    case 'number': {
      const n = typeof value === 'number' ? value : Number(latinDigits(String(value)).replace(/[^\d.-]/g, ''));
      if (!Number.isFinite(n)) return undefined;
      if (f.min != null && n < f.min) return f.min;
      if (f.max != null && n > f.max) return f.max;
      return n;
    }
    case 'boolean':
      return typeof value === 'boolean' ? value : undefined;
    case 'date': {
      const s = latinDigits(String(value)).trim().slice(0, 10);
      return DATE.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00`)) ? s : undefined;
    }
    case 'time': {
      const s = latinDigits(String(value)).trim();
      const m = s.match(/^(\d{1,2}):(\d{2})/);
      if (!m) return undefined;
      const t = `${m[1].padStart(2, '0')}:${m[2]}`;
      return TIME.test(t) && +m[1] < 24 && +m[2] < 60 ? t : undefined;
    }
    case 'select': {
      const s = String(value);
      const opts = f.options ?? [];
      return (
        opts.find((o) => o.value === s)?.value ??
        opts.find((o) => o.label.trim().toLowerCase() === s.trim().toLowerCase())?.value
      );
    }
    default: {
      const s = String(value).trim();
      if (!s) return undefined;
      return f.maxLength ? s.slice(0, f.maxLength) : s;
    }
  }
}

/** رد النموذج (f0, f1, ...) إلى قيم صالحة بنفس ترتيب الحقول. القيم غير الصالحة تُحذف. */
export function normalizeFormFill(
  raw: Record<string, unknown> | null | undefined,
  fields: VoiceFieldSpec[],
): Record<string, string | number | boolean | null> {
  const out: Record<string, string | number | boolean | null> = {};
  if (!raw || typeof raw !== 'object') return out;
  fields.forEach((f, i) => {
    const v = coerceFieldValue(raw[`f${i}`], f);
    if (v !== undefined) out[`f${i}`] = v;
  });
  return out;
}

/**
 * تواريخ نسبية شائعة تُحسب بالكود لا بالنموذج (النماذج الصغيرة تخطئ في السنة أحياناً):
 * «بكرا»، «بعد بكرا»، «بعد يومين/3 أيام/أسبوع/أسبوعين/شهر»، «tomorrow»، «in 2 weeks»، «next week».
 * أسماء أيام الأسبوع تُترك للنموذج.
 */
export function resolveRelativeDate(text: string, today: string): string | null {
  const t = foldText(text).replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
  const add = (days: number) => addDays(today, days);
  if (/بعد بكر[اه]|بعد غد|day after tomorrow/.test(t)) return add(2);
  if (/(^|\s)(بكر[اه]|غدا|tomorrow)(\s|$)/.test(t)) return add(1);
  const units: [RegExp, number][] = [
    [/يوم|ايام|days?/, 1],
    [/اسبوع|اسابيع|جمعه|weeks?/, 7],
    [/شهر|اشهر|شهور|months?/, 30],
  ];
  const words: [RegExp, number][] = [
    [/يومين/, 2],
    [/اسبوعين/, 14],
    [/شهرين/, 60],
  ];
  for (const [re, days] of words) {
    if (new RegExp(`(بعد|خلال)\\s+${re.source}`).test(t)) return add(days);
  }
  for (const [re, mult] of units) {
    const m =
      t.match(new RegExp(`(?:بعد|خلال|in)\\s+(\\d{1,3})\\s*(?:${re.source})`)) ??
      t.match(new RegExp(`(?:بعد|خلال|in)\\s+(?:a|one|an)?\\s*(?:${re.source})`));
    if (m) return add((m[1] ? +m[1] : 1) * mult);
  }
  return null;
}
