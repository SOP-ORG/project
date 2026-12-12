import { describe, expect, it } from 'vitest';
import { frameAuthScene } from './scene-framing';

describe('photographic camera fitting', () => {
  it.each([
    [296, 360],
    [360, 280],
    [780, 624],
    [803, 796],
    [858, 619],
    [1000, 520],
    [1200, 320],
  ])('keeps the vehicle and background in frame throughout approach at %sx%s', (width, height) => {
    for (const progress of [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1]) {
      const frame = frameAuthScene(width, height, progress, -5 * (1 - progress));
      expect(frame.bounds.top).toBeGreaterThanOrEqual(-0.1);
      expect(frame.bounds.bottom).toBeLessThanOrEqual(height + 0.1);
      expect(frame.bounds.left).toBeGreaterThanOrEqual(-0.1);
      expect(frame.bounds.right).toBeLessThanOrEqual(width + 0.1);
      expect(frame.worldWidth * frame.zoom).toBeGreaterThanOrEqual(width);
      expect(frame.pan).toBeGreaterThanOrEqual(0);
      expect(height - frame.worldHeight * frame.zoom + frame.pan).toBeLessThanOrEqual(0.1);
    }
  });
  it('uses a restrained push-in and enlarges the approaching truck continuously', () => {
    const frames = [0, 0.25, 0.5, 0.75, 1].map((p) => frameAuthScene(780, 624, p, -5 * (1 - p)));
    for (let i = 1; i < frames.length; i++) {
      expect(frames[i].zoom).toBeGreaterThan(frames[i - 1].zoom);
      expect(frames[i].scale).toBeGreaterThan(frames[i - 1].scale);
    }
    expect(frames.at(-1)!.zoom).toBeLessThan(1.05);
  });
  it('returns finite, usable geometry before a viewport is measurable', () => {
    const frame = frameAuthScene(0, Number.NaN, Number.NaN, Number.NaN);
    for (const value of Object.values(frame.bounds)) expect(Number.isFinite(value)).toBe(true);
    expect(frame.cameraTransform).not.toContain('NaN');
    expect(frame.truckTransform).not.toContain('NaN');
  });
});
