import { describe, it, expect } from 'vitest';
import { advisePrice } from './ai-pricing.utils';
describe('pricing advice', () => {
  it('uses observed rental durations without inventing a duration trend for sparse records', () => {
    const history = ['2026-12-01', '2026-12-02', '2026-12-03'].map((date) => ({
      date,
      units: 1,
      durationDays: 3,
    }));
    const long = advisePrice([10], 10, history, null, '2026-12-10', 10)!;
    const short = advisePrice([10], 10, history, null, '2026-12-10', 1)!;
    expect(long.averageRentalDays).toBe(3);
    expect(long.suggested).toBeLessThan(short.suggested);
    expect(
      advisePrice([10], 10, history.slice(0, 1), null, '2026-12-10', 10)!.averageRentalDays,
    ).toBeNull();
  });
  it('does not invent trends or seasonality with sparse history', () => {
    const r = advisePrice(
      [10, 20, Infinity, -3],
      15,
      [{ date: '2026-12-09', units: 1 }],
      null,
      '2026-12-10',
    )!;
    expect(r.trend).toBeNull();
    expect(r.seasonal).toBeNull();
    expect(r.suggested).toBe(15);
    expect(r.sampleCount).toBe(2);
  });
  it('caps adjustments and ignores future, invalid and negative observations', () => {
    const r = advisePrice(
      [10],
      10,
      [
        { date: '2026-12-09', units: 1000 },
        { date: '2026-11-01', units: 3 },
        { date: '2027-01-01', units: 200 },
        { date: 'bad', units: 50 },
      ],
      50,
      '2026-12-10',
    )!;
    expect(r.suggested).toBeLessThanOrEqual(12);
    expect(r.suggested).toBeGreaterThanOrEqual(8);
    expect(r.historyCount).toBe(2);
    expect(r.occupancy).toBe(1);
  });
  it('uses the real market median when no price is entered and refuses an empty baseline', () => {
    expect(advisePrice([2, 4], 0, [], null, '2026-12-10')!.suggested).toBe(3);
    expect(advisePrice([], 0, [])).toBeNull();
  });
});
