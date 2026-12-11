import { Injectable } from '@angular/core';

export interface ExportColumn<T> {
  /** مفتاح العمود في الصف. */
  key: keyof T & string;
  /** العنوان الظاهر (نص جاهز، لا مفتاح ترجمة: المتصل يترجمه). */
  header: string;
}

/** العلامة المائية: لاتينية في jsPDF (خطه لا يرسم العربية)، وعربية في مسار الطباعة. */
const WATERMARK = { latin: 'Rattiva', arabic: 'رتيفا' };

const hasArabic = (texts: string[]) => texts.some((t) => /[\u0600-\u06FF]/.test(t));

/**
 * تصدير الجداول إلى Excel و PDF. [الدليل: ExportService]
 * - المكتبات ثقيلة، فتُحمَّل كسولاً بـ import() داخل كل دالة حتى لا تدخل الحزمة الأولى.
 * - **العربية في PDF:** خطوط jsPDF المدمجة لا تشكّل العربية، فالمحتوى العربي يُطبع من المتصفح
 *   (إطار مخفي) ويختار المستخدم «حفظ كـ PDF». غيره يُنزَّل ملفاً مباشرة.
 */
@Injectable({ providedIn: 'root' })
export class ExportService {
  /** تصدير صفوف إلى ملف Excel (xlsx يدعم العربية بالكامل). */
  async toExcel<T extends Record<string, unknown>>(
    fileName: string,
    columns: ExportColumn<T>[],
    rows: T[],
  ): Promise<void> {
    const XLSX = await import('xlsx');
    const header = columns.map((c) => c.header);
    const body = rows.map((row) => columns.map((c) => this.cell(row[c.key])));
    const sheet = XLSX.utils.aoa_to_sheet([header, ...body]);
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, sheet, 'Sheet1');
    XLSX.writeFile(book, this.withExt(fileName, 'xlsx'));
  }

  /** تصدير صفوف إلى PDF بجدول (انظر ملاحظة الصنف عن العربية). */
  async toPdf<T extends Record<string, unknown>>(
    fileName: string,
    title: string,
    columns: ExportColumn<T>[],
    rows: T[],
    watermark?: string | null,
  ): Promise<void> {
    const mark = watermark?.trim() || null;
    const head = columns.map((c) => c.header);
    const body = rows.map((row) => columns.map((c) => this.cell(row[c.key])));
    if (hasArabic([title, mark ?? '', ...head, ...body.flat()])) return this.print(fileName, title, head, body, mark);

    const { jsPDF, GState } = await import('jspdf');
    const autoTable = (await import('jspdf-autotable')).default;
    const doc = new jsPDF();
    doc.setFontSize(14);
    doc.text(title, 14, 16);
    autoTable(doc, {
      startY: 22,
      head: [head],
      body,
      styles: { fontSize: 9 },
    });
    const pages = doc.getNumberOfPages();
    const w = doc.internal.pageSize.getWidth();
    const h = doc.internal.pageSize.getHeight();
    for (let i = 1; i <= pages; i++) {
      doc.setPage(i);
      doc.saveGraphicsState();
      doc.setGState(new GState({ opacity: 0.12 }));
      doc.setTextColor(76, 32, 48);
      doc.setFontSize(Math.min(90, 1100 / (mark ?? WATERMARK.latin).length));
      doc.text(mark ?? WATERMARK.latin, w / 2, h / 2, { align: 'center', angle: 45 });
      doc.restoreGraphicsState();
    }
    doc.save(this.withExt(fileName, 'pdf'));
  }

  /** الخلايا تُكتب بـ textContent، فلا تُفسَّر بيانات المستخدم كـ HTML. */
  private print(fileName: string, title: string, head: string[], body: string[][], mark: string | null): void {
    const frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    frame.style.cssText = 'position:fixed;width:0;height:0;border:0';
    document.body.appendChild(frame);
    const doc = frame.contentDocument!;
    doc.documentElement.dir = 'rtl';
    doc.documentElement.lang = 'ar';
    doc.title = fileName; // اسم الملف المقترح عند الحفظ
    const style = doc.createElement('style');
    style.textContent =
      'body{font-family:Tahoma,Arial,sans-serif}table{width:100%;border-collapse:collapse;font-size:12px}' +
      'th,td{border:1px solid #999;padding:4px 8px;text-align:start}thead{display:table-header-group}' +
      // عنصر ثابت يتكرر في كل صفحة مطبوعة
      '.wm{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:none;z-index:-1}' +
      '.wm span{font-weight:700;white-space:nowrap;color:rgba(76,32,48,.14);transform:rotate(-30deg)}';
    doc.head.appendChild(style);
    const heading = doc.createElement('h1');
    heading.textContent = title;
    const table = doc.createElement('table');
    const addRow = (parent: HTMLElement, cells: string[], tag: 'th' | 'td') => {
      const tr = parent.appendChild(doc.createElement('tr'));
      for (const text of cells) tr.appendChild(doc.createElement(tag)).textContent = text;
    };
    addRow(table.createTHead(), head, 'th');
    const tbody = table.createTBody();
    for (const row of body) addRow(tbody, row, 'td');
    const mark$ = doc.createElement('div');
    mark$.className = 'wm';
    const label = mark ?? WATERMARK.arabic;
    const span = mark$.appendChild(doc.createElement('span'));
    span.textContent = label;
    span.style.fontSize = `${Math.min(110, 900 / label.length)}px`;
    doc.body.append(mark$, heading, table);
    const view = frame.contentWindow!;
    view.addEventListener('afterprint', () => frame.remove());
    view.focus();
    view.print();
  }

  private cell(value: unknown): string {
    if (value === null || value === undefined) return '';
    return String(value);
  }

  private withExt(name: string, ext: string): string {
    return name.endsWith(`.${ext}`) ? name : `${name}.${ext}`;
  }
}
