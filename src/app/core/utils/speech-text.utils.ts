/**
 * تجهيز النص للقراءة بصوت أقرب للبشر: الأصوات الآلية تتعثر بالأرقام والرموز وعلامات الاقتباس،
 * أما الكلام المنطوق فيُكتب بالحروف ويُقسَّم إلى جمل قصيرة بوقفات واضحة.
 */

const ONES = ['صفر', 'واحد', 'اثنين', 'تلات', 'أربع', 'خمس', 'ست', 'سبع', 'تمان', 'تسع', 'عشر'];
const COMPOUND_ONES = ['', 'واحد', 'اثنين', 'تلاتة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'تمانية', 'تسعة'];
const TEENS = ['عشر', 'إحدعش', 'اثنعش', 'تلتعش', 'أربعتعش', 'خمستعش', 'ستعش', 'سبعتعش', 'تمنتعش', 'تسعتعش'];
const TENS = ['', '', 'عشرين', 'تلاتين', 'أربعين', 'خمسين', 'ستين', 'سبعين', 'تمانين', 'تسعين'];

/** رقم من 0 إلى 99 بالعامية المنطوقة (للعدّ المباشر: «خمس طلبات»، «خمسة وعشرين»). */
export function spokenNumber(n: number): string {
  if (!Number.isInteger(n) || n < 0 || n > 99) return String(n);
  if (n <= 10) return ONES[n];
  if (n < 20) return TEENS[n - 10];
  const t = Math.floor(n / 10);
  const o = n % 10;
  return o === 0 ? TENS[t] : `${COMPOUND_ONES[o]} و${TENS[t]}`;
}

/** يحوّل الأعداد الصحيحة المنفردة (حتى 99) إلى كلمات، ويترك الأسعار والتواريخ والكسور كما هي. */
function speakNumbers(text: string): string {
  return text.replace(/(?<![\d.,:/\-])(\d{1,2})(?![\d%:/]|[.,]\d)/g, (_, d: string) => spokenNumber(Number(d)));
}

export function humanizeForSpeech(text: string, lang: 'ar' | 'en'): string {
  let t = text
    .replace(/[\p{Extended_Pictographic}‍️]/gu, '')
    .replace(/[«»"“”]/g, '')
    .replace(/[•#*_`]/g, ' ')
    .replace(/\s*[—–]\s*/g, '، ')
    .replace(/\s*\(([^)]{1,60})\)/g, '، $1،')
    .replace(/\s*\/\s*/g, ' أو ')
    .replace(/…/g, '...');
  if (lang === 'ar') t = speakNumbers(t);
  return t
    .replace(/،\s*،/g, '،')
    .replace(/،\s*([.!؟?])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}
