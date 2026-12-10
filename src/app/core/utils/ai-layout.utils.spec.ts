import { describe, expect, it } from 'vitest';
import { defaultZonesFor, layoutRoom, normalizeZones, TABLE_SEATS } from './ai-layout.utils';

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

  it('keeps chair footprints out of the continuous main aisle and the room edges', () => {
    const l = layoutRoom(20, 30, zones, 160, { aisleWidth: 1.8 });
    expect(l.aisle.w).toBe(1.8);
    expect(l.aisle.y + l.aisle.h).toBe(30);
    for (const t of l.tables) {
      const radius = t.r + 0.45;
      expect(t.x - radius).toBeGreaterThanOrEqual(0.6 - 0.01);
      expect(t.x + radius).toBeLessThanOrEqual(20 - 0.6 + 0.01);
      expect(t.x + radius <= l.aisle.x || t.x - radius >= l.aisle.x + l.aisle.w).toBe(true);
    }
  });

  it('reserves accessible spaces next to the aisle without overlapping chair footprints', () => {
    const l = layoutRoom(20, 30, zones, 80, { accessiblePlaces: 2 });
    expect(l.accessible).toHaveLength(2);
    expect(l.capacity).toBe(l.seats + 2);
    for (const a of l.accessible) {
      expect(a.x + a.w).toBeCloseTo(l.aisle.x);
      for (const t of l.tables) {
        const r = t.r + 0.45;
        expect(
          t.x + r <= a.x || t.x - r >= a.x + a.w || t.y + r <= a.y || t.y - r >= a.y + a.h,
        ).toBe(true);
      }
    }
  });

  it('reports accessible places that cannot fit instead of drawing them outside the room', () => {
    const l = layoutRoom(4, 4, zones, 20, { accessiblePlaces: 20 });
    expect(l.accessibleRequested).toBe(20);
    expect(l.accessible.length).toBeLessThan(20);
    expect(l.capacity).toBeLessThan(20);
  });

  it('handles non-finite dimensions and malformed model zones without non-finite geometry', () => {
    const z = normalizeZones([null, { name: 'X', share: Infinity }]);
    expect(z.every((x) => Number.isFinite(x.share))).toBe(true);
    const l = layoutRoom(NaN, Infinity, z, NaN);
    expect(l.tables).toHaveLength(0);
    expect(Number.isFinite(l.aisle.h)).toBe(true);
  });

  it('defaultZonesFor gives a full layout per event type', () => {
    for (const type of ['Wedding', 'Conference', 'Exhibition', 'Birthday', 'Graduation', 'Other']) {
      const zones = defaultZonesFor(type);
      expect(zones.reduce((s, z) => s + z.share, 0)).toBe(100);
      expect(zones.some((z) => z.kind === 'seating' || z.kind === 'dining')).toBe(true);
    }
    expect(defaultZonesFor('Wedding').map((z) => z.kind)).toContain('dance');
    expect(defaultZonesFor('Conference').map((z) => z.kind)).not.toContain('dance');
  });

  it('a conference layout seats more guests than a wedding in the same room', () => {
    const wedding = layoutRoom(20, 30, defaultZonesFor('Wedding'), 1000);
    const conference = layoutRoom(20, 30, defaultZonesFor('Conference'), 1000);
    expect(conference.capacity).toBeGreaterThan(wedding.capacity);
  });
});
