import { describe, expect, it } from 'vitest';
import { layoutRoom, normalizeZones, TABLE_SEATS } from './ai-layout.utils';

describe('normalizeZones', () => {
  it('falls back to default zones when the model returns nothing', () => {
    const zones = normalizeZones([]);
    expect(zones.some((z) => z.kind === 'seating')).toBe(true);
    expect(zones.reduce((s, z) => s + z.share, 0)).toBeCloseTo(100, 0);
  });

  it('clamps shares, maps unknown kinds to other, and adds a seating zone', () => {
    const zones = normalizeZones([
      { name: 'Stage', kind: 'stage', share: 500 },
      { name: 'Photo', kind: 'selfie', share: 1 },
    ]);
    expect(zones.map((z) => z.kind)).toEqual(['stage', 'other', 'seating']);
    expect(zones.reduce((s, z) => s + z.share, 0)).toBeCloseTo(100, 0);
  });
});

describe('layoutRoom', () => {
  const zones = normalizeZones([
    { name: 'Reception', kind: 'reception', share: 10 },
    { name: 'Stage', kind: 'stage', share: 20 },
    { name: 'Tables', kind: 'seating', share: 70 },
  ]);

  it('puts the stage first, reception last, and zones fill the room length', () => {
    const l = layoutRoom(20, 30, zones, 80);
    expect(l.zones[0].kind).toBe('stage');
    expect(l.zones.at(-1)!.kind).toBe('reception');
    const last = l.zones.at(-1)!;
    expect(last.y + last.h).toBeCloseTo(30, 1);
  });

  it('places exactly the tables needed when the room is big enough, inside the seating zone', () => {
    const l = layoutRoom(20, 30, zones, 80);
    expect(l.tablesNeeded).toBe(10);
    expect(l.tables.length).toBe(10);
    expect(l.seats).toBe(10 * TABLE_SEATS);
    const seating = l.zones.find((z) => z.kind === 'seating')!;
    for (const t of l.tables) {
      expect(t.x - t.r).toBeGreaterThanOrEqual(seating.x);
      expect(t.x + t.r).toBeLessThanOrEqual(seating.x + seating.w);
      expect(t.y - t.r).toBeGreaterThanOrEqual(seating.y);
      expect(t.y + t.r).toBeLessThanOrEqual(seating.y + seating.h);
    }
  });

  it('reports lower capacity when the room is too small', () => {
    const l = layoutRoom(8, 10, zones, 200);
    expect(l.tables.length).toBeLessThan(l.tablesNeeded);
    expect(l.seats).toBeLessThan(200);
  });
});
