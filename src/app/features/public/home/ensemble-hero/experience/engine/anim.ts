// @ts-nocheck
/* eslint-disable */
// State-driven choreography. A Kit is a set of items with a resting pose and an
// entrance "move". The kit's reveal value (0..1) is the only thing GSAP animates;
// every item derives its pose from it, so scrubbing, reversing and interrupting
// are always consistent. Exits use their own move (orbit out, sink, lift away)
// so outgoing objects never simply fade.
import * as THREE from 'three';

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const ease = {
  out: t => 1 - Math.pow(1 - t, 3),
  outQuart: t => 1 - Math.pow(1 - t, 4),
  inOut: t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2,
  back: t => { const c1 = 1.5, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
  settle: t => { // overshoot + damped wobble, used for things that "land"
    if (t >= 1) return 1; return 1 - Math.exp(-6 * t) * Math.cos(t * 9);
  },
};

export class Kit {
  constructor(name, category) {
    this.name = name; this.category = category;
    this.group = new THREE.Group(); this.group.name = name;
    this.items = []; this.reveal = 0; this.exit = 0; this.flames = []; this.extras = [];
    this.onUpdate = null; this.center = new THREE.Vector3();
  }
  // move: { type, from:[x,y,z] offset, spin, arc, t0, t1, scale0 }
  add(obj, move = {}) {
    obj.updateMatrix();
    const it = { obj, pos: obj.position.clone(), rot: obj.rotation.clone(), scl: obj.scale.clone(), move: { type: 'slide', t0: 0, t1: 1, ...move } };
    obj.userData.category = this.category;
    this.items.push(it); this.group.add(obj);
    if (obj.userData.flames) this.flames.push(...obj.userData.flames);
    return obj;
  }
  stagger(t0, t1, span = 0.55) { // distribute item windows across [t0, t1]
    const n = this.items.length; this.items.forEach((it, i) => { const s = n > 1 ? i / (n - 1) : 0; it.move.t0 = t0 + s * (t1 - t0) * (1 - span); it.move.t1 = it.move.t0 + (t1 - t0) * span; });
  }
  update(time = 0) {
    const r = this.reveal, x = this.exit;
    for (const it of this.items) {
      const { obj, pos, rot, scl, move } = it;
      const p = clamp((r - move.t0) / Math.max(1e-4, move.t1 - move.t0));
      obj.visible = p > 0.0005 && x < 0.999;
      if (!obj.visible) continue;
      obj.position.copy(pos); obj.rotation.copy(rot); obj.scale.copy(scl);
      const q = 1 - p;
      switch (move.type) {
        case 'slide': { const e = ease.outQuart(p); const f = move.from || [0, 0, 0];
          obj.position.x += f[0] * (1 - e); obj.position.y += (f[1] || 0) * (1 - e) + (move.arc || 0) * Math.sin(e * Math.PI); obj.position.z += f[2] * (1 - e);
          obj.rotation.y += (move.spin || 0) * (1 - e); break; }
        case 'settle': { const e = ease.settle(p); const f = move.from || [0, 0, 0];
          obj.position.x += f[0] * (1 - ease.outQuart(p)); obj.position.z += f[2] * (1 - ease.outQuart(p));
          obj.position.y += (f[1] || 0.25) * Math.max(0, 1 - ease.out(p)) ;
          obj.rotation.y += (move.spin || 0.6) * (1 - e); obj.rotation.x += (move.tilt || 0.15) * Math.sin(q * Math.PI) ; break; }
        case 'drop': { const e = p < 1 ? bounce(p) : 1; obj.position.y += (move.h || 0.4) * (1 - e); obj.rotation.y += (move.spin || 0) * (1 - ease.out(p)); break; }
        case 'pop': { const e = ease.back(p); obj.scale.multiplyScalar(Math.max(0.0001, e)); obj.rotation.y += (move.spin || 0.8) * (1 - ease.out(p)); break; }
        case 'rise': { const e = ease.outQuart(p); obj.position.y -= (move.depth || 0.5) * (1 - e); obj.scale.y *= Math.max(0.001, move.stretch ? e : 1); break; }
        case 'grow': { const e = ease.out(p); obj.scale.y *= Math.max(0.0001, e); obj.scale.x *= 0.3 + 0.7 * e; obj.scale.z *= 0.3 + 0.7 * e; break; }
        case 'orbit': { const e = ease.outQuart(p); const a = (move.angle || 1.2) * (1 - e); const R = 1 + (move.radial || 0.6) * (1 - e);
          const c = move.center || [0, 0]; const dx = pos.x - c[0], dz = pos.z - c[1];
          obj.position.x = c[0] + (dx * Math.cos(a) - dz * Math.sin(a)) * R; obj.position.z = c[1] + (dx * Math.sin(a) + dz * Math.cos(a)) * R;
          obj.position.y += (move.arc || 0.15) * Math.sin(e * Math.PI); obj.rotation.y += a; break; }
        case 'flip': { const e = ease.out(p); obj.rotation.x += (1 - e) * Math.PI; obj.position.y += (move.arc || 0.1) * Math.sin(e * Math.PI); break; }
        case 'scaleX': { const e = ease.outQuart(p); obj.scale.x *= Math.max(0.0001, e); break; }
        case 'none': default: break;
      }
      if (x > 0) this.exitPose(it, x);
    }
    for (const f of this.flames) f.userData.flame.lit = clamp((r - 0.82) / 0.18) * (1 - x);
    if (this.onUpdate) this.onUpdate(r, x, time);
  }
  exitPose(it, x) {
    const { obj } = it; const e = ease.inOut(x); const type = it.move.exit || this.exitType || 'orbitOut';
    if (type === 'orbitOut') {
      const a = -e * 1.4, R = 1 + e * 2.2; const dx = obj.position.x - this.center.x, dz = obj.position.z - this.center.z;
      obj.position.x = this.center.x + (dx * Math.cos(a) - dz * Math.sin(a)) * R; obj.position.z = this.center.z + (dx * Math.sin(a) + dz * Math.cos(a)) * R;
      obj.position.y += Math.sin(e * Math.PI) * 0.25; obj.rotation.y += a * 1.5;
    } else if (type === 'sink') { obj.position.y -= e * 1.2; obj.scale.multiplyScalar(1 - e * 0.6); }
    else if (type === 'lift') { obj.position.y += e * 3; obj.rotation.y += e * 2; }
    else if (type === 'shrink') { obj.scale.multiplyScalar(Math.max(0.0001, 1 - e)); obj.rotation.y += e * 2; }
  }
  dispose() {
    this.group.traverse(o => { if (o.geometry && !o.userData.shared) o.geometry.dispose(); });
    this.group.removeFromParent();
  }
}
function bounce(t) { const n1 = 7.5625, d1 = 2.75; let x = t; if (x < 1 / d1) return n1 * x * x; if (x < 2 / d1) return n1 * (x -= 1.5 / d1) * x + 0.75; if (x < 2.5 / d1) return n1 * (x -= 2.25 / d1) * x + 0.9375; return n1 * (x -= 2.625 / d1) * x + 0.984375; }
