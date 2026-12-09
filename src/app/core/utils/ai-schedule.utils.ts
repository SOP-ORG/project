import { EventScheduleItem } from '../models';
import { timeToMinutes } from './date.utils';

/** مدخلات مولّد الجدول الزمني (الميزة 13). */
export interface ScheduleRequest {
  start: string;
  end: string;
  sessions: number;
  breaks: number;
  speakers: string[];
}

export const MIN_SESSION_MINUTES = 15;
export const MIN_BREAK_MINUTES = 5;
const MAX_TITLE = 120;

export type ScheduleLang = 'ar' | 'en';

export const SCHEDULE_LABELS = {
  ar: {
    opening: 'الافتتاح',
    closing: 'الختام',
    coffee: 'استراحة قهوة',
    lunch: 'استراحة غداء',
    session: (n: number) => `الجلسة ${n}`,
  },
  en: {
    opening: 'Opening',
    closing: 'Closing',
    coffee: 'Coffee break',
    lunch: 'Lunch break',
    session: (n: number) => `Session ${n}`,
  },
} as const;

export function minutesToTime(total: number): string {
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

const round5 = (n: number) => Math.round(n / 5) * 5;

/** أقل وقت لازم: 15 دقيقة لكل جلسة و5 لكل استراحة. */
function minimumMinutes(r: Pick<ScheduleRequest, 'sessions' | 'breaks'>): number {
  return r.sessions * MIN_SESSION_MINUTES + r.breaks * MIN_BREAK_MINUTES;
}

/**
 * سبب عدم إمكان بناء الجدول، أو null إن أمكن:
 * time: الوقت لا يكفي. breaks: الاستراحات تقع بين الجلسات، فلا تزيد على جلسات − 1.
 */
export function scheduleProblem(
  r: Pick<ScheduleRequest, 'start' | 'end' | 'sessions' | 'breaks'>,
): 'time' | 'breaks' | null {
  if (r.breaks > Math.max(0, r.sessions - 1)) return 'breaks';
  const available = timeToMinutes(r.end) - timeToMinutes(r.start);
  return available >= minimumMinutes(r) ? null : 'time';
}

/** قائمة المتحدثين من نص: سطر أو فاصلة لكل اسم، بلا تكرار، حتى 12. */
export function parseSpeakers(text: string): string[] {
  const names = text
    .split(/[\n,،]/)
    .map((s) => s.trim())
    .filter(Boolean);
  return [...new Set(names)].slice(0, 12);
}

/** قطعة من الهيكل: جلسة (رقمها من 1) أو استراحة أو افتتاح/ختام. */
export type SlotKind = 'opening' | 'closing' | 'break' | 'session';
export interface Slot {
  kind: SlotKind;
  start: string;
  end: string;
  /** للجلسات: رقمها من 1. */
  n?: number;
  speaker?: string;
}

/**
 * يبني هيكل اليوم بالكود لا بالنموذج، فالأعداد والأوقات مضمونة:
 * يغطي من البداية إلى النهاية بلا فجوات ولا تداخل، وعدد الجلسات والاستراحات كما طُلب،
 * والمتحدثون من قائمة المستخدم فقط بالتناوب. النموذج لا يكتب إلا عناوين الجلسات.
 * يرجع [] إن لم يكفِ الوقت (scheduleProblem).
 */
export function buildScheduleSkeleton(req: ScheduleRequest): Slot[] {
  if (scheduleProblem(req)) return [];
  const lo = timeToMinutes(req.start);
  const total = timeToMinutes(req.end) - lo;

  // افتتاح وختام قصيران إن بقي وقت زائد.
  const extras = total - minimumMinutes(req) >= 40 ? 10 : 0;
  const breakLen =
    req.breaks > 0
      ? Math.max(
          MIN_BREAK_MINUTES,
          Math.min(
            45,
            round5((total * 0.12) / req.breaks),
            Math.floor((total - 2 * extras - req.sessions * MIN_SESSION_MINUTES) / req.breaks / 5) *
              5,
          ),
        )
      : 0;

  const sessionsTime = total - 2 * extras - req.breaks * breakLen;
  const base = Math.floor(sessionsTime / req.sessions / 5) * 5;
  const bonus = Math.floor((sessionsTime - base * req.sessions) / 5);
  const lengths = Array.from({ length: req.sessions }, (_, i) => base + (i < bonus ? 5 : 0));
  lengths[req.sessions - 1] += sessionsTime - lengths.reduce((a, b) => a + b, 0);

  const breakAfter = new Set(
    Array.from({ length: req.breaks }, (_, j) =>
      Math.round(((j + 1) * req.sessions) / (req.breaks + 1)),
    ),
  );

  const slots: Slot[] = [];
  let t = lo;
  const push = (kind: SlotKind, len: number, extra: Partial<Slot> = {}) => {
    slots.push({ kind, start: minutesToTime(t), end: minutesToTime(t + len), ...extra });
    t += len;
  };
  if (extras) push('opening', extras);
  lengths.forEach((len, i) => {
    const speaker = req.speakers.length ? req.speakers[i % req.speakers.length] : undefined;
    push('session', len, { n: i + 1, ...(speaker ? { speaker } : {}) });
    if (breakAfter.has(i + 1)) push('break', breakLen);
  });
  if (extras) push('closing', extras);
  return slots;
}

/** عنوان نظيف: نص غير فارغ بحد أقصى 120 حرفاً، وإلا العنوان الافتراضي. */
function cleanTitle(value: unknown, fallback: string): string {
  const t = String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_TITLE);
  return t || fallback;
}

/**
 * يدمج الهيكل مع عناوين النموذج. عناوين الجلسات الناقصة تأخذ "الجلسة n"،
 * والاستراحة بين 11:30 و14:30 تسمّى غداء وغيرها قهوة. العناوين الزائدة تُهمل.
 */
export function composeSchedule(
  slots: Slot[],
  titles: unknown,
  lang: ScheduleLang,
): EventScheduleItem[] {
  const L = SCHEDULE_LABELS[lang];
  const list = Array.isArray(titles) ? titles : [];
  return slots.map((s) => {
    let title: string;
    if (s.kind === 'opening') title = L.opening;
    else if (s.kind === 'closing') title = L.closing;
    else if (s.kind === 'break') {
      const m = timeToMinutes(s.start);
      title = m >= 11 * 60 + 30 && m <= 14 * 60 + 30 ? L.lunch : L.coffee;
    } else title = cleanTitle(list[(s.n ?? 1) - 1], L.session(s.n ?? 1));
    return {
      start: s.start,
      end: s.end,
      title,
      ...(s.speaker ? { speaker: s.speaker } : {}),
    };
  });
}
