import { describe, expect, it } from 'vitest';
import { cargoFor, SceneCargo } from './scene-state';
import { frameAuthScene } from './scene-framing';
import { layoutSceneCargo } from './scene-cargo';

describe('grounded cargo composition', () => {
  it.each([
    [296, 360],
    [780, 624],
    [803, 796],
    [1000, 520],
  ])('fits all roles into the %sx%s foreground with a clear center lane', (width, height) => {
    for (const role of [
      'Customer',
      'Company',
      'ServiceProvider',
      'DeliveryCompany',
    ] as SceneCargo[]) {
      const pieces = layoutSceneCargo(
        cargoFor(role),
        width,
        height,
        frameAuthScene(width, height, 1, 0),
      );
      expect(pieces.map((p) => p.kind)).toEqual(cargoFor(role));
      for (const piece of pieces) {
        expect(piece.left).toBeGreaterThanOrEqual(12);
        expect(piece.left + piece.width).toBeLessThanOrEqual(width - 12);
        expect(piece.top).toBeGreaterThanOrEqual(0);
        expect(piece.top + piece.height).toBeLessThanOrEqual(height - 55);
        expect(piece.sourceScale).toBeGreaterThan(0);
        expect(piece.dy).toBeLessThan(0);
      }
      expect(Math.max(...pieces.slice(0, 2).map((p) => p.left + p.width))).toBeLessThan(
        Math.min(...pieces.slice(2).map((p) => p.left)),
      );
      expect(pieces[0].top + pieces[0].height).toBeLessThan(pieces[1].top + pieces[1].height);
      expect(pieces[3].top + pieces[3].height).toBeLessThan(pieces[2].top + pieces[2].height);
    }
  });
});
