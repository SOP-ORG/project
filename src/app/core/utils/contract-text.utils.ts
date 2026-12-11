/** أدوات نصية صرفة لقراءة ملفات العقود (بلا DOM ولا مكتبات)، حتى يسهل اختبارها. */

/** أقصى عدد أحرف يُرسَل للتحليل. الباقي يُقصّ مع تنبيه للعميل. */
export const MAX_CONTRACT_CHARS = 12000;

const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&apos;': "'",
};

function decodeXml(s: string): string {
  return s
    .replace(/&(?:amp|lt|gt|quot|apos);/g, (e) => ENTITIES[e])
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)));
}

/**
 * نص ملف Word (word/document.xml): فقرة = سطر، خلية جدول = تبويب، نهاية صف = سطر.
 * الجداول مهمة في العروض لأن البنود والأسعار تكون فيها غالباً.
 */
export function docxXmlToText(xml: string): string {
  // \u0001..\u0002 = نص w:t، \u0003 = سطر جديد، \u0004 = فاصل خلية. أي مسافات أخرى بين الوسوم تُهمَل.
  const marked = xml
    .replace(/<\/w:p>\s*<\/w:tc>/g, '\u0004') // نهاية فقرة داخل خلية = فاصل خلية لا سطر جديد
    .replace(/<w:tab\s*\/>/g, '\u0004')
    .replace(/<w:br\s*\/?>/g, '\u0003')
    .replace(/<\/w:tc>/g, '\u0004')
    .replace(/<\/w:tr>/g, '\u0003')
    .replace(/<\/w:p>/g, '\u0003')
    .replace(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g, (_, t: string) => `\u0001${t}\u0002`);
  let out = '';
  for (const m of marked.matchAll(/\u0001([\s\S]*?)\u0002|\u0003|\u0004/g)) {
    out += m[0] === '\u0003' ? '\n' : m[0] === '\u0004' ? '\t' : m[1];
  }
  return cleanExtractedText(decodeXml(out));
}

/** ينظّف نصاً مستخرجاً: مسافات متكررة وأسطر فارغة كثيرة وحروف التحكم. */
export function cleanExtractedText(text: string): string {
  return text
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u0001\u0002]/g, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \u00a0]+/g, ' ')
    .replace(/ *\t[ \t]*/g, '\t')
    .replace(/\t+\n/g, '\n')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** يقصّ النص إلى الحد المسموح عند آخر نهاية جملة أو سطر قريبة، ويخبر إن قُصّ. */
export function clampContractText(
  text: string,
  max = MAX_CONTRACT_CHARS,
): { text: string; truncated: boolean; chars: number } {
  const chars = text.length;
  if (chars <= max) return { text, truncated: false, chars };
  const cut = text.slice(0, max);
  const edge = Math.max(cut.lastIndexOf('\n'), cut.lastIndexOf('. '), cut.lastIndexOf('。'));
  return { text: (edge > max * 0.8 ? cut.slice(0, edge + 1) : cut).trim(), truncated: true, chars };
}
