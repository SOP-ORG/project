import { Injectable } from '@angular/core';

export interface ExportColumn<T> {
  /** مفتاح العمود في الصف. */
  key: keyof T & string;
  /** العنوان الظاهر (نص جاهز، لا مفتاح ترجمة: المتصل يترجمه). */
  header: string;
}

/**
 * تصدير الجداول إلى Excel و PDF. [الدليل: ExportService]
 * - المكتبات ثقيلة، فتُحمَّل كسولاً بـ import() داخل كل دالة حتى لا تدخل الحزمة الأولى.
 * - **حدود العربية في PDF:** خطوط jsPDF المدمجة لا تدعم تشكيل العربية، فتظهر الحروف
 *   منفصلة أو مقلوبة. لذلك عناوين أعمدة PDF يُفضّل أن تُمرَّر بالإنجليزية، أو يُصدَّر
 *   المحتوى العربي إلى Excel الذي يدعمه كاملاً. [قرار موثّق في التقرير]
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

  /**
   * تصدير صفوف إلى PDF بجدول. العناوين يُفضّل أن تكون إنجليزية (انظر ملاحظة الصنف).
   */
  async toPdf<T extends Record<string, unknown>>(
    fileName: string,
    title: string,
    columns: ExportColumn<T>[],
    rows: T[],
  ): Promise<void> {
    const { jsPDF } = await import('jspdf');
    const autoTable = (await import('jspdf-autotable')).default;
    const doc = new jsPDF();
    doc.setFontSize(14);
    doc.text(title, 14, 16);
    autoTable(doc, {
      startY: 22,
      head: [columns.map((c) => c.header)],
      body: rows.map((row) => columns.map((c) => this.cell(row[c.key]))),
      styles: { fontSize: 9 },
    });
    doc.save(this.withExt(fileName, 'pdf'));
  }

  private cell(value: unknown): string {
    if (value === null || value === undefined) return '';
    return String(value);
  }

  private withExt(name: string, ext: string): string {
    return name.endsWith(`.${ext}`) ? name : `${name}.${ext}`;
  }
}
