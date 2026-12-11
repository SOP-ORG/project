import * as THREE from 'three';

/** One continuous, reversible camera move, with a portrait-specific framing. */
export function createHallCameraFlight() {
  const positions = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(-8, 4.8, 13.8),
      new THREE.Vector3(-10, 4.5, 5.8),
      new THREE.Vector3(-5, 7, 6),
      new THREE.Vector3(16, 6, 11),
      new THREE.Vector3(18, 15, 22),
      new THREE.Vector3(25, 27, 34),
    ],
    false,
    'centripetal',
  );
  const targets = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(-8, 1.3, 5.8),
      new THREE.Vector3(-6, 1.5, -0.8),
      new THREE.Vector3(0, 2.8, -7),
      new THREE.Vector3(11.5, 1.3, 2.2),
      new THREE.Vector3(0, 1, -1),
      new THREE.Vector3(0, -1.2, -1),
    ],
    false,
    'centripetal',
  );
  const position = new THREE.Vector3(),
    target = new THREE.Vector3();
  return (
    camera: THREE.PerspectiveCamera,
    progress: number,
    portrait: boolean,
    reduced: boolean,
  ) => {
    const p = THREE.MathUtils.clamp(progress, 0, 1);
    if (reduced) {
      position.set(25, 27, 34);
      target.set(0, -1.2, -1);
    } else {
      positions.getPoint(p, position);
      targets.getPoint(p, target);
    }
    if (portrait) {
      const pullback = reduced ? 1 : THREE.MathUtils.smoothstep(p, 0.62, 1);
      position
        .sub(target)
        .multiplyScalar(1.4 + pullback * 1.1)
        .add(target);
    }
    camera.position.copy(position);
    camera.lookAt(target);
  };
}
