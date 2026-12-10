import { describe, expect, it } from 'vitest';
import { downscaleDims, framesForModel, frameTimes, normalizeRoomPlan } from './ai-room.utils';

describe('ai-room.utils', () => {
  it('downscaleDims keeps the ratio and never upscales', () => {
    expect(downscaleDims(4000, 3000)).toEqual({ w: 1024, h: 768 });
    expect(downscaleDims(1500, 3000, 1000)).toEqual({ w: 500, h: 1000 });
    expect(downscaleDims(800, 600)).toEqual({ w: 800, h: 600 });
    expect(downscaleDims(0, 10)).toEqual({ w: 0, h: 0 });
  });

  it('normalizeRoomPlan clamps coordinates and cleans items', () => {
    const plan = normalizeRoomPlan({
      summary: ' Large hall ',
      placements: [
        { item: 'Stage', keywords: ['Stage', 'x'], quantity: 0, x: 50, y: 1.4, reason: 'front' },
        { item: '', keywords: [], quantity: 1, x: 0.1, y: 0.1, reason: '' },
        { item: 'Chairs', keywords: ['chair'], quantity: 99.6, x: 'bad', y: -1, reason: 'rows' },
      ],
    });
    expect(plan.summary).toBe('Large hall');
    expect(plan.placements).toHaveLength(2);
    expect(plan.placements[0]).toMatchObject({
      item: 'Stage',
      keywords: ['stage'],
      quantity: 1,
      x: 0.5,
      y: 0.97,
    });
    expect(plan.placements[1]).toMatchObject({ quantity: 100, x: 0.5, y: 0.03 });
  });

  it('normalizeRoomPlan limits to 8 placements', () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ item: `i${i}`, x: 0.5, y: 0.5 }));
    expect(normalizeRoomPlan({ placements: many }).placements).toHaveLength(8);
  });

  it('frameTimes spreads frames between 10% and 90% of the video', () => {
    expect(frameTimes(10)).toEqual([1, 3.67, 6.33, 9]);
    expect(frameTimes(10, 1)).toEqual([5]);
    expect(frameTimes(NaN)).toEqual([0]);
    expect(frameTimes(0)).toEqual([0]);
  });

  it('framesForModel puts the chosen frame first and caps the extras', () => {
    expect(framesForModel(['a', 'b', 'c', 'd'], 2)).toEqual(['c', 'a', 'b']);
    expect(framesForModel(['a'], 5)).toEqual(['a']);
    expect(framesForModel([], 0)).toEqual([]);
  });
});
