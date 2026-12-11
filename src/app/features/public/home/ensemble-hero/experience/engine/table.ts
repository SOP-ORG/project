// @ts-nocheck
/* eslint-disable */
// The hero table. Its outline is a superellipse |x/a|^n + |z/b|^n = 1, so a single
// mesh morphs continuously between a round table (a=b, n=2), a banquet table
// (a>>b, n~8) and a registration desk. The tablecloth is a dense grid whose vertex
// shader rolls the fabric up along any direction: unrolling it reads as linen being
// laid by hand, rolling it back reveals the wood underneath.
import * as THREE from 'three';
import { mat, enableShadows } from './materials';

export const TABLE_H = 0.75;

export function superR(theta, { a, b, n }) {
  const c = Math.abs(Math.cos(theta)) / a, s = Math.abs(Math.sin(theta)) / b;
  return Math.pow(Math.pow(c, n) + Math.pow(s, n), -1 / n);
}

// Evenly spaced points along the outline (by arc length) for seating.
export function perimeterPoints(shape, count, { sidesOnly = false, offset = 0 } = {}) {
  const N = 720; const pts = []; let len = 0; const cum = [0];
  for (let i = 0; i <= N; i++) { const t = i / N * Math.PI * 2; const r = superR(t, shape); pts.push(new THREE.Vector2(Math.cos(t) * r, Math.sin(t) * r)); if (i) { len += pts[i].distanceTo(pts[i - 1]); cum.push(len); } }
  const out = [];
  if (sidesOnly && shape.a > shape.b * 1.6) {
    // place along the long sides only
    const per = Math.ceil(count / 2); const span = shape.a * 2 - 0.5;
    for (let s of [-1, 1]) for (let i = 0; i < per && out.length < count; i++) {
      const x = per === 1 ? 0 : -span / 2 + (i + 0.5) * span / per;
      out.push({ x, z: s * shape.b, nx: 0, nz: s, angle: s > 0 ? 0 : Math.PI });
    }
    return out;
  }
  for (let k = 0; k < count; k++) {
    const target = ((k + 0.5 + offset) / count) * len; let i = cum.findIndex(c => c >= target); if (i < 1) i = 1;
    const p = pts[i], q = pts[Math.max(0, i - 1)];
    const tx = p.x - q.x, tz = p.y - q.y; const l = Math.hypot(tx, tz) || 1;
    const nx = tz / l, nz = -tx / l; // outward normal (counter-clockwise outline)
    out.push({ x: p.x, z: p.y, nx, nz, angle: Math.atan2(nx, nz) });
  }
  return out;
}

function morphRadial(geo) {
  const pos = geo.attributes.position; const base = pos.array.slice();
  return (shape, extra = 0, wobble = null) => {
    for (let i = 0; i < pos.count; i++) {
      const x = base[i * 3], y = base[i * 3 + 1], z = base[i * 3 + 2];
      const r = Math.hypot(x, z); if (r < 1e-5) { pos.setXYZ(i, 0, y, 0); continue; }
      const t = Math.atan2(z, x); let R = superR(t, shape) + extra;
      if (wobble) R += wobble(t, y);
      pos.setXYZ(i, Math.cos(t) * R * r, y, Math.sin(t) * R * r);
    }
    pos.needsUpdate = true; geo.computeVertexNormals(); geo.computeBoundingSphere();
  };
}

export class Table {
  constructor() {
    this.group = new THREE.Group();
    this.shape = { a: 0.95, b: 0.95, n: 2 };
    const topGeo = new THREE.CylinderGeometry(1, 1, 0.035, 180, 1);
    topGeo.translate(0, TABLE_H - 0.0175, 0);
    this.top = new THREE.Mesh(topGeo, mat.wood('#6b4a33'));
    this.morphTop = morphRadial(topGeo);
    this.legs = [];
    const legGeo = new THREE.CylinderGeometry(0.03, 0.022, TABLE_H - 0.035, 16); legGeo.translate(0, (TABLE_H - 0.035) / 2, 0);
    for (let i = 0; i < 4; i++) { const l = new THREE.Mesh(legGeo, mat.wood('#4a3324')); this.legs.push(l); this.group.add(l); }
    this.group.add(this.top);
    enableShadows(this.group);
    this.clothA = new Cloth(this); this.clothB = new Cloth(this);
    this.clothB.y = 0.0024; this.clothB.group.position.y = TABLE_H + this.clothB.y;
    this.group.add(this.clothA.group, this.clothB.group);
    this.setShape(this.shape);
  }
  setShape(s) {
    this.shape = { ...s };
    this.morphTop(this.shape);
    const ang = [0.785, 2.356, 3.927, 5.498];
    this.legs.forEach((l, i) => { const r = superR(ang[i], this.shape) * 0.72; l.position.set(Math.cos(ang[i]) * r * (this.shape.n > 3 ? 1.12 : 1), 0, Math.sin(ang[i]) * r * (this.shape.n > 3 ? 0.95 : 1)); });
    this.clothA.setShape(this.shape); this.clothB.setShape(this.shape);
  }
  extent() { return Math.max(this.shape.a, this.shape.b); }
}

export class Cloth {
  constructor(table) {
    this.table = table; this.y = 0.0012;
    this.group = new THREE.Group();
    const W = 2.6;
    const g = new THREE.PlaneGeometry(W * 2, W * 2, 260, 260); g.rotateX(-Math.PI / 2);
    this.uniforms = {
      uFront: { value: -W }, uR: { value: 0.03 }, uAngle: { value: 0 }, uThick: { value: 0.0016 },
      uShape: { value: new THREE.Vector3(1, 1, 2) }, uOver: { value: 0.02 },
    };
    this.top = new THREE.Mesh(g, mat.linen('#f4f1ea'));
    this.top.receiveShadow = true; this.top.castShadow = false;
    this.top.renderOrder = 1;
    this.group.add(this.top);
    // skirt
    const sk = new THREE.CylinderGeometry(1, 1, 1, 220, 10, true); sk.translate(0, -0.5, 0);
    this.skirtGeo = sk; this.morphSkirt = morphRadial(sk);
    this.skirt = new THREE.Mesh(sk, this.top.material); this.skirt.castShadow = true; this.skirt.receiveShadow = true;
    this.skirtPivot = new THREE.Group(); this.skirtPivot.position.y = TABLE_H + 0.001; this.skirtPivot.add(this.skirt);
    this.group.add(this.skirtPivot);
    this.drop = 0.7; this.skirtReveal = 0; this.material = null; this.kind = 'linen';
    this.setMaterial(mat.linen('#f4f1ea'));
    this.group.position.y = TABLE_H + this.y;
    this.skirtPivot.position.y = 0.001;
    this.setFront(-W); this.setSkirt(0);
  }
  patch(base) {
    const m = base.clone(); const U = this.uniforms;
    m.side = THREE.DoubleSide;
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
          uniform float uFront, uR, uAngle, uThick; varying vec2 vRest;
          vec3 rollP(vec3 p, out float a){
            float c = cos(uAngle), s = sin(uAngle);
            vec2 q = vec2(c*p.x + s*p.z, -s*p.x + c*p.z);
            float d = q.x - uFront; a = 0.;
            if (d > 0.) { float rr = uR; float acc = 0.;
              a = d / uR; float rad = max(0.004, uR - a/6.2831*uThick);
              q.x = uFront + sin(a)*rad; p.y += rad - cos(a)*rad; }
            return vec3(c*q.x - s*q.y, p.y, s*q.x + c*q.y);
          }`)
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
          float rollA; vec3 rp = rollP(position, rollA);
          { float c = cos(uAngle), s = sin(uAngle); vec2 nq = vec2(c*objectNormal.x + s*objectNormal.z, -s*objectNormal.x + c*objectNormal.z);
            vec3 n3 = vec3(nq.x*cos(rollA) - objectNormal.y*sin(rollA), nq.x*sin(rollA) + objectNormal.y*cos(rollA), nq.y);
            objectNormal = vec3(c*n3.x - s*n3.z, n3.y, s*n3.x + c*n3.z); }`)
        .replace('#include <begin_vertex>', `vec3 transformed = rp; vRest = position.xz;`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform vec3 uShape; uniform float uOver; varying vec2 vRest;`)
        .replace('void main() {', `void main() {
          { float th = atan(vRest.y, vRest.x); float cc = abs(cos(th))/(uShape.x+uOver), ss = abs(sin(th))/(uShape.y+uOver);
            float R = pow(pow(cc,uShape.z)+pow(ss,uShape.z), -1./uShape.z); if (length(vRest) > R) discard; }`);
    };
    m.customProgramCacheKey = () => 'cloth' + base.uuid;
    return m;
  }
  setMaterial(base, kind = 'linen') {
    this.kind = kind; this.base = base;
    this.top.material = this.patch(base);
    this.skirt.material = base.clone(); this.skirt.material.side = THREE.DoubleSide;
  }
  setShape(s) {
    this.uniforms.uShape.value.set(s.a, s.b, s.n);
    this.morphSkirt(s, this.uniforms.uOver.value, (t, y) => -y * (0.012 + 0.03 * Math.max(0, Math.sin(t * 22) * 0.5 + Math.sin(t * 9 + 1) * 0.5)) * 1.0);
  }
  setFront(f) { this.uniforms.uFront.value = f; this.top.visible = f > -2.55; }
  setDirection(a) { this.uniforms.uAngle.value = a; }
  setSkirt(v) { this.skirtReveal = v; this.skirt.scale.y = Math.max(0.0001, v * this.drop); this.skirt.visible = v > 0.002; }
  get visible() { return this.group.visible; }
}
