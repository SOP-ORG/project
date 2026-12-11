export type OutputLang = 'Arabic' | 'English';

/** كتابات لا تُقبل في أي من اللغتين: صينية ويابانية وكورية وكيريلية. */
const FOREIGN = /[\u0400-\u04ff\u3000-\u9fff\uac00-\ud7af]/u;
const ARABIC_LETTER = /[\u0600-\u06ff]/gu;
const LATIN_LETTER = /[A-Za-z]/g;

/**
 * هل النص بلغة المطلوب؟ النماذج المحلية الصغيرة تخلط أحياناً كلمات صينية أو إنجليزية
 * في جملة عربية. نقبل مصطلحاً لاتينياً قصيراً (LED، JOD) ونرفض ما تغلب عليه اللاتينية.
 */
export function isInLanguage(text: string, lang: OutputLang): boolean {
  if (!text.trim()) return true;
  if (FOREIGN.test(text)) return false;
  const arabic = text.match(ARABIC_LETTER)?.length ?? 0;
  const latin = text.match(LATIN_LETTER)?.length ?? 0;
  if (lang === 'English') return arabic === 0;
  return latin === 0 || latin / (latin + arabic) < 0.25;
}

/** يحذف من الفقرة الجمل التي بلغة أخرى، ويرجع هل حذف شيئاً. */
export function keepSentencesIn(text: string, lang: OutputLang): { text: string; dropped: boolean } {
  if (isInLanguage(text, lang)) return { text, dropped: false };
  const parts = text.split(/(?<=[.!?؟。])\s+/u);
  const kept = parts.filter((s) => isInLanguage(s, lang));
  return { text: kept.join(' ').trim(), dropped: true };
}

/** أي النصوص ليست بلغة المطلوب؟ ترجع مواضعها، لإعادة كتابتها (النموذج الصغير ينسخ لغة المستند). */
export function indexesOutsideLanguage(texts: string[], lang: OutputLang): number[] {
  const out: number[] = [];
  texts.forEach((t, i) => {
    if (t.trim() && !isInLanguage(t, lang)) out.push(i);
  });
  return out;
}
