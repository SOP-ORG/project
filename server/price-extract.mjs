// استخراج أسعار الدينار الأردني من نتائج بحث الويب. دوال نقية تُختبر بـ node --test.

const ARABIC_DIGITS = /[٠-٩]/g;
const CURRENCY = String.raw`(?:دينار(?:اً|ا)?|دنانير|د\.?\s?أ\.?|JOD|JDs?|dinars?)`;
const NUMBER = String.raw`(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)`;
const AFTER = new RegExp(`${NUMBER}\\s*${CURRENCY}`, 'giu');
const BEFORE = new RegExp(`${CURRENCY}\\s*${NUMBER}`, 'giu');

/** يحوّل الأرقام العربية الهندية إلى لاتينية والفاصلة العربية إلى نقطة. */
export function normalizeDigits(text) {
  return String(text)
    .replace(ARABIC_DIGITS, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/٫/g, '.')
    .replace(/٬/g, ',');
}

/** كل المبالغ المكتوبة بجانب الدينار في النص، دون تكرار. */
export function extractJodPrices(text) {
  const t = normalizeDigits(text);
  const out = new Set();
  for (const re of [AFTER, BEFORE]) {
    for (const m of t.matchAll(re)) {
      const n = Number(m[1].replace(/,/g, ''));
      if (Number.isFinite(n) && n > 0 && n < 1_000_000) out.add(n);
    }
  }
  return [...out];
}

function quantile(sorted, q) {
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

const round = (n) => Math.round(n * 100) / 100;

/**
 * ملخص الأسعار: الوسيط هو السعر المقترح (لا الأرخص، لتجنّب العروض الشاذة)،
 * والنطاق بين الربع الأدنى والأعلى. يحتاج 3 أسعار على الأقل.
 */
export function summarizePrices(prices) {
  const sorted = prices.filter((n) => n > 0).sort((a, b) => a - b);
  if (sorted.length < 3) return null;
  return {
    count: sorted.length,
    median: round(quantile(sorted, 0.5)),
    low: round(quantile(sorted, 0.25)),
    high: round(quantile(sorted, 0.75)),
  };
}

/** يبني نتيجة الواجهة من نتائج Ollama: مصادر فيها أسعار فقط، وروابط http(s) فقط. */
export function buildPriceReport(results) {
  const sources = [];
  const seen = new Set();
  for (const r of results ?? []) {
    const url = typeof r?.url === 'string' ? r.url : '';
    if (!/^https?:\/\//i.test(url) || seen.has(url)) continue;
    seen.add(url);
    const prices = extractJodPrices(`${r.title ?? ''} ${r.content ?? ''}`);
    if (prices.length) sources.push({ title: String(r.title ?? url).slice(0, 160), url, prices });
  }
  const summary = summarizePrices(sources.flatMap((s) => s.prices));
  return { summary, sources: sources.slice(0, 8) };
}

/** عبارات البحث: عربية وإنجليزية، للبيع أو للإيجار في الأردن. */
export function searchQueries(name, mode) {
  const n = String(name).trim().slice(0, 100);
  return mode === 'rent'
    ? [`${n} ايجار سعر الأردن دينار`, `${n} rent price Jordan JOD`]
    : [`${n} سعر في الأردن دينار`, `${n} price in Jordan JOD`];
}
