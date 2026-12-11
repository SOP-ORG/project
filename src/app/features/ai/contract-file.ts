import { clampContractText, cleanExtractedText, docxXmlToText } from '../../core/utils/contract-text.utils';
import { loadAndDownscale } from './image-load';

/** ما استُخرج من الملف: نص يُحلَّل مباشرة، أو صور (ملف ممسوح ضوئياً) يقرؤها نموذج الرؤية. */
export type ContractSource =
  | { kind: 'text'; name: string; size: number; text: string; truncated: boolean; chars: number; pages?: number }
  | { kind: 'images'; name: string; size: number; images: string[]; pages?: number };

export type ContractFileErrorCode = 'type' | 'size' | 'empty' | 'read';

export class ContractFileError extends Error {
  constructor(readonly code: ContractFileErrorCode) {
    super(code);
  }
}

export const MAX_FILE_BYTES = 10 * 1024 * 1024;
/** أقصى عدد صفحات تُحوَّل إلى صور لملف PDF ممسوح ضوئياً. */
const MAX_SCAN_PAGES = 3;
/** ملف فيه حروف أقل من هذا يُعدّ ممسوحاً ضوئياً (لا نص حقيقي). */
const MIN_TEXT_CHARS = 40;

const IMAGE_EXT = /\.(jpe?g|png|webp|gif|bmp)$/i;

type FileKind = 'pdf' | 'docx' | 'text' | 'image';

function kindOf(file: File): FileKind | null {
  const n = file.name.toLowerCase();
  if (file.type === 'application/pdf' || n.endsWith('.pdf')) return 'pdf';
  if (n.endsWith('.docx') || file.type.includes('wordprocessingml')) return 'docx';
  if (file.type.startsWith('image/') || IMAGE_EXT.test(n)) return 'image';
  if (file.type.startsWith('text/') || /\.(txt|md|csv|rtf)$/.test(n)) return 'text';
  return null;
}

/** يقرأ ملف عقد أو عرض سعر ويحوّله إلى نص (أو صور إن كان ممسوحاً). كله داخل المتصفح. */
export async function readContractFile(file: File): Promise<ContractSource> {
  const kind = kindOf(file);
  if (!kind) throw new ContractFileError('type');
  if (file.size > MAX_FILE_BYTES) throw new ContractFileError('size');
  if (!file.size) throw new ContractFileError('empty');
  try {
    switch (kind) {
      case 'image': {
        // دقة أعلى من بقية الأدوات: الخط الصغير في العقود يحتاج وضوحاً ليقرأه النموذج.
        const url = await loadAndDownscale(file, 1600);
        return { kind: 'images', name: file.name, size: file.size, images: [stripPrefix(url)] };
      }
      case 'docx':
        return textSource(file, await readDocx(file));
      case 'pdf':
        return await readPdf(file);
      default:
        return textSource(file, cleanExtractedText(await file.text()));
    }
  } catch (err) {
    if (err instanceof ContractFileError) throw err;
    throw new ContractFileError('read');
  }
}

function textSource(file: File, raw: string, pages?: number): ContractSource {
  if (raw.length < 5) throw new ContractFileError('empty');
  const { text, truncated, chars } = clampContractText(raw);
  return { kind: 'text', name: file.name, size: file.size, text, truncated, chars, pages };
}

function stripPrefix(dataUrl: string): string {
  const i = dataUrl.indexOf(',');
  return i >= 0 ? dataUrl.slice(i + 1) : dataUrl;
}

async function readDocx(file: File): Promise<string> {
  const { unzipSync, strFromU8 } = await import('fflate');
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter: (f) => f.name === 'word/document.xml',
  });
  const xml = files['word/document.xml'];
  if (!xml) throw new ContractFileError('read');
  return docxXmlToText(strFromU8(xml));
}

async function readPdf(file: File): Promise<ContractSource> {
  const [pdfjs, worker] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs'),
  ]);
  // تشغيل العامل على الخيط الرئيسي: لا ملف أصول يُنسخ ولا إعداد بناء. عقد من بضع صفحات يكفيه.
  (globalThis as { pdfjsWorker?: unknown }).pdfjsWorker = worker;
  pdfjs.GlobalWorkerOptions.workerSrc ||= 'pdf.worker.min.mjs';
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  try {
    const parts: string[] = [];
    for (let i = 1; i <= doc.numPages && parts.join('').length < 60000; i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      let line = '';
      for (const item of content.items) {
        if (!('str' in item)) continue;
        line += item.str + (item.hasEOL ? '\n' : ' ');
      }
      parts.push(line);
    }
    const text = cleanExtractedText(parts.join('\n'));
    if (text.length >= MIN_TEXT_CHARS) return textSource(file, text, doc.numPages);
    // ملف ممسوح ضوئياً: نحوّل أول صفحاته إلى صور ليقرأها نموذج الرؤية.
    const images: string[] = [];
    for (let i = 1; i <= Math.min(doc.numPages, MAX_SCAN_PAGES); i++) {
      const page = await doc.getPage(i);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: Math.min(2, 1600 / Math.max(base.width, base.height)) });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      await page.render({ canvas, viewport }).promise;
      images.push(stripPrefix(canvas.toDataURL('image/jpeg', 0.85)));
    }
    if (!images.length) throw new ContractFileError('empty');
    return { kind: 'images', name: file.name, size: file.size, images, pages: doc.numPages };
  } finally {
    void doc.destroy();
  }
}
