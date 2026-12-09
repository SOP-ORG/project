import { describe, expect, it } from 'vitest';
import { normalizeSchedule, parseSpeakers, scheduleFits } from './ai-schedule.utils';

const req = { start: '09:00', end: '13:00', speakers: ['Sara Ali', 'Omar'] };

describe('normalizeSchedule', () => {
  it('keeps valid items sorted and accepts only listed speakers', () => {
    const out = normalizeSchedule(
      {
        items: [
          { start: '10:00', end: '11:00', title: ' Talk ', speaker: 'omar' },
          { start: '09:00', end: '10:00', title: 'Opening', speaker: 'Someone Else' },
        ],
      },
      req,
    );
    expect(out).toEqual([
      { start: '09:00', end: '10:00', title: 'Opening' },
      { start: '10:00', end: '11:00', title: 'Talk', speaker: 'Omar' },
    ]);
  });

  it('clamps to the event window and drops items outside it', () => {
    const out = normalizeSchedule(
      {
        items: [
          { start: '08:00', end: '09:30', title: 'Early' },
          { start: '12:30', end: '15:00', title: 'Late' },
          { start: '14:00', end: '15:00', title: 'After' },
        ],
      },
      req,
    );
    expect(out.map((i) => [i.start, i.end])).toEqual([
      ['09:00', '09:30'],
      ['12:30', '13:00'],
    ]);
  });

  it('trims overlaps and drops zero-length, bad-time and untitled items', () => {
    const out = normalizeSchedule(
      {
        items: [
          { start: '09:00', end: '10:00', title: 'A' },
          { start: '09:30', end: '10:30', title: 'B' },
          { start: '10:00', end: '10:00', title: 'Zero' },
          { start: '25:00', end: '26:00', title: 'Bad' },
          { start: '11:00', end: '12:00', title: '  ' },
        ],
      },
      req,
    );
    expect(out.map((i) => [i.start, i.end, i.title])).toEqual([
      ['09:00', '10:00', 'A'],
      ['10:00', '10:30', 'B'],
    ]);
  });

  it('returns an empty list for a missing or malformed reply', () => {
    expect(normalizeSchedule(null, req)).toEqual([]);
    expect(normalizeSchedule({}, req)).toEqual([]);
  });
});

describe('schedule input helpers', () => {
  it('parseSpeakers splits on newline and commas, trims and dedupes', () => {
    expect(parseSpeakers('Sara, Omar\nSara،  Lina ')).toEqual(['Sara', 'Omar', 'Lina']);
    expect(parseSpeakers('  ')).toEqual([]);
  });

  it('scheduleFits needs 15 min per session and 5 per break', () => {
    expect(scheduleFits({ start: '09:00', end: '10:00', sessions: 4, breaks: 0 })).toBe(true);
    expect(scheduleFits({ start: '09:00', end: '10:00', sessions: 4, breaks: 1 })).toBe(false);
  });
});
