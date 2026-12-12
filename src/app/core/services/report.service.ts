import { inject, Injectable, Injector } from '@angular/core';
import { AuthService } from './auth.service';
import { blockHtml, footerHtml, headerHtml, ReportDoc, safeFileName } from '../utils/report.utils';

const PAGE_W = 210;
const PAGE_H = 297;
const MARGIN = 10;
const GAP = 3;
/** عرض الورقة بالبكسل عند الرسم: A4 بدقة 96. */
const RENDER_W = 794;

/**
 * يحوّل تقرير أي أداة ذكاء اصطناعي إلى PDF يُحمَّل مباشرة. [الدليل: ReportService]
 * الرسم داخل المتصفح (html2canvas) لأن خطوط jsPDF لا تشكّل العربية. كل كتلة تُرسم منفصلة
 * وتُوزَّع على الصفحات، فلا ينقطع نص بين صفحتين. لا يُرسَل شيء لأي خادم.
 */
@Injectable({ providedIn: 'root' })
export class ReportService {
  private readonly injector = inject(Injector);

  async downloadPdf(doc: ReportDoc): Promise<void> {
    const pdf = await this.buildPdf(doc);
    pdf.save(`${safeFileName(doc.fileName)}.pdf`);
  }

  /** يبني ملف PDF دون حفظه (للاختبار ولأي استخدام آخر). */
  async buildPdf(doc: ReportDoc): Promise<import('jspdf').jsPDF> {
    const [{ jsPDF, GState }, html2canvas] = await Promise.all([
      import('jspdf'),
      import('html2canvas').then((m) => m.default),
    ]);
    const host = document.createElement('div');
    host.dir = doc.lang === 'ar' ? 'rtl' : 'ltr';
    host.lang = doc.lang;
    host.style.cssText = `position:fixed;top:0;left:-10000px;box-sizing:border-box;width:${RENDER_W}px;padding:0 ${Math.round(MARGIN * 3.78)}px;background:#fff;color:#0f172a;font-family:inherit;pointer-events:none`;
    document.body.appendChild(host);
    try {
      const parts = [headerHtml(doc), ...doc.blocks.map(b => blockHtml(b)), footerHtml(doc)]
        .map(html => doc.brand === 'rattiva' ? html.replaceAll('#4f46e5', '#4c2030').replaceAll('#f1f5f9', '#f4f0f2') : html);
      const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
      let y = MARGIN;
      for (const html of parts) {
        host.innerHTML = `<div style="padding:2px 0">${html}</div>`;
        await this.imagesReady(host);
        const canvas = await html2canvas(host, { scale: 2, backgroundColor: '#ffffff', useCORS: true, logging: false });
        const imgW = PAGE_W;
        const scaleMm = (canvas.height / canvas.width) * PAGE_W;
        // الكتلة أطول من صفحة كاملة: تُقصّ على شرائح.
        if (scaleMm > PAGE_H - MARGIN * 2) {
          const sliceH = Math.floor(((PAGE_H - MARGIN * 2) / PAGE_W) * canvas.width);
          for (let top = 0; top < canvas.height; top += sliceH) {
            const h = Math.min(sliceH, canvas.height - top);
            const part = document.createElement('canvas');
            part.width = canvas.width;
            part.height = h;
            part.getContext('2d')!.drawImage(canvas, 0, top, canvas.width, h, 0, 0, canvas.width, h);
            if (y > MARGIN) {
              pdf.addPage();
              y = MARGIN;
            }
            pdf.addImage(part.toDataURL('image/jpeg', 0.92), 'JPEG', 0, y, imgW, (h / canvas.width) * PAGE_W);
            y += (h / canvas.width) * PAGE_W + GAP;
          }
          continue;
        }
        if (y + scaleMm > PAGE_H - MARGIN && y > MARGIN) {
          pdf.addPage();
          y = MARGIN;
        }
        pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, y, imgW, scaleMm);
        y += scaleMm + GAP;
      }
      // علامة مائية باسم الشركة فوق كل صفحة. تُرسم على canvas لا بخط jsPDF، فيصحّ الاسم العربي.
      const mark = this.watermarkPng(this.companyName());
      for (let i = 1; i <= pdf.getNumberOfPages(); i++) {
        pdf.setPage(i);
        pdf.addImage(mark, 'PNG', 0, 0, PAGE_W, PAGE_H);
      }
      return pdf;
    } finally {
      host.remove();
    }
  }

  /** اسم شركة الحساب الحالي؛ يُحلّ عند الحاجة فلا يلزم AuthService لبناء الخدمة. */
  private companyName(): string {
    try {
      return this.injector.get(AuthService).currentUser()?.business?.name?.trim() || 'Rattiva';
    } catch {
      return 'Rattiva';
    }
  }

  /** صفحة A4 شفافة عليها الاسم مائلاً بلون خافت. */
  private watermarkPng(text: string): string {
    const c = document.createElement('canvas');
    c.width = 794;
    c.height = 1123;
    const g = c.getContext('2d')!;
    g.translate(c.width / 2, c.height / 2);
    g.rotate(-Math.PI / 4);
    g.fillStyle = 'rgba(76,32,48,0.12)';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const size = Math.min(130, 1000 / text.length);
    g.font = `700 ${size}px Tahoma, Arial, sans-serif`;
    g.fillText(text, 0, 0);
    return c.toDataURL('image/png');
  }

  private imagesReady(host: HTMLElement): Promise<void> {
    const imgs = Array.from(host.querySelectorAll('img'));
    return Promise.all(
      imgs.map((i) => (i.complete ? Promise.resolve() : new Promise<void>((r) => { i.onload = i.onerror = () => r(); }))),
    ).then(() => undefined);
  }
}
