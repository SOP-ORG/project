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
const MAX_ITEMS = 40;

export function minutesToTime(total: number): string {
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** هل الوقت المتاح يكفي للجلسات والاستراحات المطلوبة؟ */
export function scheduleFits(req: Pick<ScheduleRequest, 'start' | 'end' | 'sessions' | 'breaks'>) {
  const available = timeToMinutes(req.end) - timeToMinutes(req.start);
  return available >= req.sessions * MIN_SESSION_MINUTES + req.breaks * MIN_BREAK_MINUTES;
}

/** قائمة المتحدثين من نص: سطر أو فاصلة لكل اسم، بلا تكرار، حتى 12. */
export function parseSpeakers(text: string): string[] {
  const names = text
    .split(/[\n,،]/)
    .map((s) => s.trim())
    .filter(Boolean);
  return [...new Set(names)].slice(0, 12);
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * ينظّف رد النموذج ليصير جدولاً صالحاً دائماً:
 * أوقات HH:mm صحيحة داخل نافذة الفعالية، بلا تداخل، مرتّبة، وعناوين غير فارغة.
 * المتحدث يُقبل فقط إن كان من القائمة التي أدخلها المستخدم (لا أسماء من النموذج).
 */
export function normalizeSchedule(
  raw: { items?: Partial<EventScheduleItem>[] } | null | undefined,
  req: Pick<ScheduleRequest, 'start' | 'end' | 'speakers'>,
): EventScheduleItem[] {
  const lo = timeToMinutes(req.start);
  const hi = timeToMinutes(req.end);
  const known = new Map(req.speakers.map((s) => [s.toLowerCase(), s]));

  const parsed = (raw?.items ?? [])
    .map((it) => {
      const start = String(it?.start ?? '').trim();
      const end = String(it?.end ?? '').trim();
      const title = String(it?.title ?? '')
        .trim()
        .slice(0, 120);
      if (!HHMM.test(start) || !HHMM.test(end) || !title) return null;
      const speaker = known.get(
        String(it?.speaker ?? '')
          .trim()
          .toLowerCase(),
      );
      return {
        s: Math.max(lo, timeToMinutes(start)),
        e: Math.min(hi, timeToMinutes(end)),
        title,
        speaker,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .sort((a, b) => a.s - b.s || a.e - b.e);

  const out: EventScheduleItem[] = [];
  let cursor = lo;
  for (const x of parsed) {
    const s = Math.max(x.s, cursor);
    if (x.e <= s) continue;
    out.push({
      start: minutesToTime(s),
      end: minutesToTime(x.e),
      title: x.title,
      ...(x.speaker ? { speaker: x.speaker } : {}),
    });
    cursor = x.e;
    if (out.length >= MAX_ITEMS) break;
  }
  return out;
}
