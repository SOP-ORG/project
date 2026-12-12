/**
 * نموذج التقرير القابل للتحميل (PDF) من أي أداة ذكاء اصطناعي، وبناء HTML آمن منه.
 * نبني HTML ثم نحوّله لصور في المتصفح، لأن خطوط jsPDF المدمجة لا تشكّل العربية.
 */
export type ReportTone = 'good' | 'warn' | 'bad' | 'info';

export type ReportBlock =
  | { type: 'stats'; items: { label: string; value: string; tone?: ReportTone }[] }
  | { type: 'text'; title?: string; text: string; tone?: ReportTone }
  | { type: 'list'; title: string; items: string[]; tone?: ReportTone; ordered?: boolean }
  | { type: 'table'; title?: string; head: string[]; rows: string[][]; foot?: string[][] }
  | { type: 'bars'; title: string; items: { label: string; value: number; text: string }[] }
  | { type: 'image'; title?: string; src: string };

export interface ReportDoc {
  brand?: 'rattiva';
  /** اسم الملف بلا امتداد. */
  fileName: string;
  title: string;
  subtitle?: string;
  lang: 'ar' | 'en';
  /** سطر يظهر في أسفل التقرير: تنبيه أن التحليل آلي. */
  footer: string;
  /** نص تاريخ الإنشاء الجاهز بلغة التقرير. */
  generated: string;
  blocks: ReportBlock[];
}

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapeHtml(s: string): string {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
}

const TONE: Record<ReportTone, string> = {
  good: '#15803d',
  warn: '#b45309',
  bad: '#b91c1c',
  info: '#1d4ed8',
};
const ACCENT = '#4f46e5';

function color(t?: ReportTone): string {
  return t ? TONE[t] : ACCENT;
}

function heading(title?: string, tone?: ReportTone): string {
  return title
    ? `<h2 style="margin:0 0 8px;font-size:15px;color:${color(tone)};border-inline-start:4px solid ${color(tone)};padding-inline-start:8px">${escapeHtml(title)}</h2>`
    : '';
}

/** كل كتلة تُرسم لوحدها ثم تُوزَّع على الصفحات، فلا يُقصّ نص في منتصف سطر. */
export function blockHtml(b: ReportBlock): string {
  const box = 'padding:12px 14px;border:1px solid #e5e7eb;border-radius:10px;background:#fff';
  switch (b.type) {
    case 'stats':
      return `<div style="display:flex;flex-wrap:wrap;gap:8px">${b.items
        .map(
          (i) =>
            `<div style="flex:1 1 120px;${box};background:#f8fafc"><div style="font-size:11px;color:#64748b">${escapeHtml(i.label)}</div><div style="font-size:18px;font-weight:700;color:${color(i.tone)}">${escapeHtml(i.value)}</div></div>`,
        )
        .join('')}</div>`;
    case 'text':
      return `<div style="${box}">${heading(b.title, b.tone)}<p style="margin:0;line-height:1.9;font-size:13px;white-space:pre-wrap">${escapeHtml(b.text)}</p></div>`;
    case 'list': {
      const tag = b.ordered ? 'ol' : 'ul';
      return `<div style="${box}">${heading(b.title, b.tone)}<${tag} style="margin:0;padding-inline-start:22px;font-size:13px;line-height:1.9">${b.items
        .map((x) => `<li>${escapeHtml(x)}</li>`)
        .join('')}</${tag}></div>`;
    }
    case 'table': {
      const cell = 'padding:6px 10px;border-bottom:1px solid #e5e7eb;text-align:start;font-size:12px;vertical-align:top';
      const row = (r: string[], extra = '') =>
        `<tr>${r.map((c) => `<td style="${cell};${extra}">${escapeHtml(c)}</td>`).join('')}</tr>`;
      return `<div style="${box}">${heading(b.title)}<table style="width:100%;border-collapse:collapse"><thead><tr>${b.head
        .map((h) => `<th style="${cell};background:#f1f5f9;font-weight:700">${escapeHtml(h)}</th>`)
        .join('')}</tr></thead><tbody>${b.rows.map((r) => row(r)).join('')}${(b.foot ?? [])
        .map((r) => row(r, 'font-weight:700;background:#f8fafc'))
        .join('')}</tbody></table></div>`;
    }
    case 'bars': {
      const max = Math.max(1, ...b.items.map((i) => i.value));
      return `<div style="${box}">${heading(b.title)}${b.items
        .map(
          (i) =>
            `<div style="margin:6px 0"><div style="display:flex;justify-content:space-between;font-size:12px"><span>${escapeHtml(i.label)}</span><strong>${escapeHtml(i.text)}</strong></div><div style="height:10px;background:#e5e7eb;border-radius:6px;overflow:hidden"><div style="height:100%;width:${Math.max(2, Math.round((i.value / max) * 100))}%;background:${ACCENT}"></div></div></div>`,
        )
        .join('')}</div>`;
    }
    case 'image':
      return `<div style="${box};text-align:center">${heading(b.title)}<img src="${escapeHtml(b.src)}" style="max-width:100%;max-height:420px;border-radius:8px" alt=""></div>`;
  }
}

export function headerHtml(d: ReportDoc): string {
  return `<div style="padding:18px 20px;border-radius:12px;background:${ACCENT};color:#fff">${d.brand === 'rattiva' ? '<div style="margin-bottom:14px"><img src="/images/rattiva-logo.png" alt="Rattiva" style="width:112px;height:auto;background:white;border-radius:8px;padding:8px"></div>' : ''}<div style="font-size:20px;font-weight:700">${escapeHtml(d.title)}</div>${
    d.subtitle ? `<div style="font-size:13px;opacity:.9;margin-top:4px">${escapeHtml(d.subtitle)}</div>` : ''
  }<div style="font-size:11px;opacity:.8;margin-top:6px">${escapeHtml(d.generated)}</div></div>`;
}

export function footerHtml(d: ReportDoc): string {
  return `<div style="font-size:11px;color:#64748b;text-align:center">${escapeHtml(d.footer)}</div>`;
}

/** اسم ملف آمن لكل أنظمة التشغيل (يحتفظ بالحروف العربية). */
export function safeFileName(name: string): string {
  const s = name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, '-').replace(/^-+|-+$/g, '');
  return s.slice(0, 80) || 'report';
}
