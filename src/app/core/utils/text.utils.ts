/**
 * توحيد النص للبحث والمطابقة: حروف صغيرة، بلا تشكيل ولا شدة، والهمزات على الألف ألفاً،
 * والتاء المربوطة هاءً، والألف المقصورة ياءً. «إضاءة» و«اضاءه» يتطابقان.
 */
export function foldText(text: string | null | undefined): string {
  return (text ?? '')
    .toLowerCase()
    .replace(/[ً-ْـ]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}
