import { describe, expect, it } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';
import { createHallCameraFlight } from './event-hall.camera';

describe('event hall camera flight', () => {
  it('travels continuously above the floor without jumps at path joins', () => {
    const move = createHallCameraFlight(),
      camera = new PerspectiveCamera(),
      last = new Vector3();
    move(camera, 0, false, false);
    last.copy(camera.position);
    for (let i = 1; i <= 1000; i++) {
      move(camera, i / 1000, false, false);
      expect(camera.position.y).toBeGreaterThan(2);
      expect(camera.position.distanceTo(last)).toBeLessThan(0.5);
      expect(camera.quaternion.toArray().every(Number.isFinite)).toBe(true);
      last.copy(camera.position);
    }
  });
  it('returns to the exact same shot when scroll reverses', () => {
    const move = createHallCameraFlight(),
      camera = new PerspectiveCamera();
    move(camera, 0.4, false, false);
    const position = camera.position.clone(),
      rotation = camera.quaternion.clone();
    move(camera, 0.9, false, false);
    move(camera, 0.4, false, false);
    expect(camera.position.equals(position)).toBe(true);
    expect(camera.quaternion.equals(rotation)).toBe(true);
  });
  it('holds a wide shot for reduced motion at every progress value', () => {
    const move = createHallCameraFlight(),
      camera = new PerspectiveCamera();
    move(camera, 0, false, true);
    const initial = camera.position.clone(),
      rotation = camera.quaternion.clone();
    for (const p of [0.25, 0.5, 0.75, 1]) {
      move(camera, p, false, true);
      expect(camera.position.equals(initial)).toBe(true);
      expect(camera.quaternion.equals(rotation)).toBe(true);
    }
  });
  it('pulls farther back on portrait screens for the final wide view', () => {
    const move = createHallCameraFlight(),
      camera = new PerspectiveCamera();
    move(camera, 1, false, false);
    const distance = camera.position.length();
    move(camera, 1, true, false);
    expect(camera.position.length()).toBeGreaterThan(distance * 2);
  });
});
