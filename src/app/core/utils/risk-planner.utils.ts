import {
  Booking,
  EventPlan,
  Order,
  Product,
  Rental,
  RequestKind,
  RequestStatus,
  ServiceItem,
} from '../models';
import type { EventBudget, EventRequest } from '../services/event-planning.service';
import { eventMetrics } from './ai-tools.utils';
import { wordMatches } from './ai-shopping.utils';
import { itemTypeOf, requestedTypes } from './item-types.utils';
import { roundMoney } from './money.utils';

/**
 * مخطط المخاطر والطوارئ (الميزة 20): الكود يكتشف المخاطر من بيانات الفعالية وطلباتها،
 * والنموذج يكتب خطة بديلة لكل خطر. لا يوجد مصدر طقس حقيقي، فخطر الطقس موسمي فقط
 * ويظهر للأماكن المفتوحة.
 */
export type RiskKind =
  | 'failed'
  | 'unconfirmed'
  | 'uncovered'
  | 'delivery'
  | 'dateMismatch'
  | 'capacity'
  | 'budget'
  | 'tasks'
  | 'singleSupplier'
  | 'weatherRain'
  | 'weatherHeat';

export type RiskLevel = 'high' | 'medium' | 'low';

export interface EventRisk {
  /** معرّف ثابت داخل التحليل (R1، R2 ...) يربط الخطر بخطة النموذج. */
  id: string;
  kind: RiskKind;
  level: RiskLevel;
  /** قيم نص الترجمة (اسم العنصر، العدد، الأيام ...). */
  params: Record<string, string | number>;
  /** تصنيف العنصر المعني: لاقتراح مورّدين بدلاء. */
  categoryId?: string;
  /** المورّد الحالي: يُستبعد من البدائل. */
  ownerId?: string;
  /** الطلب المعني، لرابط تفاصيله. */
  request?: { kind: RequestKind; id: string };
}

export interface RiskInput {
  event: EventPlan;
  requests: EventRequest[];
  budget: EventBudget;
  /** اسم العنصر في الطلب (منتج أو خدمة). */
  titleOf: (x: EventRequest) => string;
  /** تصنيف العنصر في الطلب، إن عُرف. */
  categoryOf: (x: EventRequest) => string | undefined;
  today?: string;
}

const FAILED: RequestStatus[] = ['Rejected', 'Expired', 'Cancelled'];
const WAITING: RequestStatus[] = ['Pending', 'AwaitingPayment'];
const LEVEL_ORDER: Record<RiskLevel, number> = { high: 0, medium: 1, low: 2 };

/** كلمات تدل على مكان مفتوح (عربي وإنجليزي). */
const OUTDOOR =
  /(outdoor|outside|garden|rooftop|roof|beach|park|open[- ]air|terrace|حديق|خارجي|مفتوح|سطح|شاطئ|بحر|منتزه|تراس|مزرع)/i;

export function isOutdoor(e: Pick<EventPlan, 'location' | 'description'>): boolean {
  return OUTDOOR.test(`${e.location ?? ''} ${e.description ?? ''}`);
}

export function ownerOf(x: EventRequest): string {
  return x.kind === 'booking' ? (x.r as Booking).providerId : (x.r as Order).companyId;
}

/** شدة خطر مرتبط بالوقت: كلما اقترب الموعد زادت. */
function byDays(daysLeft: number, high = 7, medium = 21): RiskLevel {
  return daysLeft <= high ? 'high' : daysLeft <= medium ? 'medium' : 'low';
}

/** يكتشف مخاطر فعالية قادمة. فعالية انتهت = لا مخاطر. الترتيب: الأشد أولاً. */
export function detectRisks(input: RiskInput): EventRisk[] {
  const { event: e, requests, budget } = input;
  const daysLeft = eventMetrics(e, input.today).daysLeft;
  if (daysLeft < 0) return [];
  const out: Omit<EventRisk, 'id'>[] = [];
  const active = requests.filter((x) => !FAILED.includes(x.r.status));
  const linkedIds = new Set(e.requirements.map((q) => q.linkedId).filter(Boolean));
  const activeCategories = new Set(active.map(input.categoryOf).filter(Boolean));
  const ref = (x: EventRequest) => ({ kind: x.kind, id: x.r.id });

  for (const x of requests) {
    const title = input.titleOf(x);
    const common = { categoryId: input.categoryOf(x), ownerId: ownerOf(x), request: ref(x) };
    if (FAILED.includes(x.r.status)) {
      // طلب فشل ولم يُعوَّض: احتياج مرتبط به، أو لا طلب نشط آخر من التصنيف نفسه.
      const replaced = !!common.categoryId && activeCategories.has(common.categoryId);
      if (linkedIds.has(x.r.id) || !replaced) {
        out.push({
          kind: 'failed',
          level: 'high',
          params: { title, status: x.r.status },
          ...common,
        });
      }
      continue;
    }
    if (WAITING.includes(x.r.status)) {
      out.push({
        kind: 'unconfirmed',
        level: daysLeft <= 7 ? 'high' : 'medium',
        params: { title, status: x.r.status },
        ...common,
      });
    }
    if (x.kind === 'rental') {
      const r = x.r as Rental;
      // التسليم يوم الفعالية أو بعده: أي تأخير يضيّع الموعد.
      if (r.status === 'Confirmed' && r.startDate.slice(0, 10) >= e.date) {
        out.push({
          kind: 'delivery',
          level: r.startDate.slice(0, 10) > e.date ? 'high' : 'medium',
          params: { title, date: r.startDate.slice(0, 10) },
          ...common,
        });
      }
    } else if (x.kind === 'order') {
      if (x.r.status === 'Confirmed' && daysLeft <= 2) {
        out.push({ kind: 'delivery', level: 'high', params: { title, date: e.date }, ...common });
      }
    } else {
      const b = x.r as Booking;
      if (b.date !== e.date) {
        out.push({
          kind: 'dateMismatch',
          level: 'high',
          params: { title, date: b.date },
          ...common,
        });
      }
      if (b.serviceType === 'venue' && b.guests < e.attendees) {
        out.push({
          kind: 'capacity',
          level: 'high',
          params: { title, guests: b.guests, attendees: e.attendees },
          ...common,
        });
      }
    }
  }

  for (const q of e.requirements) {
    if (q.status !== 'Needed') continue;
    out.push({
      kind: 'uncovered',
      level: byDays(daysLeft),
      params: { title: q.title, n: q.quantity, days: daysLeft },
      categoryId: q.categoryId,
    });
  }

  if (budget.budget > 0) {
    const planned = roundMoney(budget.committed + budget.pending);
    const ratio = planned / budget.budget;
    if (ratio > 1) {
      out.push({
        kind: 'budget',
        level: 'high',
        params: { amount: roundMoney(planned - budget.budget), percent: Math.round(ratio * 100) },
      });
    } else if (ratio >= 0.9) {
      out.push({
        kind: 'budget',
        level: 'medium',
        params: { amount: 0, percent: Math.round(ratio * 100) },
      });
    }
  }

  const tasks = e.tasks ?? [];
  const open = tasks.filter((t) => !t.done).length;
  if (tasks.length && open && daysLeft <= 7 && open / tasks.length > 0.5) {
    out.push({ kind: 'tasks', level: 'medium', params: { n: open, days: daysLeft } });
  }

  if (active.length >= 3) {
    const counts = new Map<string, number>();
    for (const x of active) counts.set(ownerOf(x), (counts.get(ownerOf(x)) ?? 0) + 1);
    const [owner, n] = [...counts].sort((a, b) => b[1] - a[1])[0];
    if (n / active.length >= 0.6) {
      out.push({
        kind: 'singleSupplier',
        level: 'low',
        params: { n, total: active.length },
        ownerId: owner,
      });
    }
  }

  if (isOutdoor(e)) {
    const month = Number(e.date.slice(5, 7));
    if ([11, 12, 1, 2, 3].includes(month)) {
      out.push({ kind: 'weatherRain', level: 'medium', params: {} });
    } else if ([6, 7, 8].includes(month)) {
      out.push({ kind: 'weatherHeat', level: 'medium', params: {} });
    }
  }

  return out
    .map((r, i) => ({ r, i }))
    .sort((a, b) => LEVEL_ORDER[a.r.level] - LEVEL_ORDER[b.r.level] || a.i - b.i)
    .map(({ r }, i) => ({ ...r, id: `R${i + 1}` }));
}

/** وصف الخطر بالإنجليزية للنموذج (الأرقام من الكود). */
export function riskFact(r: EventRisk): string {
  const p = r.params;
  const text: Record<RiskKind, string> = {
    failed: `The request for "${p['title']}" ended as ${p['status']}; this part of the event has no supplier now.`,
    unconfirmed: `The request for "${p['title']}" is still ${p['status']} (not confirmed by the supplier or not paid).`,
    uncovered: `Requirement "${p['title']}" (quantity ${p['n']}) has no supplier yet, ${p['days']} days before the event.`,
    delivery: `Rental "${p['title']}" is delivered on ${p['date']}, the event day or later; any delivery delay hits the event.`,
    dateMismatch: `Booking "${p['title']}" is on ${p['date']}, not on the event date.`,
    capacity: `Venue booking "${p['title']}" is for ${p['guests']} guests but the event expects ${p['attendees']}.`,
    budget: `Planned spending is ${p['percent']}% of the budget${p['amount'] ? `, over by ${p['amount']}` : ''}.`,
    tasks: `${p['n']} preparation tasks are still open with ${p['days']} days left.`,
    singleSupplier: `${p['n']} of ${p['total']} active requests depend on one supplier.`,
    weatherRain:
      'The event looks outdoors and falls in the rainy season (seasonal risk, not a forecast).',
    weatherHeat:
      'The event looks outdoors and falls in the hot summer months (seasonal risk, not a forecast).',
  };
  return `${r.id} [${r.level}] ${text[r.kind]}`;
}

export interface BackupOption {
  type: 'product' | 'service';
  id: string;
  name: string;
  ownerId: string;
  ratingAvg: number;
  link: unknown[];
}

/**
 * بدائل حقيقية لخطر مرتبط بتصنيف: عناصر من نفس التصنيف لمورّدين معتمدين آخرين،
 * الأعلى تقييماً أولاً. لا بدائل لخطر بلا تصنيف.
 */
export function backupOptions(
  risk: Pick<EventRisk, 'categoryId' | 'ownerId'> & Partial<Pick<EventRisk, 'params'>>,
  products: Product[],
  services: ServiceItem[],
  approved: Set<string>,
  limit = 3,
): BackupOption[] {
  if (!risk.categoryId) return [];
  const ok = (owner: string) => approved.has(owner) && owner !== risk.ownerId;
  const fromProducts = products
    .filter((p) => p.categoryId === risk.categoryId && ok(p.companyId))
    .map((p): BackupOption => ({
      type: 'product',
      id: p.id,
      name: p.name,
      ownerId: p.companyId,
      ratingAvg: p.ratingAvg ?? 0,
      link: ['/products', p.id],
    }));
  const fromServices = services
    .filter((s) => s.categoryId === risk.categoryId && ok(s.providerId))
    .map((s): BackupOption => ({
      type: 'service',
      id: s.id,
      name: s.name,
      ownerId: s.providerId,
      ratingAvg: s.ratingAvg ?? 0,
      link: [
        s.type === 'venue' ? '/venues' : s.type === 'catering' ? '/catering' : '/services',
        s.id,
      ],
    }));
  // التصنيف قد يجمع أشياء مختلفة (صوت وإضاءة): ما يطابق اسم العنصر نصاً أولى،
  // والتصنيف وحده احتياطي حين لا يطابق شيء.
  const words = String(risk.params?.['title'] ?? '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 1);
  const all = [...fromProducts, ...fromServices];
  // البند له نوع معروف (طاولات، كراسي…): البديل من النوع نفسه فقط، ولا رجوع للتصنيف كله
  // (الأثاث يجمع الكراسي والطاولات). بلا بديل من نفس النوع: لا نقترح شيئاً خاطئاً.
  const wanted = requestedTypes(words);
  if (wanted.size) {
    return all
      .filter((o) => {
        const t = itemTypeOf(o.name);
        return !!t && wanted.has(t);
      })
      .sort((a, b) => b.ratingAvg - a.ratingAvg)
      .slice(0, limit);
  }
  const named = words.length ? all.filter((o) => wordMatches(o.name, words) > 0) : [];
  return (named.length ? named : all).sort((a, b) => b.ratingAvg - a.ratingAvg).slice(0, limit);
}

/**
 * ينظّف نص خطة من النموذج قبل عرضه:
 * - يحذف المعرّفات والمستويات الداخلية («R7 [medium]») التي تسرّبت من الوقائع المرسلة.
 * - «اليوم التالي/غداً/tomorrow» تصبح تاريخ الحدث نفسه إلا إن كان الحدث فعلاً بعد يوم واحد:
 *   النماذج الصغيرة تكتب «اليوم التالي» لأي موعد.
 */
export function cleanRiskText(text: string, eventDate: string, daysLeft: number | null): string {
  let t = text
    .replace(/\(?\bR\d{1,3}\b\)?\s*(?:\[(?:low|medium|high|critical)\])?\s*[:：-]?\s*/gi, '')
    .replace(/\[(?:low|medium|high|critical)\]\s*/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (daysLeft !== 1 && eventDate) {
    t = t
      .replace(/(?:في|ب)?\s*اليوم التالي|غدا[ًا]?|بكرا|بكرة/g, (m) => `${/^(?:في|ب)/.test(m.trim()) ? 'في ' : ''}${eventDate}`)
      .replace(/\b(?:on |by )?(?:the next day|tomorrow)\b/gi, (m) => `${/^(on|by)/i.test(m) ? m.split(' ')[0] + ' ' : 'on '}${eventDate}`);
  }
  return t;
}

/** يحذف الخطوات المكررة (نفس المعنى بصياغة قريبة جداً). */
export function dedupeSteps(steps: string[]): string[] {
  const seen: string[] = [];
  const key = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, '')
      .split(/\s+/)
      .filter((w) => w.length > 2);
  return steps.filter((s) => {
    const k = key(s);
    const dup = seen.some((prev) => {
      const a = new Set(prev.split(' '));
      const shared = k.filter((w) => a.has(w)).length;
      return shared / Math.max(1, Math.min(a.size, k.length)) >= 0.8;
    });
    if (!dup) seen.push(k.join(' '));
    return !dup;
  });
}
