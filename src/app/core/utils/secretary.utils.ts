import { foldText } from './text.utils';

/** أرقام الموجز: كلها محسوبة من بيانات الحساب، لا من النموذج. */
export interface BriefingData {
  role: 'Company' | 'ServiceProvider' | 'Admin';
  name: string;
  hour: number;
  /** طلبات تنتظر قرار المالك. */
  pending: number;
  /** طلبات جارية (مؤكدة/مدفوعة/قيد التنفيذ). */
  active: number;
  /** طلبات عروض أسعار مفتوحة لم يقدّم عليها بعد. */
  openRfqs?: number;
  /** حسابات أعمال تنتظر الموافقة (للأدمن). */
  pendingBusinesses?: number;
  /** نقص طلبه العملاء ولم يجدوه (للأدمن). */
  missing?: string[];
  unread: number;
  /** الأرقام في آخر موجز، للمقارنة «منذ آخر مرة». */
  previous?: { pending: number; at: string } | null;
}

export interface BriefingLine {
  key: string;
  params?: Record<string, unknown>;
  link?: string;
}

/** سطور الموجز بالترتيب: تحية، ما تغيّر منذ آخر موجز، ثم العمل المنتظر، ثم الخاتمة. */
export function buildBriefing(d: BriefingData): BriefingLine[] {
  const base = d.role === 'Admin' ? '/admin' : d.role === 'Company' ? '/company' : '/provider';
  const ordersLink =
    d.role === 'Admin' ? '/admin/orders' : d.role === 'Company' ? '/company/orders' : '/provider/bookings';
  const lines: BriefingLine[] = [
    {
      key: `secretary.greet.${d.hour < 12 ? 'morning' : d.hour < 18 ? 'afternoon' : 'evening'}`,
      params: { name: d.name },
    },
  ];
  if (d.previous) {
    const diff = d.pending - d.previous.pending;
    lines.push(
      diff > 0
        ? { key: 'secretary.sinceMore', params: { n: diff } }
        : { key: 'secretary.sinceSame' },
    );
  }
  let work = 0;
  if (d.pending) {
    work++;
    lines.push({ key: 'secretary.pending', params: { n: d.pending }, link: ordersLink });
  }
  if (d.active) lines.push({ key: 'secretary.active', params: { n: d.active } });
  if (d.openRfqs) {
    work++;
    lines.push({ key: 'secretary.rfqs', params: { n: d.openRfqs }, link: `${base}/rfqs` });
  }
  if (d.pendingBusinesses) {
    work++;
    lines.push({
      key: 'secretary.businesses',
      params: { n: d.pendingBusinesses },
      link: '/admin/businesses',
    });
  }
  if (d.missing?.length) {
    work++;
    lines.push({
      key: 'secretary.missing',
      params: { n: d.missing.length, items: d.missing.slice(0, 3).join('، ') },
      link: '/admin/products',
    });
  }
  if (d.unread) lines.push({ key: 'secretary.unread', params: { n: d.unread } });
  lines.push({ key: work ? 'secretary.outroWork' : 'secretary.outroFree' });
  return lines;
}

/** أمر صوتي → رابط من روابط القائمة الجانبية (بالاسم المترجم) أو «موجز». */
export function matchCommand(
  text: string,
  links: { path: string; label: string }[],
): { kind: 'brief' } | { kind: 'go'; path: string } | null {
  const t = foldText(text);
  if (/(موجز|ملخص|شو عندي|ايش عندي|brief|summary|what.?s new|update me)/.test(t)) {
    return { kind: 'brief' };
  }
  let best: { path: string; score: number } | null = null;
  for (const l of links) {
    const label = foldText(l.label);
    if (!label) continue;
    const words = label.split(/\s+/).filter((w) => w.length > 2);
    const hits = t.includes(label) ? 100 : words.filter((w) => t.includes(w)).length;
    if (hits && (!best || hits > best.score)) best = { path: l.path, score: hits };
  }
  return best ? { kind: 'go', path: best.path } : null;
}
