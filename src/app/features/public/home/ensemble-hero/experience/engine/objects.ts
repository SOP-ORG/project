// @ts-nocheck
/* eslint-disable */
// Procedural object factories. Units are metres, +Y up, every object sits on y=0
// with its footprint centred on the origin. Profiles follow real product
// dimensions (27 cm dinner plates, 21 cm knives, 22 cm wine glasses ...).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mat, enableShadows } from './materials';
import * as T from './textures';

const V2 = (x, y) => new THREE.Vector2(x, y);
const lathe = (pts, seg = 64) => { const g = new THREE.LatheGeometry(pts.map(p => V2(p[0], p[1])), seg); g.computeVertexNormals(); return g; };
const mesh = (g, m, shadow = true) => { const o = new THREE.Mesh(g, m); o.castShadow = shadow; o.receiveShadow = true; return o; };
const grp = (...c) => { const g = new THREE.Group(); c.forEach(x => x && g.add(x)); return g; };
const rbox = (w, h, d, r = 0.004, seg = 3) => new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4));

// ---------------- Tableware ----------------
export function plate({ d = 0.27, material = mat.porcelain(), rim = null, deep = 0 } = {}) {
  const r = d / 2;
  const prof = [[0, 0.002], [r * 0.6, 0.002], [r * 0.64, 0], [r * 0.7, 0.003], [r * 0.98, 0.016 + deep], [r, 0.019 + deep], [r * 0.97, 0.021 + deep], [r * 0.82, 0.016 + deep], [r * 0.66, 0.008], [r * 0.6, 0.0065], [0, 0.0065]];
  const g = grp(mesh(lathe(prof, 72), material));
  if (rim) {
    const band = lathe([[r * 0.935, 0.0205 + deep], [r * 0.955, 0.0212 + deep], [r * 0.965, 0.0212 + deep]], 72);
    g.add(mesh(band, rim, false));
  }
  return g;
}
export function bowl({ d = 0.16, h = 0.06, material = mat.porcelain() } = {}) {
  const r = d / 2;
  const prof = [[0, 0], [r * 0.4, 0], [r * 0.42, 0.006], [r * 0.75, h * 0.35], [r * 0.95, h * 0.8], [r, h], [r * 0.96, h], [r * 0.9, h * 0.8], [r * 0.7, h * 0.35], [r * 0.38, 0.01], [0, 0.01]];
  return grp(mesh(lathe(prof), material));
}

export function wineGlass({ h = 0.22, bowlR = 0.045, liquid = null } = {}) {
  const t = 0.0018, f = 0.038;
  const prof = [[0, 0], [f, 0], [f, 0.003], [0.006, 0.008], [0.0045, 0.02], [0.004, h * 0.45], [0.012, h * 0.5], [bowlR * 0.9, h * 0.62], [bowlR, h * 0.76], [bowlR * 0.82, h], [bowlR * 0.82 - t, h], [bowlR - t, h * 0.76], [bowlR * 0.9 - t, h * 0.62], [0.011, h * 0.5 + t], [0, h * 0.5 + t]];
  const g = grp(mesh(lathe(prof), mat.glass()));
  if (liquid) {
    const lh = h * 0.66; const lr = bowlR * 0.94;
    g.add(mesh(lathe([[0, h * 0.505], [0.011, h * 0.505], [bowlR * 0.88, h * 0.62], [lr, lh], [0, lh]]), liquid, false));
  }
  return g;
}
export function flute({ h = 0.23, liquid = mat.champagne() } = {}) {
  const r = 0.028, t = 0.0015;
  const prof = [[0, 0], [0.035, 0], [0.035, 0.003], [0.005, 0.01], [0.0035, h * 0.42], [0.01, h * 0.46], [r, h * 0.7], [r * 0.95, h], [r * 0.95 - t, h], [r - t, h * 0.7], [0.009, h * 0.46 + t], [0, h * 0.46 + t]];
  const g = grp(mesh(lathe(prof), mat.glass()));
  if (liquid) g.add(mesh(lathe([[0, h * 0.465], [0.009, h * 0.465], [r * 0.95, h * 0.7], [r * 0.93, h * 0.82], [0, h * 0.82]]), liquid, false));
  return g;
}
export function coupe({ liquid = mat.champagne() } = {}) {
  const h = 0.15, r = 0.055, t = 0.0018;
  const prof = [[0, 0], [0.04, 0], [0.04, 0.003], [0.006, 0.01], [0.004, h * 0.6], [0.02, h * 0.68], [r * 0.9, h * 0.86], [r, h], [r - t, h], [r * 0.9 - t, h * 0.86], [0.02, h * 0.68 + t], [0, h * 0.68 + t]];
  const g = grp(mesh(lathe(prof), mat.glass()));
  if (liquid) g.add(mesh(lathe([[0, h * 0.69], [0.02, h * 0.69], [r * 0.86, h * 0.86], [r * 0.9, h * 0.9], [0, h * 0.9]]), liquid, false));
  return g;
}
export function tumbler({ h = 0.1, r = 0.037, liquid = mat.water() } = {}) {
  const t = 0.002;
  const prof = [[0, 0], [r * 0.95, 0], [r, 0.004], [r, h], [r - t, h], [r - t, 0.012], [0, 0.012]];
  const g = grp(mesh(lathe(prof), mat.glass()));
  if (liquid) g.add(mesh(lathe([[0, 0.0125], [r - t - 0.0005, 0.0125], [r - t - 0.0005, h * 0.7], [0, h * 0.7]]), liquid, false));
  return g;
}
export function carafe({ h = 0.26 } = {}) {
  const prof = [[0, 0], [0.06, 0], [0.065, 0.01], [0.065, 0.12], [0.05, 0.17], [0.025, 0.2], [0.024, h], [0.027, h + 0.003], [0.022, h], [0.021, 0.2], [0.047, 0.17], [0.062, 0.12], [0.062, 0.012], [0, 0.012]];
  return grp(mesh(lathe(prof), mat.glass()), mesh(lathe([[0, 0.013], [0.061, 0.013], [0.061, 0.12], [0.048, 0.155], [0, 0.155]]), mat.water(), false));
}

function flatShape(outline, depth, bevel = 0.0012) {
  const g = new THREE.ExtrudeGeometry(outline, { depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel * 0.8, bevelSegments: 3, curveSegments: 16 });
  g.rotateX(-Math.PI / 2); g.computeVertexNormals();
  return g;
}
// cutlery lies along -Z (tip towards table centre when placed), handle at +Z
export function knife(material = mat.silver()) {
  const s = new THREE.Shape();
  s.moveTo(-0.007, 0.1); s.lineTo(-0.006, -0.01); s.quadraticCurveTo(-0.009, -0.09, -0.002, -0.115);
  s.lineTo(0.004, -0.112); s.quadraticCurveTo(0.008, -0.06, 0.006, -0.01); s.lineTo(0.007, 0.1); s.quadraticCurveTo(0, 0.108, -0.007, 0.1);
  const o = mesh(flatShape(s, 0.002), material); o.position.y = 0.0015; o.rotation.y = Math.PI; return grp(o);
}
export function fork(material = mat.silver()) {
  const s = new THREE.Shape();
  s.moveTo(-0.0065, 0.1); s.lineTo(-0.0045, 0.0); s.quadraticCurveTo(-0.013, -0.035, -0.012, -0.05);
  const tines = 4, w = 0.024, tw = 0.0036;
  for (let i = 0; i < tines; i++) {
    const x0 = -w / 2 + i * (w / tines) + 0.0006;
    s.lineTo(x0, -0.1); s.quadraticCurveTo(x0 + tw / 2, -0.104, x0 + tw, -0.1); s.lineTo(x0 + tw, -0.058);
    if (i < tines - 1) s.lineTo(x0 + w / tines, -0.058);
  }
  s.quadraticCurveTo(0.013, -0.035, 0.0045, 0.0); s.lineTo(0.0065, 0.1); s.quadraticCurveTo(0, 0.107, -0.0065, 0.1);
  const o = mesh(flatShape(s, 0.0018), material); o.position.y = 0.002; o.rotation.y = Math.PI; return grp(o);
}
export function spoon(material = mat.silver()) {
  const s = new THREE.Shape();
  s.moveTo(-0.006, 0.09); s.lineTo(-0.0035, -0.02); s.lineTo(0.0035, -0.02); s.lineTo(0.006, 0.09); s.quadraticCurveTo(0, 0.097, -0.006, 0.09);
  const handle = mesh(flatShape(s, 0.0018), material); handle.position.y = 0.0015;
  const bg = new THREE.SphereGeometry(0.02, 32, 16, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
  const b = mesh(bg, material); b.scale.set(0.85, 0.28, 1.35); b.position.set(0, 0.0065, -0.042);
  const g = grp(handle, b); g.rotation.y = Math.PI; return grp(g);
}

export function napkin({ color = '#f4f1ea', w = 0.12, l = 0.22, kind = 'linen', ring = null } = {}) {
  const geo = rbox(w, 0.014, l, 0.006, 4);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) { // soft pillowing
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    if (y > 0) pos.setY(i, y + 0.004 * Math.cos(x / w * Math.PI) * Math.cos(z / l * Math.PI) + 0.0015 * Math.sin(z * 90));
  }
  geo.computeVertexNormals();
  const m = kind === 'velvet' ? mat.velvet(color) : mat.linen(color);
  const n = mesh(geo, m); n.position.y = 0.009;
  const g = grp(n);
  // folded edge line (second layer offset)
  const layer = mesh(rbox(w * 0.94, 0.006, l * 0.98, 0.003, 2), m); layer.position.set(0.004, 0.018, 0); g.add(layer);
  if (ring) { const r = mesh(new THREE.TorusGeometry(0.022, 0.004, 12, 40), ring); r.rotation.x = Math.PI / 2; r.scale.set(1.25, 1, 1); r.rotation.z = Math.PI / 2; r.position.set(0, 0.014, 0); r.scale.set(1, 1, 0.6); g.add(r); }
  return g;
}

export function card({ w = 0.1, h = 0.14, map, tent = false } = {}) {
  const m = map ? mat.printed(map) : mat.paper();
  if (!tent) {
    const p = mesh(new THREE.BoxGeometry(w, 0.0008, h), [mat.paper(), mat.paper(), m, mat.paper(), mat.paper(), mat.paper()]);
    p.position.y = 0.0006; return grp(p);
  }
  // A-frame tent card, printed face towards +Z
  const g = new THREE.Group();
  const face = new THREE.PlaneGeometry(w, h);
  const a = mesh(face, m); a.position.set(0, Math.sin(1.2) * h / 2, Math.cos(1.2) * h / 2 * 0.5); a.rotation.x = -(Math.PI / 2 - 1.2);
  const b = mesh(face, mat.paper()); b.position.set(0, Math.sin(1.2) * h / 2, -Math.cos(1.2) * h / 2 * 0.5); b.rotation.x = (Math.PI / 2 - 1.2) + Math.PI;
  g.add(a, b); return g;
}

// ---------------- Light: candles & flames ----------------
const flameTex = () => T.gradientSprite([[0, 'rgba(255,250,235,1)'], [0.18, 'rgba(255,214,140,0.95)'], [0.45, 'rgba(255,140,40,0.35)'], [1, 'rgba(255,90,0,0)']]);
const haloTex = () => T.gradientSprite([[0, 'rgba(255,190,110,0.35)'], [0.4, 'rgba(255,160,70,0.08)'], [1, 'rgba(255,140,40,0)']]);
let _ft, _ht;
export function flame(scale = 1) {
  _ft = _ft || flameTex(); _ht = _ht || haloTex();
  const core = new THREE.Sprite(new THREE.SpriteMaterial({ map: _ft, color: new THREE.Color(9, 6.5, 4), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  core.scale.set(0.014 * scale, 0.034 * scale, 1); core.center.set(0.5, 0.2);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: _ht, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.9 }));
  halo.scale.setScalar(0.075 * scale);
  const g = grp(core, halo); g.userData.flame = { core, halo, seed: Math.random() * 100, base: scale, lit: 0 };
  core.visible = halo.visible = false;
  return g;
}
export function updateFlame(f, t) {
  const d = f.userData.flame; const lit = d.lit;
  d.core.visible = d.halo.visible = lit > 0.01;
  if (!d.core.visible) return;
  const n = Math.sin(t * 13 + d.seed) * 0.5 + Math.sin(t * 23.7 + d.seed * 2) * 0.3 + Math.sin(t * 7.1 + d.seed) * 0.2;
  d.core.scale.set(0.014 * d.base * lit * (1 + n * 0.06), 0.034 * d.base * lit * (1 + n * 0.12), 1);
  d.core.material.rotation = n * 0.05;
  d.halo.material.opacity = 0.4 * lit * (0.9 + n * 0.1);
}
export function taper({ h = 0.28, color = '#f4efe4', holder = mat.silver() } = {}) {
  const g = new THREE.Group();
  const base = mesh(lathe([[0, 0], [0.04, 0], [0.042, 0.006], [0.02, 0.014], [0.012, 0.05], [0.016, 0.07], [0.012, 0.078], [0, 0.078]]), holder);
  const wax = mesh(new THREE.CylinderGeometry(0.0105, 0.012, h, 24), mat.wax(color)); wax.position.y = 0.075 + h / 2;
  const wick = mesh(new THREE.CylinderGeometry(0.0008, 0.0008, 0.01, 6), mat.matteBlack(), false); wick.position.y = 0.075 + h + 0.004;
  const f = flame(1); f.position.y = 0.075 + h + 0.006;
  g.add(base, wax, wick, f); g.userData.flames = [f]; return g;
}
export function votive({ color = '#f4efe4' } = {}) {
  const g = new THREE.Group();
  const glass = mesh(lathe([[0, 0], [0.032, 0], [0.034, 0.075], [0.032, 0.075], [0.03, 0.006], [0, 0.006]]), mat.glass());
  const wax = mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.016, 24), mat.wax(color)); wax.position.y = 0.014;
  const cup = mesh(new THREE.CylinderGeometry(0.0195, 0.0195, 0.015, 24, 1, true), mat.aluminium()); cup.position.y = 0.0135;
  const f = flame(0.8); f.position.y = 0.025;
  g.add(glass, wax, cup, f); g.userData.flames = [f]; return g;
}
export function pillar({ h = 0.15, r = 0.035, color = '#f1ebdf' } = {}) {
  const wax = mesh(new THREE.CylinderGeometry(r, r, h, 32), mat.wax(color)); wax.position.y = h / 2;
  const top = mesh(new THREE.TorusGeometry(r * 0.88, 0.004, 8, 32), mat.wax(color)); top.rotation.x = Math.PI / 2; top.position.y = h;
  const f = flame(1.1); f.position.y = h + 0.004;
  const g = grp(wax, top, f); g.userData.flames = [f]; return g;
}
export function candelabra({ arms = 3, h = 0.42 } = {}) {
  const g = new THREE.Group(); const flames = [];
  const stem = mesh(lathe([[0, 0], [0.07, 0], [0.072, 0.01], [0.03, 0.03], [0.012, 0.08], [0.018, 0.12], [0.01, h * 0.62], [0, h * 0.62]]), mat.gold());
  g.add(stem);
  for (let i = 0; i < arms; i++) {
    const a = (i / arms) * Math.PI * 2; const R = arms === 1 ? 0 : 0.11;
    const arm = new THREE.CatmullRomCurve3([new THREE.Vector3(0, h * 0.55, 0), new THREE.Vector3(Math.cos(a) * R * 0.6, h * 0.5, Math.sin(a) * R * 0.6), new THREE.Vector3(Math.cos(a) * R, h * 0.62, Math.sin(a) * R)]);
    g.add(mesh(new THREE.TubeGeometry(arm, 20, 0.006, 8), mat.gold()));
    const cup = mesh(lathe([[0, 0], [0.018, 0], [0.022, 0.018], [0.014, 0.02], [0, 0.02]]), mat.gold()); cup.position.set(Math.cos(a) * R, h * 0.62, Math.sin(a) * R); g.add(cup);
    const wax = mesh(new THREE.CylinderGeometry(0.0095, 0.011, 0.2, 20), mat.wax('#f3ecdf')); wax.position.set(cup.position.x, h * 0.62 + 0.11, cup.position.z); g.add(wax);
    const f = flame(1); f.position.set(cup.position.x, h * 0.62 + 0.215, cup.position.z); g.add(f); flames.push(f);
  }
  g.userData.flames = flames; return g;
}
export function lantern({ color = '#1d1c1f' } = {}) {
  const g = new THREE.Group(); const fm = mat.blackMetal();
  const w = 0.13, h = 0.22;
  g.add(mesh(rbox(w + 0.02, 0.015, w + 0.02, 0.003), fm).translateY(0.0075));
  const roof = mesh(new THREE.ConeGeometry(w * 0.78, 0.06, 4), fm); roof.rotation.y = Math.PI / 4; roof.position.y = h + 0.03; g.add(roof);
  const ring = mesh(new THREE.TorusGeometry(0.018, 0.003, 8, 24), fm); ring.position.y = h + 0.075; g.add(ring);
  for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const p = mesh(new THREE.BoxGeometry(0.008, h, 0.008), fm); p.position.set(x * w / 2, h / 2, z * w / 2); g.add(p); }
  const glass = mesh(new THREE.BoxGeometry(w - 0.004, h - 0.02, w - 0.004), mat.glass()); glass.position.y = h / 2; g.add(glass);
  const c = pillar({ h: 0.09, r: 0.028 }); c.position.y = 0.015; g.add(c);
  g.userData.flames = c.userData.flames; return g;
}

// ---------------- Food ----------------
export function cake({ tiers = 3, color = '#f6efe6', accent = '#4C2030' } = {}) {
  const g = new THREE.Group(); let y = 0.012; const flames = [];
  const stand = mesh(lathe([[0, 0], [0.09, 0], [0.095, 0.004], [0.03, 0.01], [0.025, 0.05], [0.2, 0.06], [0.2, 0.068], [0, 0.068]]), mat.porcelain('#f8f6f2'));
  g.add(stand); y = 0.068;
  const radii = [0.17, 0.125, 0.085].slice(0, tiers); const hts = [0.13, 0.11, 0.09];
  const cream = mat.buttercream(color);
  radii.forEach((r, i) => {
    const h = hts[i];
    const prof = [[0, 0], [r - 0.006, 0], [r, 0.006], [r + 0.0012 * Math.sin(1), h * 0.5], [r, h - 0.008], [r - 0.008, h], [0, h]];
    const t = mesh(lathe(prof, 96), cream); t.position.y = y; g.add(t);
    // piped pearl border
    const pearls = new THREE.InstancedMesh(new THREE.SphereGeometry(0.0075, 12, 8), cream, 64);
    const dm = new THREE.Object3D();
    for (let k = 0; k < 64; k++) { const a = k / 64 * Math.PI * 2; dm.position.set(Math.cos(a) * (r - 0.002), y + 0.005, Math.sin(a) * (r - 0.002)); dm.scale.set(1, 0.8, 1); dm.updateMatrix(); pearls.setMatrixAt(k, dm.matrix); }
    pearls.castShadow = true; g.add(pearls);
    // ribbon band
    const band = mesh(new THREE.CylinderGeometry(r + 0.001, r + 0.001, 0.014, 96, 1, true), mat.satin(accent)); band.position.y = y + 0.024; g.add(band);
    y += h;
  });
  // berries + petals on top
  const top = radii[radii.length - 1];
  for (let k = 0; k < 9; k++) { const a = k * 2.4, rr = Math.sqrt(k / 9) * top * 0.55; const b = mesh(new THREE.SphereGeometry(0.011, 16, 12), mat.berry(k % 3 ? '#5b0d1e' : '#2a1636')); b.position.set(Math.cos(a) * rr, y + 0.008, Math.sin(a) * rr); g.add(b); }
  g.userData.top = y;
  return g;
}
export function birthdayCandles(n = 7, r = 0.06, y = 0) {
  const g = new THREE.Group(); const flames = [];
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2;
    const c = new THREE.Group();
    const stick = mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.075, 12), mat.wax(i % 2 ? '#EEE7EC' : '#C5C9CE')); stick.position.y = 0.0375; c.add(stick);
    const f = flame(0.65); f.position.y = 0.08; c.add(f); flames.push(f);
    c.position.set(Math.cos(a) * r, y, Math.sin(a) * r); g.add(c);
  }
  g.userData.flames = flames; return g;
}
export function macaron(color) {
  const shell = new THREE.SphereGeometry(0.02, 24, 12); const m = mat.satin(color);
  const top = mesh(shell, m); top.scale.set(1, 0.42, 1); top.position.y = 0.017;
  const bot = mesh(shell, m); bot.scale.set(1, 0.32, 1); bot.position.y = 0.006;
  const fill = mesh(new THREE.CylinderGeometry(0.0175, 0.0175, 0.007, 24), mat.buttercream('#f4ead8')); fill.position.y = 0.012;
  return grp(top, bot, fill);
}
export function croissant() {
  const pts = []; for (let i = 0; i <= 8; i++) { const a = -1.1 + i / 8 * 2.2; pts.push(new THREE.Vector3(Math.sin(a) * 0.05, 0, Math.cos(a) * 0.05 - 0.05)); }
  const curve = new THREE.CatmullRomCurve3(pts);
  const geo = new THREE.TubeGeometry(curve, 48, 0.022, 20);
  const pos = geo.attributes.position; const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) { // taper ends + flatten + layered ridges
    const seg = Math.floor(i / 21) / 48; const taper = Math.sin(seg * Math.PI) * 0.75 + 0.25;
    const c = curve.getPointAt(Math.min(seg, 1)); v.fromBufferAttribute(pos, i).sub(c).multiplyScalar(taper * (1 + 0.08 * Math.sin(seg * 60))); v.y *= 0.7; v.add(c);
    pos.setXYZ(i, v.x, v.y + 0.016, v.z);
  }
  geo.computeVertexNormals();
  return grp(mesh(geo, mat.bread()));
}
export function breadRoll() {
  const g = new THREE.SphereGeometry(0.035, 32, 20); const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setY(i, y > 0 ? y * 0.75 : y * 0.25); p.setX(i, p.getX(i) * 1.25); }
  g.computeVertexNormals(); const m = mesh(g, mat.bread()); m.position.y = 0.009; return grp(m);
}
export function canapeBoard({ n = 10 } = {}) {
  const g = new THREE.Group();
  const board = mesh(rbox(0.42, 0.012, 0.16, 0.004), mat.slate()); board.position.y = 0.006; g.add(board);
  for (let i = 0; i < n; i++) {
    const x = -0.18 + (i % 5) * 0.09, z = i < 5 ? -0.035 : 0.035;
    const base = mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.012, 20), mat.bread()); base.position.set(x, 0.018, z); g.add(base);
    const top = mesh(new THREE.SphereGeometry(0.012, 16, 10), mat.berry(i % 2 ? '#c46a4a' : '#e8d9b8')); top.scale.y = 0.6; top.position.set(x, 0.026, z); g.add(top);
    const herb = mesh(new THREE.PlaneGeometry(0.012, 0.006), mat.leaf()); herb.rotation.x = -1.2; herb.position.set(x + 0.004, 0.032, z); g.add(herb);
  }
  return g;
}
export function saladBowl() {
  const g = bowl({ d: 0.26, h: 0.08, material: mat.wood('#8a6440') });
  const leaves = new THREE.InstancedMesh(new THREE.SphereGeometry(0.022, 10, 6), mat.leaf(), 70); const d = new THREE.Object3D();
  for (let i = 0; i < 70; i++) { const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * 0.1; d.position.set(Math.cos(a) * r, 0.06 + Math.random() * 0.02 - r * 0.2, Math.sin(a) * r); d.rotation.set(Math.random() * 3, Math.random() * 3, 0); d.scale.set(1.3, 0.15, 0.9); d.updateMatrix(); leaves.setMatrixAt(i, d.matrix); }
  g.add(leaves);
  const tom = new THREE.InstancedMesh(new THREE.SphereGeometry(0.011, 14, 10), mat.berry('#b8281c'), 10);
  for (let i = 0; i < 10; i++) { const a = Math.random() * 6.28, r = Math.random() * 0.08; d.position.set(Math.cos(a) * r, 0.075, Math.sin(a) * r); d.rotation.set(0, 0, 0); d.scale.setScalar(1); d.updateMatrix(); tom.setMatrixAt(i, d.matrix); }
  g.add(tom); return g;
}
export function fruitBowl() {
  const g = bowl({ d: 0.24, h: 0.07, material: mat.stoneware('#d9d4cb') });
  const colors = ['#e07b1f', '#d8661a', '#8c1d2c', '#c9a23a'];
  for (let i = 0; i < 9; i++) { const a = i * 2.2, r = i ? 0.055 : 0; const f = mesh(new THREE.SphereGeometry(0.032, 24, 16), mat.berry(colors[i % 4])); f.material = new THREE.MeshPhysicalMaterial({ color: colors[i % 4], roughness: 0.5, clearcoat: 0.4 }); f.position.set(Math.cos(a) * r, 0.05 + (i ? 0 : 0.03), Math.sin(a) * r); f.scale.y = 0.9; g.add(f); }
  return g;
}

// ---------------- Stationery & tech ----------------
export function notebook({ cover = '#26232B', w = 0.15, l = 0.21 } = {}) {
  const g = new THREE.Group();
  const c = mesh(rbox(w, 0.014, l, 0.004), mat.leather(cover)); c.position.y = 0.007; g.add(c);
  const pages = mesh(new THREE.BoxGeometry(w - 0.006, 0.011, l - 0.006), mat.paper('#f6f1e6')); pages.position.set(0.0035, 0.007, 0); g.add(pages);
  const band = mesh(new THREE.BoxGeometry(0.004, 0.0152, l + 0.0005), mat.leather('#4C2030')); band.position.set(w / 2 - 0.02, 0.007, 0); g.add(band);
  return g;
}
export function pen(material = mat.brushedGold()) {
  const b = mesh(new THREE.CylinderGeometry(0.0045, 0.004, 0.14, 20), mat.leather('#1a181c')); b.rotation.x = Math.PI / 2; b.position.y = 0.005;
  const cap = mesh(new THREE.CylinderGeometry(0.0048, 0.0048, 0.055, 20), material); cap.rotation.x = Math.PI / 2; cap.position.set(0, 0.005, 0.045);
  const clip = mesh(new THREE.BoxGeometry(0.002, 0.002, 0.04), material); clip.position.set(0, 0.0095, 0.045);
  return grp(b, cap, clip);
}
export function laptop({ screenMap } = {}) {
  const g = new THREE.Group(); const al = mat.aluminium();
  const base = mesh(rbox(0.31, 0.012, 0.215, 0.006), al); base.position.y = 0.006; g.add(base);
  const kb = mesh(new THREE.BoxGeometry(0.26, 0.001, 0.1), mat.matteBlack()); kb.position.set(0, 0.0125, -0.01); g.add(kb);
  const tp = mesh(new THREE.BoxGeometry(0.11, 0.0005, 0.065), mat.plastic('#aeb1b5')); tp.position.set(0, 0.0125, 0.068); g.add(tp);
  const lid = new THREE.Group(); lid.position.set(0, 0.012, -0.105);
  const shell = mesh(rbox(0.31, 0.006, 0.21, 0.004), al); shell.position.set(0, 0, -0.105); lid.add(shell);
  const scr = mesh(new THREE.PlaneGeometry(0.29, 0.185), screenMap ? mat.screen(screenMap, 0.9) : mat.matteBlack()); scr.rotation.x = Math.PI / 2; scr.rotation.z = Math.PI; scr.rotation.y = Math.PI; scr.position.set(0, 0.0032, -0.105); lid.add(scr);
  lid.rotation.x = -1.95 + Math.PI / 2 + 0.0; lid.rotation.x = Math.PI - 1.92 - Math.PI / 2 + Math.PI / 2; // ~110 deg open
  lid.rotation.x = Math.PI * 0.39;
  g.add(lid); return g;
}
export function tablet({ screenMap } = {}) {
  const g = new THREE.Group();
  const b = mesh(rbox(0.18, 0.007, 0.25, 0.008), mat.aluminium()); b.position.y = 0.0035; g.add(b);
  const s = mesh(new THREE.PlaneGeometry(0.165, 0.235), screenMap ? mat.screen(screenMap, 0.8) : mat.matteBlack()); s.rotation.x = -Math.PI / 2; s.position.y = 0.0072; g.add(s);
  return g;
}
export function gooseneckMic() {
  const g = new THREE.Group(); const bm = mat.blackMetal();
  const base = mesh(rbox(0.12, 0.035, 0.16, 0.012), bm); base.position.y = 0.0175; g.add(base);
  const btn = mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.004, 24), mat.plastic('#1b1a1d')); btn.position.set(0, 0.036, 0.04); g.add(btn);
  const led = mesh(new THREE.TorusGeometry(0.0125, 0.0015, 8, 32), mat.emissive('#ff3b3b', 0.0)); led.rotation.x = Math.PI / 2; led.position.set(0, 0.038, 0.04); g.add(led);
  const curve = new THREE.CubicBezierCurve3(new THREE.Vector3(0, 0.035, -0.04), new THREE.Vector3(0, 0.26, -0.06), new THREE.Vector3(0, 0.34, 0.06), new THREE.Vector3(0, 0.3, 0.16));
  g.add(mesh(new THREE.TubeGeometry(curve, 60, 0.0045, 10), bm));
  const head = mesh(new THREE.CylinderGeometry(0.008, 0.01, 0.05, 20), mat.grille()); head.position.set(0, 0.29, 0.18); head.rotation.x = 1.9; g.add(head);
  const ring = mesh(new THREE.TorusGeometry(0.0085, 0.0018, 8, 24), mat.emissive('#ff4a4a', 0.0)); ring.position.set(0, 0.3, 0.165); ring.rotation.x = 1.9 - Math.PI / 2; g.add(ring);
  g.userData.leds = [led.material, ring.material];
  led.material = led.material.clone(); ring.material = ring.material.clone(); g.userData.leds = [led.material, ring.material];
  return g;
}
export function handheldMic() {
  const g = new THREE.Group();
  const body = mesh(new THREE.CylinderGeometry(0.016, 0.011, 0.18, 24), mat.blackMetal()); body.rotation.z = Math.PI / 2; body.position.y = 0.017; g.add(body);
  const head = mesh(new THREE.SphereGeometry(0.026, 24, 16), mat.grille()); head.position.set(0.11, 0.024, 0); g.add(head);
  const band = mesh(new THREE.CylinderGeometry(0.0175, 0.0175, 0.008, 24), mat.silver()); band.rotation.z = Math.PI / 2; band.position.set(0.086, 0.019, 0); g.add(band);
  return g;
}
export function badge({ map } = {}) {
  const g = new THREE.Group();
  const c = mesh(new THREE.BoxGeometry(0.075, 0.001, 0.105), [mat.paper(), mat.paper(), map ? mat.printed(map) : mat.paper(), mat.paper(), mat.paper(), mat.paper()]); c.position.y = 0.0006; g.add(c);
  const sleeve = mesh(new THREE.BoxGeometry(0.079, 0.0012, 0.11), new THREE.MeshPhysicalMaterial({ color: '#fff', roughness: 0.08, transmission: 1, thickness: 0.001 })); sleeve.position.y = 0.0015; g.add(sleeve);
  // lanyard loop
  const pts = []; for (let i = 0; i <= 24; i++) { const a = i / 24 * Math.PI * 2; pts.push(new THREE.Vector3(Math.sin(a) * 0.07, 0.002, -0.06 - (1 - Math.cos(a)) * 0.09)); }
  const lan = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 80, 0.004, 4, true), mat.satin('#4C2030'), false); lan.scale.y = 0.2; g.add(lan);
  return g;
}

// ---------------- Celebration ----------------
export function giftBox({ w = 0.14, h = 0.1, d = 0.14, paper = T.wrapPaper(), ribbon = '#4C2030' } = {}) {
  const g = new THREE.Group();
  const pm = new THREE.MeshPhysicalMaterial({ map: paper, roughness: 0.45, clearcoat: 0.5, clearcoatRoughness: 0.3 });
  const box = mesh(rbox(w, h, d, 0.004), pm); box.position.y = h / 2; g.add(box);
  const rm = mat.satin(ribbon);
  const r1 = mesh(new THREE.BoxGeometry(w + 0.002, h + 0.002, 0.018), rm); r1.position.y = h / 2; g.add(r1);
  const r2 = mesh(new THREE.BoxGeometry(0.018, h + 0.002, d + 0.002), rm); r2.position.y = h / 2; g.add(r2);
  for (const s of [-1, 1]) { const loop = mesh(new THREE.TorusGeometry(0.024, 0.007, 10, 24), rm); loop.scale.set(1, 0.5, 1); loop.position.set(s * 0.022, h + 0.008, 0); loop.rotation.set(Math.PI / 2, 0, s * 0.3); g.add(loop); }
  const knot = mesh(new THREE.SphereGeometry(0.01, 12, 8), rm); knot.position.y = h + 0.008; g.add(knot);
  return g;
}
export function balloon(color) {
  const g = new THREE.Group();
  const geo = new THREE.SphereGeometry(0.13, 40, 28); const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y < 0) { const k = 1 + (y / 0.13) * 0.18; p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } p.setY(i, y * 1.12); }
  geo.computeVertexNormals();
  const b = mesh(geo, mat.latex(color)); g.add(b);
  const knot = mesh(new THREE.ConeGeometry(0.012, 0.02, 12), mat.latex(color)); knot.position.y = -0.152; g.add(knot);
  return g;
}
export function confetti(count = 260, colors = ['#d9b77a', '#4C2030', '#C5C9CE', '#EEE7EC', '#ffffff'], spread = 0.7) {
  const geo = new THREE.PlaneGeometry(0.012, 0.007);
  const m = new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide, roughness: 0.35, metalness: 0.5, vertexColors: false });
  const inst = new THREE.InstancedMesh(geo, m, count); const d = new THREE.Object3D(); const c = new THREE.Color();
  const data = [];
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * spread;
    data.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, ry: Math.random() * 6.3, rx: -Math.PI / 2 + (Math.random() - 0.5) * 0.4, seed: Math.random() });
    inst.setColorAt(i, c.set(colors[i % colors.length]));
  }
  inst.userData.data = data; inst.castShadow = false; inst.receiveShadow = true;
  inst.userData.set = (prog, t = 0) => { // prog 0 = burst in air, 1 = settled
    for (let i = 0; i < count; i++) {
      const q = data[i]; const e = Math.min(1, Math.max(0, prog * 1.3 - q.seed * 0.3));
      const air = 1 - e;
      d.position.set(q.x * (0.3 + 0.7 * e), 0.002 + air * (0.6 + q.seed * 0.5) * Math.sin(Math.min(1, air) * Math.PI * 0.5 + 0.2), q.z * (0.3 + 0.7 * e));
      d.rotation.set(q.rx + air * (t * 4 + q.seed * 20), q.ry + air * t * 3, air * q.seed * 6);
      d.scale.setScalar(prog > 0 ? 1 : 0.0001); d.updateMatrix(); inst.setMatrixAt(i, d.matrix);
    }
    inst.instanceMatrix.needsUpdate = true;
  };
  inst.userData.set(0);
  return inst;
}
export function petals(count = 120, color = '#f1d6dc', spread = 0.5) {
  const geo = new THREE.SphereGeometry(0.012, 10, 6, 0, Math.PI * 2, 0, 0.9); geo.scale(1, 0.25, 0.7);
  const inst = new THREE.InstancedMesh(geo, mat.petal(color), count); const d = new THREE.Object3D();
  for (let i = 0; i < count; i++) { const a = Math.random() * 6.28, r = spread * (0.35 + Math.random() * 0.65); d.position.set(Math.cos(a) * r, 0.003, Math.sin(a) * r); d.rotation.set(Math.PI, Math.random() * 6.3, (Math.random() - 0.5) * 0.5); d.scale.setScalar(0.7 + Math.random() * 0.6); d.updateMatrix(); inst.setMatrixAt(i, d.matrix); }
  inst.receiveShadow = true; return inst;
}
export function gradCap(tassel = '#d9b77a') {
  const g = new THREE.Group(); const fab = mat.fabric('#1b1a1f');
  const skull = mesh(new THREE.CylinderGeometry(0.085, 0.09, 0.07, 32, 1, true), fab); skull.position.y = 0.035; skull.material = fab.clone(); skull.material.side = THREE.DoubleSide; g.add(skull);
  const board = mesh(rbox(0.25, 0.008, 0.25, 0.002), fab); board.position.y = 0.074; board.rotation.y = 0.785; g.add(board);
  const btn = mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.006, 16), mat.fabric('#1b1a1f')); btn.position.y = 0.081; g.add(btn);
  const tc = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0.082, 0), new THREE.Vector3(0.08, 0.08, 0.02), new THREE.Vector3(0.155, 0.075, 0.03), new THREE.Vector3(0.165, 0.02, 0.05)]);
  g.add(mesh(new THREE.TubeGeometry(tc, 30, 0.0022, 6), mat.satin(tassel)));
  const tas = mesh(new THREE.CylinderGeometry(0.003, 0.009, 0.045, 12), mat.satin(tassel)); tas.position.set(0.165, 0.0, 0.05); g.add(tas);
  return g;
}
export function diploma() {
  const g = new THREE.Group();
  const roll = mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.22, 32), mat.paper('#f7f2e5')); roll.rotation.z = Math.PI / 2; roll.position.y = 0.018; g.add(roll);
  const rib = mesh(new THREE.TorusGeometry(0.019, 0.004, 8, 24), mat.satin('#4C2030')); rib.rotation.y = Math.PI / 2; rib.position.y = 0.018; g.add(rib);
  const tail = mesh(new THREE.BoxGeometry(0.01, 0.001, 0.07), mat.satin('#4C2030')); tail.position.set(0, 0.001, 0.05); tail.rotation.y = 0.3; g.add(tail);
  return g;
}

// ---------------- Event equipment ----------------
export function roadCase({ w = 1.2, h = 0.7, d = 0.6, color = '#1a191c' } = {}) {
  const g = new THREE.Group(); const al = mat.aluminium();
  const body = mesh(rbox(w, h, d, 0.01), new THREE.MeshPhysicalMaterial({ color, roughness: 0.5, clearcoat: 0.3, normalMap: T.clothNormal('felt'), normalScale: new THREE.Vector2(0.6, 0.6) })); body.position.y = h / 2 + 0.07; g.add(body);
  // aluminium extrusions on edges
  const e = 0.025;
  for (const [x, y, z, sx, sy, sz] of [[0, 0.07, d / 2, w, e, e], [0, 0.07, -d / 2, w, e, e], [0, h + 0.07, d / 2, w, e, e], [0, h + 0.07, -d / 2, w, e, e], [w / 2, h / 2 + 0.07, d / 2, e, h, e], [-w / 2, h / 2 + 0.07, d / 2, e, h, e], [w / 2, h / 2 + 0.07, -d / 2, e, h, e], [-w / 2, h / 2 + 0.07, -d / 2, e, h, e], [0, h * 0.62 + 0.07, d / 2, w, 0.02, 0.012], [0, h * 0.62 + 0.07, -d / 2, w, 0.02, 0.012]]) {
    const b = mesh(new THREE.BoxGeometry(sx, sy, sz), al); b.position.set(x, y, z); g.add(b);
  }
  for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const corner = mesh(new THREE.SphereGeometry(0.035, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat.chrome()); corner.position.set(x * w / 2, h + 0.07, z * d / 2); g.add(corner);
    const caster = mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.025, 20), mat.rubber()); caster.rotation.z = Math.PI / 2; caster.position.set(x * (w / 2 - 0.08), 0.035, z * (d / 2 - 0.08)); g.add(caster);
  }
  const lid = new THREE.Group(); lid.position.set(0, h + 0.07, -d / 2);
  const lidPanel = mesh(rbox(w, 0.03, d, 0.008), body.material); lidPanel.position.set(0, 0.015, d / 2); lid.add(lidPanel);
  g.add(lid); g.userData.lid = lid;
  const latch = mesh(new THREE.BoxGeometry(0.08, 0.04, 0.02), mat.chrome()); latch.position.set(0, h * 0.92, d / 2 + 0.01); g.add(latch);
  return enableShadows(g);
}
export function stageDeck({ w = 2, d = 1, h = 0.6 } = {}) {
  const g = new THREE.Group();
  const top = mesh(new THREE.BoxGeometry(w - 0.01, 0.03, d - 0.01), mat.stageDeck()); top.position.y = h - 0.015; g.add(top);
  const skirt = mesh(new THREE.BoxGeometry(w - 0.02, h - 0.03, d - 0.02), mat.velvet('#141316')); skirt.position.y = (h - 0.03) / 2; g.add(skirt);
  return enableShadows(g);
}
export function trussSegment(len = 3, s = 0.29) {
  const g = new THREE.Group(); const al = mat.aluminium();
  const chord = new THREE.CylinderGeometry(0.024, 0.024, len, 10); chord.rotateZ(Math.PI / 2);
  for (const [y, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const c = mesh(chord, al); c.position.set(0, y * s / 2, z * s / 2); g.add(c); }
  const n = Math.round(len / s); const diag = new THREE.CylinderGeometry(0.009, 0.009, Math.hypot(s, len / n), 6);
  for (let i = 0; i < n; i++) {
    const x = -len / 2 + (i + 0.5) * len / n; const ang = Math.atan2(len / n, s) * (i % 2 ? 1 : -1);
    for (const [face, rot] of [[0, 0], [1, 1], [2, 2], [3, 3]]) {
      const dg = mesh(diag, al, false); dg.rotation.order = 'YXZ';
      if (face < 2) { dg.position.set(x, 0, (face ? 1 : -1) * s / 2); dg.rotation.z = ang; }
      else { dg.position.set(x, (face === 2 ? 1 : -1) * s / 2, 0); dg.rotation.set(Math.PI / 2, 0, ang); }
      g.add(dg);
    }
  }
  return g;
}
export function movingHead() {
  const g = new THREE.Group(); const bm = mat.blackMetal();
  const base = mesh(rbox(0.3, 0.12, 0.3, 0.02), bm); g.add(base);
  const yoke = new THREE.Group(); yoke.position.y = -0.08; g.add(yoke);
  for (const s of [-1, 1]) { const arm = mesh(new THREE.BoxGeometry(0.03, 0.22, 0.12), bm); arm.position.set(s * 0.14, -0.1, 0); yoke.add(arm); }
  const headG = new THREE.Group(); headG.position.y = -0.18; yoke.add(headG);
  const head = mesh(new THREE.CylinderGeometry(0.11, 0.12, 0.28, 24), bm); headG.add(head);
  const lensM = new THREE.MeshStandardMaterial({ color: '#000', emissive: '#fff', emissiveIntensity: 0 });
  const lens = mesh(new THREE.CircleGeometry(0.09, 32), lensM, false); lens.rotation.x = Math.PI / 2; lens.position.y = -0.141; headG.add(lens);
  g.userData = { yoke, headG, lensM };
  return g;
}
export function beamCone(color = '#ffffff', len = 7, r = 0.9) {
  const geo = new THREE.CylinderGeometry(0.08, r, len, 40, 8, true); geo.translate(0, -len / 2, 0);
  const m = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uI: { value: 0 }, uLen: { value: len } },
    vertexShader: `varying float vY; varying vec3 vN; varying vec3 vV; void main(){ vY = -position.y; vec4 mv = modelViewMatrix*vec4(position,1.); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `uniform vec3 uColor; uniform float uI; uniform float uLen; varying float vY; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(abs(dot(vN, vV)), 1.6); float fall = pow(1.-clamp(vY/uLen,0.,1.),1.6); gl_FragColor = vec4(uColor*uI*f*fall*0.55, 1.); }`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
  const o = new THREE.Mesh(geo, m); o.userData.beam = m; return o;
}
export function lineArray(boxes = 6) {
  const g = new THREE.Group(); const bm = mat.blackMetal();
  for (let i = 0; i < boxes; i++) {
    const b = new THREE.Group();
    const cab = mesh(rbox(0.75, 0.24, 0.45, 0.01), mat.matteBlack()); b.add(cab);
    const gr = mesh(new THREE.BoxGeometry(0.72, 0.2, 0.01), mat.grille()); gr.position.z = 0.226; b.add(gr);
    b.position.y = -i * 0.25; b.rotation.x = i * 0.04; g.add(b);
  }
  const frame = mesh(new THREE.BoxGeometry(0.82, 0.06, 0.5), bm); frame.position.y = 0.15; g.add(frame);
  return enableShadows(g);
}
export function subwoofer() {
  const g = new THREE.Group();
  g.add(mesh(rbox(0.7, 0.6, 0.8, 0.012), mat.matteBlack()).translateY(0.3));
  const gr = mesh(new THREE.BoxGeometry(0.66, 0.54, 0.01), mat.grille()); gr.position.set(0, 0.3, 0.401); g.add(gr);
  return enableShadows(g);
}
export function ledTile(w, h) {
  const g = new THREE.Group();
  const back = mesh(new THREE.BoxGeometry(w, h, 0.08), mat.matteBlack()); back.position.z = -0.04; g.add(back);
  return g;
}
export function tripodCamera() {
  const g = new THREE.Group(); const bm = mat.blackMetal();
  const H = 1.45;
  for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2; const leg = mesh(new THREE.CylinderGeometry(0.012, 0.009, 1.5, 10), bm); leg.position.set(Math.cos(a) * 0.28, H / 2, Math.sin(a) * 0.28); leg.lookAt(0, H * 2, 0); leg.rotateX(Math.PI / 2); g.add(leg); const foot = mesh(new THREE.SphereGeometry(0.016, 10, 8), mat.rubber()); foot.position.set(Math.cos(a) * 0.56, 0.01, Math.sin(a) * 0.56); g.add(foot); }
  const col = mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.3, 12), bm); col.position.y = H + 0.05; g.add(col);
  const cam = new THREE.Group(); cam.position.y = H + 0.24; g.add(cam);
  const body = mesh(rbox(0.15, 0.11, 0.08, 0.015), mat.leather('#151417')); cam.add(body);
  const grip = mesh(rbox(0.04, 0.1, 0.09, 0.015), mat.leather('#151417')); grip.position.set(-0.07, -0.005, 0.01); cam.add(grip);
  const prism = mesh(new THREE.BoxGeometry(0.06, 0.04, 0.06), bm); prism.position.y = 0.07; cam.add(prism);
  const lens = mesh(new THREE.CylinderGeometry(0.038, 0.035, 0.14, 32), bm); lens.rotation.x = Math.PI / 2; lens.position.z = 0.11; cam.add(lens);
  const ring = mesh(new THREE.CylinderGeometry(0.039, 0.039, 0.02, 32), mat.rubber()); ring.rotation.x = Math.PI / 2; ring.position.z = 0.09; cam.add(ring);
  const glassM = new THREE.MeshPhysicalMaterial({ color: '#0b0d12', roughness: 0.02, metalness: 0.2, clearcoat: 1, iridescence: 0.6 });
  const front = mesh(new THREE.CircleGeometry(0.031, 32), glassM); front.position.z = 0.181; cam.add(front);
  const flashM = new THREE.MeshStandardMaterial({ color: '#111', emissive: '#fff', emissiveIntensity: 0 });
  const flashHead = mesh(rbox(0.07, 0.04, 0.05, 0.006), bm); flashHead.position.set(0, 0.12, 0.01); cam.add(flashHead);
  const flashLens = mesh(new THREE.PlaneGeometry(0.06, 0.03), flashM); flashLens.position.set(0, 0.12, 0.036); cam.add(flashLens);
  g.userData = { cam, flashM };
  return enableShadows(g);
}
export function softbox() {
  const g = new THREE.Group(); const bm = mat.blackMetal();
  for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2; const leg = mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.6, 8), bm); leg.position.set(Math.cos(a) * 0.2, 0.25, Math.sin(a) * 0.2); leg.lookAt(0, 0.9, 0); leg.rotateX(Math.PI / 2); g.add(leg); }
  const pole = mesh(new THREE.CylinderGeometry(0.014, 0.014, 1.5, 10), bm); pole.position.y = 1.1; g.add(pole);
  const box = new THREE.Group(); box.position.y = 1.8; g.add(box);
  const shell = mesh(new THREE.CylinderGeometry(0.42, 0.08, 0.35, 8, 1, true), new THREE.MeshStandardMaterial({ color: '#151417', roughness: 0.8, side: THREE.DoubleSide })); shell.rotation.x = -Math.PI / 2; shell.position.z = 0.17; box.add(shell);
  const diff = new THREE.MeshStandardMaterial({ color: '#fff', emissive: '#fff8f0', emissiveIntensity: 0.0, side: THREE.DoubleSide });
  const panel = mesh(new THREE.CircleGeometry(0.42, 8), diff, false); panel.position.z = 0.345; box.add(panel);
  g.userData = { box, diff };
  return enableShadows(g);
}
export function lectern() {
  const g = new THREE.Group(); const w = mat.wood('#3a2a22');
  const body = mesh(rbox(0.6, 1.05, 0.45, 0.01), w); body.position.y = 0.525; g.add(body);
  const top = mesh(rbox(0.68, 0.04, 0.5, 0.01), w); top.position.set(0, 1.08, 0.02); top.rotation.x = 0.2; g.add(top);
  const plate = mesh(new THREE.BoxGeometry(0.4, 0.14, 0.01), mat.brushedGold()); plate.position.set(0, 0.8, 0.231); g.add(plate);
  return enableShadows(g);
}
export function plinth(h = 0.9) {
  const g = new THREE.Group();
  g.add(mesh(rbox(0.5, h, 0.5, 0.01), mat.porcelain('#f5f4f5')).translateY(h / 2));
  return g;
}
export function booth({ w = 3, d = 2, h = 2.5, accent = '#4C2030', graphic } = {}) {
  const g = new THREE.Group(); const white = new THREE.MeshPhysicalMaterial({ color: '#f5f4f5', roughness: 0.4, clearcoat: 0.3 });
  const floor = mesh(new THREE.BoxGeometry(w, 0.04, d), mat.fabric('#d6d9de')); floor.position.y = 0.02; g.add(floor);
  const back = mesh(new THREE.BoxGeometry(w, h, 0.06), white); back.position.set(0, h / 2, -d / 2); g.add(back);
  const side = mesh(new THREE.BoxGeometry(0.06, h, d * 0.6), white); side.position.set(-w / 2, h / 2, -d * 0.2); g.add(side);
  const fascia = mesh(new THREE.BoxGeometry(w, 0.3, 0.08), new THREE.MeshPhysicalMaterial({ color: accent, roughness: 0.35, clearcoat: 0.5 })); fascia.position.set(0, h - 0.15, -d / 2 + 0.07); g.add(fascia);
  if (graphic) { const gp = mesh(new THREE.PlaneGeometry(w * 0.6, h * 0.5), mat.screen(graphic, 0.6)); gp.position.set(w * 0.1, h * 0.5, -d / 2 + 0.035); g.add(gp); }
  const counter = mesh(rbox(1.1, 1, 0.5, 0.02), white); counter.position.set(w * 0.25, 0.5, d * 0.25); g.add(counter);
  const ctop = mesh(new THREE.BoxGeometry(1.14, 0.03, 0.54), new THREE.MeshPhysicalMaterial({ color: accent, roughness: 0.3, clearcoat: 0.6 })); ctop.position.set(w * 0.25, 1.015, d * 0.25); g.add(ctop);
  return enableShadows(g);
}
export function stringLights(points, color = '#ffd9a0') {
  const curve = new THREE.CatmullRomCurve3(points);
  const g = new THREE.Group();
  g.add(mesh(new THREE.TubeGeometry(curve, 80, 0.004, 4), mat.matteBlack(), false));
  const bulbM = new THREE.MeshStandardMaterial({ color: '#fff', emissive: color, emissiveIntensity: 0 });
  const n = Math.round(curve.getLength() / 0.45);
  const inst = new THREE.InstancedMesh(new THREE.SphereGeometry(0.03, 12, 8), bulbM, n); const d = new THREE.Object3D();
  for (let i = 0; i < n; i++) { d.position.copy(curve.getPointAt(i / n)).y -= 0.04; d.updateMatrix(); inst.setMatrixAt(i, d.matrix); }
  g.add(inst); g.userData.bulb = bulbM; return g;
}

// Chiavari chair — the classic event-rental chair. Faces +Z (sitter looks toward +Z).
export function chiavari({ frame = mat.gold(), cushion = '#f5f4f5' } = {}) {
  const g = new THREE.Group(); const seatH = 0.45, w = 0.4, d = 0.4;
  const rod = (x1, y1, z1, x2, y2, z2, r = 0.011) => { const a = new THREE.Vector3(x1, y1, z1), b = new THREE.Vector3(x2, y2, z2); const l = a.distanceTo(b); const m = mesh(new THREE.CylinderGeometry(r, r, l, 10), frame); m.position.copy(a).add(b).multiplyScalar(0.5); m.lookAt(b); m.rotateX(Math.PI / 2); g.add(m); };
  // legs (front straight, back rising into the back frame)
  rod(-w / 2 + 0.02, 0, d / 2 - 0.02, -w / 2 + 0.03, seatH, d / 2 - 0.03); rod(w / 2 - 0.02, 0, d / 2 - 0.02, w / 2 - 0.03, seatH, d / 2 - 0.03);
  rod(-w / 2 + 0.01, 0, -d / 2 - 0.03, -w / 2 + 0.03, 0.92, -d / 2 + 0.02, 0.012); rod(w / 2 - 0.01, 0, -d / 2 - 0.03, w / 2 - 0.03, 0.92, -d / 2 + 0.02, 0.012);
  // stretchers
  for (const y of [0.14, 0.3]) { rod(-w / 2 + 0.02, y, d / 2 - 0.02, w / 2 - 0.02, y, d / 2 - 0.02, 0.008); rod(-w / 2 + 0.02, y, -d / 2 - 0.01, w / 2 - 0.02, y, -d / 2 - 0.01, 0.008); }
  // back rails + spindles
  for (const y of [0.6, 0.75, 0.9]) rod(-w / 2 + 0.03, y, -d / 2 + 0.015, w / 2 - 0.03, y, -d / 2 + 0.015, 0.01);
  for (let i = 1; i <= 4; i++) { const x = -w / 2 + 0.03 + i * (w - 0.06) / 5; rod(x, 0.6, -d / 2 + 0.015, x, 0.75, -d / 2 + 0.015, 0.006); }
  const seat = mesh(rbox(w - 0.02, 0.025, d - 0.02, 0.008), frame); seat.position.y = seatH; g.add(seat);
  const cush = mesh(rbox(w - 0.04, 0.045, d - 0.045, 0.02, 4), mat.fabric(cushion)); cush.position.set(0, seatH + 0.035, 0.005);
  const p = cush.geometry.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setY(i, p.getY(i) + 0.008 * Math.cos(p.getX(i) / w * Math.PI) * Math.cos(p.getZ(i) / d * Math.PI));
  cush.geometry.computeVertexNormals(); g.add(cush);
  return g;
}
// Cross-back wooden bistro chair for garden settings
export function crossBack({ wood = mat.wood('#7a5638') } = {}) {
  const g = new THREE.Group(); const seatH = 0.46, w = 0.44, d = 0.42;
  const box = (sx, sy, sz, x, y, z, rx = 0, rz = 0) => { const m = mesh(new THREE.BoxGeometry(sx, sy, sz), wood); m.position.set(x, y, z); m.rotation.set(rx, 0, rz); g.add(m); return m; };
  for (const sx of [-1, 1]) { box(0.035, seatH, 0.035, sx * (w / 2 - 0.02), seatH / 2, d / 2 - 0.02); box(0.035, 0.9, 0.035, sx * (w / 2 - 0.02), 0.45, -d / 2 + 0.02, -0.06); }
  const seat = mesh(rbox(w, 0.03, d, 0.006), wood); seat.position.y = seatH; g.add(seat);
  // woven rattan seat insert
  const rat = mesh(new THREE.BoxGeometry(w - 0.07, 0.006, d - 0.07), new THREE.MeshPhysicalMaterial({ color: '#c8a46a', roughness: 0.7, normalMap: T.clothNormal('linen'), normalScale: new THREE.Vector2(2, 2) })); rat.position.y = seatH + 0.016; g.add(rat);
  box(w - 0.04, 0.05, 0.025, 0, 0.86, -d / 2 + 0.0, -0.06);
  const l = Math.hypot(w - 0.06, 0.32); const ang = Math.atan2(0.32, w - 0.06);
  box(l, 0.025, 0.02, 0, 0.66, -d / 2 + 0.01, -0.06, ang); box(l, 0.025, 0.02, 0, 0.66, -d / 2 + 0.012, -0.06, -ang);
  return g;
}
// Stackable conference chair: upholstered shell on a chrome sled base
export function confChair({ color = '#3a3640' } = {}) {
  const g = new THREE.Group(); const ch = mat.chrome();
  const sled = new THREE.CatmullRomCurve3([[-0.22, 0, 0.24], [-0.22, 0, -0.22], [-0.21, 0.44, -0.2], [-0.21, 0.44, 0.18], [-0.22, 0.02, 0.24]].map(p => new THREE.Vector3(...p)));
  for (const s of [1, -1]) { const t = mesh(new THREE.TubeGeometry(sled, 60, 0.009, 8), ch); t.scale.x = s; g.add(t); }
  const seat = mesh(rbox(0.46, 0.06, 0.46, 0.025, 4), mat.fabric(color)); seat.position.set(0, 0.47, 0); g.add(seat);
  const back = mesh(rbox(0.46, 0.42, 0.05, 0.025, 4), mat.fabric(color)); back.position.set(0, 0.72, -0.22); back.rotation.x = -0.12; g.add(back);
  return g;
}
