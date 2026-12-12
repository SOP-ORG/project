import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';
import { ReportDoc, ReportBlock } from '../../../core/utils/report.utils';
import { ReportService } from '../../../core/services/report.service';
import { foldText } from '../../../core/utils/text.utils';

export function wantsPageReport(text: string): boolean {
  const t = foldText(text);
  return /نزل|نزلي|نزللي|تحميل|حمل|صدر|تصدير|download|export|save|اعمل.*تقرير|حول.*تقرير/.test(t) &&
    /تقرير|تقارير|بيانات|جدول|report|pdf|data|table/.test(t) &&
    !/(?:^|\s)(?:لا|مش|don't|do not)(?:\s|$)/.test(t);
}

function visible(element: Element): boolean {
  return !!element.getClientRects().length && !element.closest('[hidden],[aria-hidden="true"],app-ai-secretary');
}
function text(element: Element): string {
  const clone = element.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('input,textarea,select,mat-icon,svg,script,style,[hidden],[aria-hidden="true"],[contenteditable]').forEach(e => e.remove());
  const walker = element.ownerDocument.createTreeWalker(clone, NodeFilter.SHOW_TEXT);
  const parts: string[] = [];
  while (walker.nextNode()) parts.push(walker.currentNode.textContent ?? '');
  return parts.join(' ').replace(/\s+/g, ' ').trim();
}

/** Snapshot only the currently rendered data. Never queries additional pages or APIs. */
export function pageReport(root: HTMLElement, lang: 'ar' | 'en', path: string): ReportDoc | null {
  const ar = lang === 'ar';
  const title = Array.from(root.querySelectorAll('h1,h2')).find(visible)?.textContent?.trim() || (ar ? 'تقرير الصفحة' : 'Page report');
  const blocks: ReportBlock[] = [];
  const stats = Array.from(root.querySelectorAll('app-chart-stat,app-stat-card')).filter(visible);
  if (stats.length) blocks.push({type:'stats',items:stats.map(e=>({
    label:text(e.querySelector('.label') ?? e),
    value:text(e.querySelector('.value') ?? e)
  }))});
  const filters = Array.from(root.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input[type="search"],input[type="date"],select')).filter(visible)
    .filter(e=>!!e.value).map(e=>(e.getAttribute('aria-label') || e.labels?.[0]?.textContent?.trim() || e.name || e.type)+': '+(e instanceof HTMLSelectElement ? e.selectedOptions[0]?.textContent : e.value));
  const selected = Array.from(root.querySelectorAll('[role="combobox"],[role="group"] button[aria-pressed="true"]')).filter(visible).map(text).filter(Boolean);
  if (filters.length || selected.length) blocks.push({type:'list', title: ar?'العرض والفلاتر الحالية':'Current view and filters',items:[...filters,...selected]});
  for (const table of Array.from(root.querySelectorAll('table,[role="table"],[role="grid"]')).filter(visible)) {
    const rows = Array.from(table.querySelectorAll('tr,[role="row"]')).filter(visible).map(row=>Array.from(row.querySelectorAll('th,td,[role="cell"],[role="gridcell"],[role="columnheader"]')).filter(visible).map(text)).filter(row=>row.some(Boolean));
    if (!rows.length) continue;
    const header = table.querySelector('th,[role="columnheader"]');
    const head = header ? rows.shift()! : rows[0].map((_,i)=>ar?'عمود '+(i+1):'Column '+(i+1));
    const caption = table.querySelector('caption')?.textContent?.trim() || table.getAttribute('aria-label') || title;
    // Small groups keep rows intact on A4 pages and repeat the column headings.
    for(let i=0;i<rows.length;i+=6) blocks.push({type:'table',title:caption,head,rows:rows.slice(i,i+6)});
  }
  for(const list of Array.from(root.querySelectorAll('ul,ol')).filter(visible).filter(e=>!e.closest('table,[role="table"],nav'))) {
    const items = Array.from(list.children).filter(visible).map(text).filter(Boolean);
    for(let i=0;i<items.length;i+=8) blocks.push({type:'list',title:list.getAttribute('aria-label') || title,items:items.slice(i,i+8)});
  }
  for(const section of Array.from(root.querySelectorAll('dl')).filter(visible)) {
    const items = Array.from(section.querySelectorAll('dt')).filter(visible).map(dt=>({label:text(dt),value:dt.nextElementSibling?text(dt.nextElementSibling):''}));
    if(items.length) blocks.push({type:'stats',items});
  }
  for(const p of Array.from(root.querySelectorAll('p')).filter(visible).filter(e=>!e.closest('table,ul,ol,app-chart-stat,app-stat-card,app-ai-secretary'))) {
    const content=text(p);
    if(content) blocks.push({type:'text',text:content});
  }
  for(const canvas of Array.from(root.querySelectorAll('canvas')).filter(visible)) {
    try { blocks.push({type:'image',title:canvas.closest('app-chart-card')?.querySelector('h2,h3')?.textContent?.trim(),src:canvas.toDataURL('image/png')}); } catch { /* Cross-origin canvas cannot be exported. */ }
  }
  if (!blocks.length) return null;
  return {
    brand: 'rattiva',
    fileName: 'Rattiva-'+path.split('/').filter(Boolean).join('-')+'-'+new Date().toISOString().slice(0,10),
    title,
    subtitle: 'Rattiva · '+(ar?'تقرير بيانات الصفحة':'Page data report'),
    lang,
    generated: new Date().toLocaleString(ar?'ar-JO':'en-GB',{timeZone:'Asia/Amman',dateStyle:'long',timeStyle:'short'}),
    footer: ar?'يشمل البيانات المعروضة وقت التصدير فقط. البيانات في الصفحات الأخرى أو غير المحمّلة ليست ضمن التقرير.':'Includes data displayed at export time only. Other pages and unloaded records are not included.',
    blocks
  };
}

@Injectable({providedIn:'root'})
export class SecretaryReportService {
  private readonly document = inject(DOCUMENT);
  private readonly reports = inject(ReportService);
  async create(lang: 'ar'|'en', path: string): Promise<{blob:Blob;name:string}|null> {
    const root=this.document.querySelector<HTMLElement>('main');
    if(!root) return null;
    const doc=pageReport(root,lang,path);
    if(!doc) return null;
    await this.document.fonts?.ready;
    const dataLabel=lang==='ar'?'البيانات':'Data';
    doc.blocks=doc.blocks.map(block=>block.type==='list'?{
      type:'table' as const,title:block.title,head:[dataLabel],rows:block.items.map(item=>[item])
    }:block);
    const pdf=await this.reports.buildPdf(doc);
    return {blob:pdf.output('blob'),name:doc.fileName+'.pdf'};
  }
}
