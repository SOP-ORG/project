import { describe, expect, it } from 'vitest';
import { timeToMinutes } from './date.utils';
import {
  buildScheduleSkeleton,
  composeSchedule,
  parseSpeakers,
  ScheduleRequest,
  scheduleProblem,
} from './ai-schedule.utils';

const base: ScheduleRequest = {
  start: '09:00',
  end: '17:00',
  sessions: 4,
  breaks: 2,
  speakers: ['Sara Ali', 'Omar'],
};

/** كل قطعة تبدأ حيث تنتهي السابقة، ومن البداية إلى النهاية تماماً. */
function expectContiguous(req: ScheduleRequest) {
  const slots = buildScheduleSkeleton(req);
  expect(slots[0].start).toBe(req.start);
  expect(slots[slots.length - 1].end).toBe(req.end);
  for (let i = 1; i < slots.length; i++) expect(slots[i].start).toBe(slots[i - 1].end);
  for (const s of slots) expect(timeToMinutes(s.end)).toBeGreaterThan(timeToMinutes(s.start));
  return slots;
}

describe('buildScheduleSkeleton', () => {
  it('has exactly the requested sessions and breaks and covers the whole window', () => {
    const slots = expectContiguous(base);
    expect(slots.filter((s) => s.kind === 'session')).toHaveLength(4);
    expect(slots.filter((s) => s.kind === 'break')).toHaveLength(2);
  });

  it('never puts a break first, last or next to another break', () => {
    for (const [sessions, breaks] of [
      [2, 1],
      [3, 2],
      [5, 2],
      [7, 5],
      [10, 8],
      [6, 0],
    ]) {
      const slots = expectContiguous({ ...base, end: '20:00', sessions, breaks });
      const kinds = slots.map((s) => s.kind).filter((k) => k !== 'opening' && k !== 'closing');
      expect(kinds[0]).toBe('session');
      expect(kinds[kinds.length - 1]).toBe('session');
      expect(kinds.join(',')).not.toContain('break,break');
      expect(kinds.filter((k) => k === 'break')).toHaveLength(breaks);
    }
  });

  it('rotates only the given speakers across sessions', () => {
    const sessions = buildScheduleSkeleton(base).filter((s) => s.kind === 'session');
    expect(sessions.map((s) => s.speaker)).toEqual(['Sara Ali', 'Omar', 'Sara Ali', 'Omar']);
    const none = buildScheduleSkeleton({ ...base, speakers: [] });
    expect(none.every((s) => s.speaker === undefined)).toBe(true);
  });

  it('works for a tight window and for odd start times', () => {
    expectContiguous({ ...base, start: '10:00', end: '11:00', sessions: 4, breaks: 0 });
    expectContiguous({ ...base, start: '09:07', end: '12:41', sessions: 3, breaks: 1 });
    const tight = expectContiguous({
      ...base,
      start: '10:00',
      end: '10:35',
      sessions: 2,
      breaks: 1,
    });
    expect(tight.some((s) => s.kind === 'opening')).toBe(false);
  });

  it('returns nothing when the request cannot fit', () => {
    expect(buildScheduleSkeleton({ ...base, end: '09:30' })).toEqual([]);
    expect(buildScheduleSkeleton({ ...base, sessions: 2, breaks: 2 })).toEqual([]);
  });
});

describe('scheduleProblem', () => {
  it('flags too little time and too many breaks', () => {
    expect(scheduleProblem({ ...base, end: '10:00' })).toBe('time');
    expect(scheduleProblem({ ...base, sessions: 2, breaks: 2 })).toBe('breaks');
    expect(scheduleProblem({ ...base, sessions: 1, breaks: 1 })).toBe('breaks');
    expect(scheduleProblem(base)).toBeNull();
  });
});

describe('composeSchedule', () => {
  const slots = buildScheduleSkeleton({ ...base, sessions: 3, breaks: 1, speakers: ['Sara Ali'] });

  it('uses model titles for sessions and fixed labels for the rest', () => {
    const out = composeSchedule(slots, ['A', 'B', 'C'], 'en');
    expect(out.map((i) => i.title)).toEqual(['Opening', 'A', 'B', 'Lunch break', 'C', 'Closing']);
    expect(out.find((i) => i.title === 'A')?.speaker).toBe('Sara Ali');
  });

  it('falls back to "Session n" for missing, blank or non-string titles, and ignores extras', () => {
    const out = composeSchedule(slots, ['  ', null, 'C', 'extra', 'extra2'], 'en');
    expect(out.filter((i) => i.title.startsWith('Session')).map((i) => i.title)).toEqual([
      'Session 1',
      'Session 2',
    ]);
    expect(composeSchedule(slots, 'not an array', 'ar')[1].title).toBe('الجلسة 1');
  });

  it('caps long titles and names a morning break as coffee', () => {
    const early = buildScheduleSkeleton({ ...base, end: '12:00', sessions: 2, breaks: 1 });
    const out = composeSchedule(early, ['x'.repeat(500)], 'en');
    expect(out.find((i) => i.title.startsWith('xxx'))?.title).toHaveLength(120);
    expect(out.find((i) => i.title === 'Coffee break')).toBeTruthy();
  });
});

describe('parseSpeakers', () => {
  it('splits on newline and commas, trims and dedupes', () => {
    expect(parseSpeakers('Sara, Omar\nSara،  Lina ')).toEqual(['Sara', 'Omar', 'Lina']);
    expect(parseSpeakers('  ')).toEqual([]);
  });
});
