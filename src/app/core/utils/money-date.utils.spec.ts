import { convertFromJod } from './currency.utils';
import {
  addDays,
  combineDateTime,
  daysInclusive,
  eachDate,
  hoursUntil,
  localDayOf,
  parseLocalDate,
  timeToMinutes,
  todayLocal,
  toLocalDateString,
} from './date.utils';
import { allocateProportionally, roundMoney, sumMoney } from './money.utils';

describe('money.utils [ملحق §4.4]', () => {
  it('rounds to 2 decimals including float edge cases', () => {
    expect(roundMoney(1.005)).toBe(1.01);
    expect(roundMoney(0.1 + 0.2)).toBe(0.3);
    expect(roundMoney(10)).toBe(10);
  });

  it('sums with rounding', () => {
    expect(sumMoney([0.1, 0.2, 0.3])).toBe(0.6);
  });

  it('allocates proportionally and the parts add up exactly', () => {
    const parts = allocateProportionally(100, [1, 1, 1]);
    expect(parts).toEqual([33.33, 33.33, 33.34]);
    expect(sumMoney(parts)).toBe(100);
  });

  it('allocates equally when all weights are zero', () => {
    expect(allocateProportionally(10, [0, 0])).toEqual([5, 5]);
    expect(allocateProportionally(10, [])).toEqual([]);
  });

  it('converts from JOD', () => {
    expect(convertFromJod(10, 'JOD')).toBe(10);
    expect(convertFromJod(10, 'USD')).toBeCloseTo(14.1, 5);
  });
});

describe('date.utils (local dates, not UTC) [ملحق §4.3]', () => {
  it('formats a local date without timezone shift', () => {
    expect(toLocalDateString(new Date(2026, 0, 5, 23, 30))).toBe('2026-01-05');
    expect(todayLocal(new Date(2026, 11, 31, 0, 5))).toBe('2026-12-31');
  });

  it('parses YYYY-MM-DD as local midnight', () => {
    const d = parseLocalDate('2026-03-01');
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()]).toEqual([2026, 2, 1, 0]);
  });

  it('adds days across month and year boundaries', () => {
    expect(addDays('2026-01-31', 1)).toBe('2026-02-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('counts days inclusively and lists them', () => {
    expect(daysInclusive('2026-06-01', '2026-06-01')).toBe(1);
    expect(daysInclusive('2026-06-01', '2026-06-07')).toBe(7);
    expect(eachDate('2026-06-29', '2026-07-01')).toEqual([
      '2026-06-29',
      '2026-06-30',
      '2026-07-01',
    ]);
  });

  it('handles times', () => {
    expect(timeToMinutes('09:30')).toBe(570);
    const start = combineDateTime('2026-06-10', '14:00');
    expect(hoursUntil(start, combineDateTime('2026-06-09', '14:00'))).toBe(24);
  });
});

describe('localDayOf', () => {
  it('keeps plain dates and converts ISO to the local day', () => {
    expect(localDayOf('2026-12-09')).toBe('2026-12-09');
    const iso = new Date(2026, 11, 9, 23, 30).toISOString();
    expect(localDayOf(iso)).toBe('2026-12-09');
  });
});
