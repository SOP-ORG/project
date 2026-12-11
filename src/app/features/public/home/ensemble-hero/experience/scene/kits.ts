// @ts-nocheck
/* eslint-disable */
// Category kits. Each builder returns a Kit for one marketplace category, styled
// for one occasion. Layout of the world (metres):
//   hero table at the origin · stage z -4.2..-7 · LED wall z -7.2 · booths x ±6.5
//   photographer front-right · buffet left · lounge right · crates parked right
import * as THREE from 'three';
import { Kit } from '../engine/anim';
import * as O from '../engine/objects';
import { mat, enableShadows, BRAND } from '../engine/materials';
import * as T from '../engine/textures';
import { arrangement, garland } from '../engine/florals';
import { perimeterPoints, TABLE_H } from '../engine/table';
import { instancer } from '../engine/instancing';

// seats sorted so the ones on the open (right) side of the frame come first, nearest the middle
function openSide(seats = []) {
  const pts = seats.filter(Boolean).map(p => ({ x: p.x, z: p.z }));
  return pts.sort((a, b) => (b.x - a.x) || (Math.abs(a.z) - Math.abs(b.z))).filter((_, i) => i < 6)
    .concat(pts.filter(p => p.x <= 0).slice(0, 2));
}
export const WORLD = { stageZ: -5.6, stageW: 6.4, stageD: 2.8, stageH: 0.6, ledZ: -7.15, ledW: 6, ledH: 3.0, ledY: 0.95, roomBack: -8.8, roomL: -11, roomR: 11, roomFront: 8 };

const place = (o, s, lx, lz, y = TABLE_H, ry = 0) => {
  const c = Math.cos(s.angle), sn = Math.sin(s.angle);
  o.position.set(s.x + lx * c + lz * sn, y, s.z - lx * sn + lz * c); o.rotation.y = s.angle + ry; return o;
};
const out = (s, d = 1.4) => [s.nx * d, 0.05, s.nz * d];

export function seatsFor(ev) {
  if (!ev.seats) return [];
  return perimeterPoints(ev.table, ev.seats, { sidesOnly: ev.sidesOnly });
}

// ---------------------------------------------------------------- Delivery & Setup
export function deliveryKit(ctx) {
  const k = new Kit('delivery', 'delivery');
  const sg = document.documentElement.dir === 'rtl' ? -1 : 1; // keep the crates on the open side of the frame
  const spots = [[2.75 * sg, -1.05, 0.12], [2.95 * sg, 0.6, -0.08], [-0.4 * sg, -2.55, 1.57]];
  const cases = spots.map(([x, z, r], i) => {
    const c = O.roadCase({ w: i === 2 ? 1.4 : 1.1, h: 0.72, d: 0.62 }); c.position.set(x, 0, z); c.rotation.y = r;
    k.add(c, { type: 'slide', from: i === 2 ? [-7 * sg, 0, -2] : [(7 + i) * sg, 0, 0.6 * i], spin: 0.15 * (i - 1), t0: i * 0.12, t1: 0.55 + i * 0.12 });
    return c;
  });
  // a dolly with a stack of chair cushions
  const dolly = new THREE.Group();
  dolly.add(enableShadows(new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.03, 0.9), mat.blackMetal())).translateY(0.09));
  for (let i = 0; i < 5; i++) { const cu = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.05, 0.4), mat.fabric(ctx.ev.chair?.cushion || '#f5f4f5')); cu.position.set(0, 0.13 + i * 0.055, -0.15); cu.rotation.y = i * 0.07; cu.castShadow = true; dolly.add(cu); }
  dolly.position.set(2.5 * sg, 0, 2.05); dolly.rotation.y = -0.4 * sg;
  k.add(dolly, { type: 'slide', from: [6 * sg, 0, 1], t0: 0.35, t1: 0.85 });
  // once the camera pulls back, the crew rolls the empty cases backstage (stage right)
  const back = [[6.4 * sg, -6.6], [7.6 * sg, -6.2], [6.9 * sg, -7.6]].map(([x, z]) => new THREE.Vector3(x, 0, z)); k.backstage = 0;
  k.onUpdate = (r) => { const b = k.backstage; const e = b < 0.5 ? 2 * b * b : 1 - Math.pow(-2 * b + 2, 2) / 2;
    cases.forEach((c, i) => { const p = Math.min(1, Math.max(0, (r - 0.62 - i * 0.07) / 0.3)); c.userData.lid.rotation.x = -1.85 * (1 - Math.pow(1 - p, 3)) * (1 - e); if (e > 0) { c.position.lerp(back[i], e); c.rotation.y += e * 0.6; } });
    if (e > 0) { dolly.position.lerp(new THREE.Vector3(5.8 * sg, 0, -7.4), e); } };
  k.anchor = new THREE.Vector3(2.8 * sg, 0.9, -0.2); k.exitType = 'shrink';
  return k;
}

// ---------------------------------------------------------------- Furniture & Equipment
// ---------------------------------------------------------------- real-world models (Poly Haven, CC0)
// Scanned-quality models are scaled to a real-world height and stood on the floor, centred on their footprint.
function fitModel(src, height) {
  const g = new THREE.Group(); g.add(src); g.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(g); const s = height / Math.max(1e-6, b.max.y - b.min.y);
  src.position.set(-(b.min.x + b.max.x) / 2, -b.min.y, -(b.min.z + b.max.z) / 2);
  g.scale.setScalar(s); const w = new THREE.Group(); w.add(g); w.updateMatrixWorld(true);
  return w;
}
function markShared(o) { o.traverse(m => { if (m.isMesh) m.userData.shared = true; }); return o; }
function realChair(assets, height = 0.93) {
  const m = assets.clone('diningChair'); if (!m) return null;
  const w = fitModel(m, height); return w;
}
// brass candle holder with a single flickering flame (the model's own flat flame is replaced by the scene's flame sprite)
function realCandelabra(assets, h = 0.46) {
  const src = assets.models.brassCandles; if (!src) return null;
  let node = null; src.traverse(o => { if (o.name === 'brass_candleholder_03') node = o; }); if (!node) return null;
  const c = markShared(node.clone(true)); c.position.set(0, 0, 0); c.rotation.set(0, 0, 0);
  let fm = null; c.traverse(o => { if (o.isMesh && /flame/i.test(o.material?.name || '')) fm = o; });
  const w = fitModel(c, h); const out = new THREE.Group(); out.add(w); out.updateMatrixWorld(true);
  const flames = [];
  if (fm) {
    const fb = new THREE.Box3().setFromObject(fm); fm.visible = false;
    const f = O.flame(1); f.position.set((fb.min.x + fb.max.x) / 2, fb.min.y + (fb.max.y - fb.min.y) * 0.3, (fb.min.z + fb.max.z) / 2);
    out.add(f); flames.push(f);
  }
  out.userData.flames = flames; return out;
}

function chairFor(ev, assets) {
  const c = ev.chair; if (!c) return null;
  if (c.type === 'tufted') { const r = realChair(assets); if (r) return r; }
  if (c.type === 'chiavari') return O.chiavari({ frame: c.frame === 'silver' ? mat.silver() : c.frame === 'black' ? mat.blackMetal() : mat.gold(), cushion: c.cushion });
  if (c.type === 'conference') return O.confChair({ color: c.cushion });
  if (c.type === 'crossback') return O.crossBack({});
  if (c.type === 'tufted') return O.chiavari({ frame: mat.blackMetal(), cushion: '#4C2030' });
  return O.chiavari({});
}
export function furnitureKit(ctx) {
  const { ev, assets } = ctx; const k = new Kit('furniture', 'furniture');
  const seats = seatsFor(ev);
  seats.forEach((s, i) => {
    const c = chairFor(ev, assets); if (!c) return;
    enableShadows(c); const back = ev.chair.type === 'conference' ? 0.34 : 0.3;
    c.position.set(s.x + s.nx * back, 0, s.z + s.nz * back); c.rotation.y = s.angle + Math.PI;
    k.add(c, { type: 'settle', from: [s.nx * 1.6, 0.35, s.nz * 1.6], spin: 1.2 * (i % 2 ? 1 : -1), tilt: 0.2 });
  });
  if (!ev.seats) { // concert: high stools around cocktail tables are in the venue; here a pair of bar stools
    for (let i = 0; i < 3; i++) { const a = i * 2.1 + 0.4; const st = stool(); st.position.set(Math.cos(a) * 0.72, 0, Math.sin(a) * 0.72); k.add(st, { type: 'settle', from: [Math.cos(a) * 1.5, 0.3, Math.sin(a) * 1.5] }); }
  }
  k.stagger(0.25, 1, 0.45);
  // lounge vignette for wide shots
  if (ev.lounge || ev.id === 'concert') {
    const key = ev.id === 'gala' ? 'chairTufted' : 'chair';
    for (const [x, z, r] of [[7.6, 5.4, -2.5], [8.6, 4.4, -1.4]]) { const ch = assets.clone(key, ev.id === 'gala' ? '#4C2030' : ev.id === 'concert' ? '#26232B' : '#C5C9CE'); if (!ch) continue; ch.position.set(x, 0, z); ch.rotation.y = r; k.add(ch, { type: 'settle', from: [3, 0.2, 0], t0: 0.5, t1: 1 }); }
    const ct = new THREE.Group(); const top = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.03, 48), mat.marbleTop()); top.position.y = 0.42; const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.18, 0.42, 24), mat.brushedGold()); leg.position.y = 0.21; ct.add(top, leg); enableShadows(ct); ct.position.set(7.9, 0, 4.3);
    k.add(ct, { type: 'pop', t0: 0.6, t1: 1 });
    const pl = assets.clone('plant'); if (pl) { pl.traverse(o => { if (/firefly/i.test(o.name)) o.visible = false; }); pl.scale.setScalar(1.6); pl.position.set(9.4, 0, 5.6); k.add(pl, { type: 'grow', t0: 0.6, t1: 1 }); }
  }
  // a chair on the open side of the frame first (mirrored for Arabic), then the others
  k.anchors = [...openSide(seats).map(p => new THREE.Vector3(p.x, 0.5, p.z + 0.3)), new THREE.Vector3(0.6, TABLE_H, 0), new THREE.Vector3(0, TABLE_H, 0)];
  k.anchor = k.anchors[0] || new THREE.Vector3(0.8, 0.5, 0.3); k.anchorMirror = true;
  return k;
}
function stool() {
  const g = new THREE.Group();
  const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.17, 0.06, 32), mat.leather('#26232B')); seat.position.y = 0.76; g.add(seat);
  const p = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.74, 12), mat.chrome()); p.position.y = 0.37; g.add(p);
  const b = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.02, 32), mat.chrome()); b.position.y = 0.01; g.add(b);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.008, 8, 32), mat.chrome()); ring.rotation.x = Math.PI / 2; ring.position.y = 0.28; g.add(ring);
  return enableShadows(g);
}

// ---------------------------------------------------------------- Decoration & Styling
export function decorationKit(ctx) {
  const { ev, assets } = ctx; const k = new Kit('decoration', 'decoration');
  const seats = seatsFor(ev); const long = ev.table.a > ev.table.b * 1.6;
  const top = TABLE_H + 0.003;
  // napkins (on the plate position, plates arrive later and slide beneath)
  // napkins sit to the left of the forks, folded, so they read clearly from above
  if (ev.napkin) seats.forEach((s, i) => {
    const n = O.napkin({ color: ev.napkin, kind: ev.id === 'gala' ? 'velvet' : 'linen', ring: ev.id === 'gala' || ev.id === 'graduation' ? mat.gold() : null, w: 0.1, l: 0.2 });
    place(n, s, -0.31, -0.23, top - 0.002, ev.id === 'outdoor' ? 0.12 : 0);
    k.add(n, { type: 'flip', arc: 0.25 });
  });
  // place cards / menus
  seats.forEach((s, i) => {
    if (['wedding', 'gala', 'graduation'].includes(ev.id)) {
      const names = ['Amal', 'Daniel', 'Noor', 'Sami', 'Leila', 'Omar', 'Hana', 'Karim', 'Rania', 'Yousef', 'Maya', 'Tariq'];
      const map = T.printed([[names[i % names.length], 0.13, { italic: true }]], { w: 512, h: 256, border: false, accent: BRAND.wine });
      const c = O.card({ w: 0.085, h: 0.042, map, tent: true }); place(c, s, 0, -0.43, top, Math.PI);
      k.add(c, { type: 'pop' });
    }
    if (ev.id === 'conference' || ev.id === 'exhibition') {
      const roles = ['Product', 'Design', 'Finance', 'Research', 'Operations', 'Strategy', 'People', 'Marketing', 'Legal', 'Sales'];
      const map = T.printed([[['Rami H.', 'Aya K.', 'Jonas P.', 'Lea M.', 'Karim S.', 'Mira D.', 'Sam R.', 'Nadia F.', 'Elias T.', 'Hind A.'][i % 10], 0.12, { sans: true, bold: true }], [roles[i % 10], 0.07, { sans: true }]], { w: 512, h: 256, border: false });
      const c = O.card({ w: 0.12, h: 0.05, map, tent: true }); place(c, s, 0.05, -0.43, top, Math.PI);
      k.add(c, { type: 'pop' });
    }
  });
  // centrepiece
  const ce = ev.centre;
  if (ce.type === 'roses') {
    const a = arrangement({ palette: ce.palette, hydColor: ce.hyd, roses: 16, hydrangea: 5, radius: 0.22, h: 0.16 }); a.position.set(0, top, 0);
    k.add(a, { type: 'grow', t0: 0.15, t1: 0.75 });
    const pt = O.petals(90, ce.palette[1], 0.55); pt.position.y = top; k.add(pt, { type: 'pop', t0: 0.5, t1: 0.9 });
  } else if (ce.type === 'candelabra') {
    const xs = [-1.2, 0, 1.2];
    xs.forEach((x, i) => { const a = arrangement({ palette: ce.palette, hydColor: ce.hyd, roses: 12, hydrangea: 3, radius: 0.2, h: 0.12, seed: i + 4 }); a.position.set(x, top, 0); a.scale.set(1.4, 1, 1); k.add(a, { type: 'grow' }); });
    [-0.6, 0.6, -1.75, 1.75].forEach(x => { const c = realCandelabra(assets) || O.candelabra({ arms: 3 }); c.position.set(x, top, 0); k.add(c, { type: 'rise', depth: 0.3, stretch: true }); });
  } else if (ce.type === 'plant') {
    for (const x of [-0.9, 0.9]) { const p = assets.clone('plant'); if (p) { p.traverse(o => { if (/firefly/i.test(o.name)) o.visible = false; }); p.scale.setScalar(0.42); p.position.set(x, top, 0); k.add(p, { type: 'grow' }); } }
  } else if (ce.type === 'garland') {
    const g = garland(ev.table.a * 2 - 0.4, 0.3, { flowers: ['#f2e6d8', '#ffffff', '#e8c9a8'] }); g.position.y = top; k.add(g, { type: 'scaleX', t0: 0.1, t1: 0.7 });
    // linen runner under the garland
    const run = new THREE.Mesh(new THREE.BoxGeometry(ev.table.a * 2 - 0.12, 0.004, 0.46), mat.linen('#e9e2d6')); run.position.set(0, TABLE_H + 0.002, 0); run.receiveShadow = true;
    k.add(run, { type: 'scaleX', t0: 0, t1: 0.4 });
  }
  // candles
  const cand = ev.candles;
  if (cand === 'votive') for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + 0.26; const v = O.votive({}); v.position.set(Math.cos(a) * 0.36, top, Math.sin(a) * 0.36); k.add(v, { type: 'drop', h: 0.25 }); }
  if (cand === 'pillar') for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2 + 0.5; const v = O.pillar({ h: 0.1 + i * 0.04 }); v.position.set(Math.cos(a) * 0.34, top, Math.sin(a) * 0.34); k.add(v, { type: 'rise', depth: 0.2, stretch: true }); }
  if (cand === 'lantern') for (const x of [-1.15, 0, 1.15]) { const l = O.lantern({}); l.position.set(x, top, 0.0); k.add(l, { type: 'drop', h: 0.4 }); }
  if (cand === 'taper') {/* in candelabras */ }
  // occasion props
  if (ev.confetti) { const c = O.confetti(320, ['#d9b77a', '#4C2030', '#C5C9CE', '#EEE7EC', '#ffffff'], 0.62); c.position.y = top + 0.001; k.add(c, { type: 'none', t0: 0.3, t1: 1 }); k.confetti = c; }
  if (ev.balloons) {
    [[-1.35, -0.9], [1.4, -0.75], [1.2, 1.1]].forEach(([x, z], j) => {
      for (let i = 0; i < 3; i++) { const b = O.balloon(ev.balloons[(i + j) % ev.balloons.length]); b.position.set(x + Math.cos(i * 2.1) * 0.16, 1.45 + i * 0.12 + j * 0.05, z + Math.sin(i * 2.1) * 0.16); k.add(b, { type: 'slide', from: [0, -1.2, 0], t0: 0.3 + i * 0.1, t1: 0.9 }); }
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.06, 20), mat.gold()); w.position.set(x, 0.03, z); w.castShadow = true; k.add(w, { type: 'pop', t0: 0.2, t1: 0.5 });
    });
    for (let i = 0; i < 4; i++) { const g = O.giftBox({ w: 0.12 + i * 0.03, h: 0.09 + i * 0.02, d: 0.12 + i * 0.02, paper: T.wrapPaper(['#EEE7EC', '#4C2030', '#f5f4f5', '#C5C9CE'][i], ['#4C2030', '#d9b77a', '#4C2030', '#ffffff'][i], ['dots', 'stripes', 'plain', 'dots'][i]), ribbon: ['#4C2030', '#d9b77a', '#4C2030', '#4C2030'][i] }); g.position.set(-1.55 + i * 0.22, 0, 1.05 + (i % 2) * 0.25); g.rotation.y = i * 0.5; enableShadows(g); k.add(g, { type: 'drop', h: 0.6 }); }
  }
  if (ev.id === 'graduation') for (let i = 0; i < 3; i++) { const c = O.gradCap(); const a = i * 2.1 + 1; c.position.set(Math.cos(a) * 0.45, top, Math.sin(a) * 0.45); c.rotation.y = a; c.rotation.z = 0.05; k.add(c, { type: 'flip', arc: 0.5 }); }
  if (ev.id === 'exhibition') {
    const p = assets.clone('plant'); if (p) { p.traverse(o => { if (/firefly/i.test(o.name)) o.visible = false; }); p.scale.setScalar(0.35); p.position.set(-0.95, top, 0); k.add(p, { type: 'grow' }); }
  }
  // standing décor for wide shots: flower towers flanking the stage
  if (['wedding', 'gala', 'graduation', 'birthday'].includes(ev.id)) {
    for (const x of [-3.5, 3.5]) {
      const ped = O.plinth(1.05); ped.position.set(x, 0, WORLD.stageZ + WORLD.stageD / 2 + 0.6); enableShadows(ped);
      const a = arrangement({ palette: ev.centre.palette || ['#f2dfe0', '#ffffff', '#cfa3ad'], hydColor: ev.centre.hyd || '#f5f4f5', roses: 18, hydrangea: 6, radius: 0.32, h: 0.3, seed: x > 0 ? 9 : 2 });
      a.position.y = 1.05; ped.add(a); k.add(ped, { type: 'rise', depth: 1.1, t0: 0.4, t1: 1 });
    }
  }
  k.anchor = new THREE.Vector3(0, TABLE_H + 0.2, 0);
  return k;
}

// ---------------------------------------------------------------- Food & Catering
export function cateringKit(ctx) {
  const { ev, assets } = ctx; const k = new Kit('catering', 'catering');
  const seats = seatsFor(ev); const top = TABLE_H + 0.003;
  const W = ev.ware;
  const metal = W === 'wedding' || W === 'gala' || W === 'birthday' ? mat.gold() : W === 'garden' ? mat.steel() : mat.silver();
  seats.forEach((s, i) => {
    const plateMove = { type: 'settle', from: [s.nx * 0.9, 0.3, s.nz * 0.9], spin: 2.2, tilt: 0.3 };
    if (['wedding', 'gala', 'graduation'].includes(W)) {
      const ch = O.plate({ d: 0.32, material: W === 'gala' ? mat.porcelain('#1c1a1e') : mat.porcelain(), rim: mat.gold() }); place(ch, s, 0, -0.22, top); k.add(ch, plateMove);
      const p = O.plate({ d: 0.26, rim: W === 'graduation' ? mat.gold() : null }); place(p, s, 0, -0.22, top + 0.022); k.add(p, { ...plateMove, spin: -1.6 });
      for (const [fn, lx] of [[O.fork, -0.19], [O.fork, -0.215], [O.knife, 0.19], [O.spoon, 0.22]]) { const c = fn(metal); place(c, s, lx, -0.22, top); k.add(c, { type: 'slide', from: [s.nx * 0.5, 0.12, s.nz * 0.5], arc: 0.05 }); }
      const wg = O.wineGlass({ liquid: W === 'graduation' ? null : mat.wine() }); place(wg, s, 0.17, -0.42, top); k.add(wg, { type: 'slide', from: [0, 0.35, 0] });
      const fl = W === 'wedding' || W === 'graduation' ? O.flute({}) : O.tumbler({}); place(fl, s, 0.27, -0.37, top); k.add(fl, { type: 'slide', from: [0, 0.35, 0] });
      if (W === 'gala') { const t = O.tumbler({}); place(t, s, 0.08, -0.45, top); k.add(t, { type: 'slide', from: [0, 0.35, 0] }); }
      if (W === 'gala' || W === 'wedding') {
        const menu = O.card({ w: 0.1, h: 0.17, map: T.printed([['Menu', 0.1, { italic: true, accent: true }], '—', ['Burrata, heirloom tomato', 0.05], ['Sea bass, saffron beurre blanc', 0.05], ['Rose & cardamom pavlova', 0.05]], { w: 400, h: 680 }) });
        place(menu, s, 0, -0.22, top + 0.05, Math.PI); menu.rotation.z = 0; k.add(menu, { type: 'flip' });
      }
      if (W === 'graduation') { const d = O.diploma(); place(d, s, 0, -0.22, top + 0.03, Math.PI / 2 + 0.2); k.add(d, { type: 'drop', h: 0.3 }); }
      const br = O.breadRoll(); place(br, s, -0.22, -0.4, top); k.add(br, { type: 'drop', h: 0.25 });
    } else if (W === 'birthday') {
      const p = O.plate({ d: 0.22, material: mat.stoneware(i % 2 ? '#EEE7EC' : '#d6d9de') }); place(p, s, 0, -0.22, top); k.add(p, plateMove);
      const f = O.fork(metal); place(f, s, -0.14, -0.22, top); k.add(f, { type: 'slide', from: [s.nx * 0.5, 0.1, s.nz * 0.5] });
      const cg = O.coupe({}); place(cg, s, 0.17, -0.38, top); k.add(cg, { type: 'slide', from: [0, 0.35, 0] });
      const m = O.macaron(['#EEE7EC', '#cfa3ad', '#d9b77a', '#C5C9CE'][i % 4]); place(m, s, 0.02, -0.22, top + 0.008); k.add(m, { type: 'drop', h: 0.3 });
    } else if (W === 'conference') {
      if (i % 3 === 1) { const l = O.laptop({ screenMap: ctx.screenTex }); place(l, s, 0, -0.24, top, 0); k.add(l, { type: 'slide', from: [s.nx * 0.6, 0.1, s.nz * 0.6] }); }
      else { const n = O.notebook({ cover: i % 2 ? '#26232B' : '#4C2030' }); place(n, s, -0.02, -0.22, top, 0.04); k.add(n, { type: 'flip', arc: 0.15 }); const p = O.pen(); place(p, s, 0.11, -0.22, top, 0.1); k.add(p, { type: 'slide', from: [s.nx * 0.4, 0.05, s.nz * 0.4] }); }
      const t = O.tumbler({}); place(t, s, 0.22, -0.4, top); k.add(t, { type: 'slide', from: [0, 0.35, 0] });
      const cup = assets.clone('teacup'); if (cup) { place(cup, s, -0.24, -0.38, top); k.add(cup, { type: 'settle', from: [0, 0.2, 0], spin: 1 }); }
      if (i % 2 === 0) { const mic = O.gooseneckMic(); place(mic, s, -0.2, -0.5, top, 0); k.add(mic, { type: 'rise', depth: 0.25 }); }
    } else if (W === 'garden') {
      const p = O.plate({ d: 0.27, material: mat.stoneware(i % 2 ? '#e8e2d4' : '#c9cdb8') }); place(p, s, 0, -0.22, top); k.add(p, plateMove);
      const sp = O.plate({ d: 0.2, material: mat.stoneware('#efeadf') }); place(sp, s, 0, -0.22, top + 0.02); k.add(sp, { ...plateMove, spin: -2 });
      for (const [fn, lx] of [[O.fork, -0.18], [O.knife, 0.18]]) { const c = fn(metal); place(c, s, lx, -0.22, top); k.add(c, { type: 'slide', from: [s.nx * 0.5, 0.1, s.nz * 0.5] }); }
      const t = O.tumbler({ h: 0.09, r: 0.04, liquid: i % 2 ? mat.wine() : mat.water() }); place(t, s, 0.2, -0.4, top); k.add(t, { type: 'slide', from: [0, 0.35, 0] });
    } else if (W === 'exhibition') {
      // nothing per seat: registration desk props below
    }
  });
  // shared table food
  if (W === 'birthday') { const c = O.cake({ tiers: 3, color: '#f6efe6', accent: BRAND.wine }); c.position.y = TABLE_H; enableShadows(c); k.add(c, { type: 'rise', depth: 0.45 }); const cs = O.birthdayCandles(7, 0.05, TABLE_H + c.userData.top); k.add(cs, { type: 'pop', t0: 0.6, t1: 0.9 }); }
  if (W === 'conference') { for (const x of [-1.4, 1.4]) { const c = O.carafe(); c.position.set(x, TABLE_H, 0); k.add(c, { type: 'slide', from: [0, 0.4, 0] }); } const b = O.canapeBoard({}); b.position.set(0, TABLE_H, 0.02); k.add(b, { type: 'slide', from: [2, 0.2, 0] }); for (let i = 0; i < 4; i++) { const cr = O.croissant(); cr.position.set(-0.6 + i * 0.13, TABLE_H + 0.004, 0.25 * (i % 2 ? 1 : -1)); cr.rotation.y = i; k.add(cr, { type: 'drop', h: 0.3 }); } }
  if (W === 'garden') { for (const x of [-0.6, 0.6]) { const s = O.saladBowl(); s.position.set(x, TABLE_H, 0.02); enableShadows(s); k.add(s, { type: 'drop', h: 0.4 }); } const f = O.fruitBowl(); f.position.set(-1.45, TABLE_H, 0.05); enableShadows(f); k.add(f, { type: 'drop', h: 0.4 }); const bd = O.canapeBoard({ n: 0 }); bd.position.set(1.45, TABLE_H, 0); k.add(bd, { type: 'slide', from: [1.5, 0.2, 0] }); for (let i = 0; i < 3; i++) { const r = O.breadRoll(); r.position.set(1.32 + i * 0.12, TABLE_H + 0.012, 0); k.add(r, { type: 'drop', h: 0.3 }); } const c = O.carafe(); c.position.set(-0.25, TABLE_H, 0.08); k.add(c, { type: 'slide', from: [0, 0.4, 0] }); }
  if (W === 'concert') {
    for (let i = 0; i < 3; i++) { const a = i * 2.1 + 0.4; const t = O.tumbler({ h: 0.11, r: 0.036, liquid: [mat.champagne(), mat.wine(), mat.water()][i] }); t.position.set(Math.cos(a) * 0.22, TABLE_H, Math.sin(a) * 0.22); k.add(t, { type: 'slide', from: [Math.cos(a) * 0.6, 0.3, Math.sin(a) * 0.6] }); }
    for (let i = 0; i < 2; i++) { const map = T.printed([['ALL ACCESS', 0.12, { sans: true, bold: true, accent: true }], '—', ['Main hall', 0.08, { sans: true }]], { w: 300, h: 420, bg: '#f5f4f5' }); const b = O.badge({ map }); b.position.set(-0.1 + i * 0.16, TABLE_H + 0.002, 0.08 - i * 0.12); b.rotation.y = 0.4 - i; k.add(b, { type: 'flip' }); }
    const m = O.handheldMic(); m.position.set(0.05, TABLE_H, -0.12); m.rotation.y = 0.6; k.add(m, { type: 'slide', from: [0.5, 0.2, 0] });
    // ice bucket with a bottle, and a printed set list
    const bucket = new THREE.Group(); const bk = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [0.09, 0], [0.11, 0.2], [0.105, 0.2], [0.085, 0.006], [0, 0.006]].map(p => new THREE.Vector2(...p)), 48), mat.chrome()); bucket.add(bk);
    const bottle = new THREE.Mesh(new THREE.LatheGeometry([[0, 0], [0.04, 0], [0.04, 0.2], [0.015, 0.27], [0.014, 0.32], [0, 0.32]].map(p => new THREE.Vector2(...p)), 32), new THREE.MeshPhysicalMaterial({ color: '#1c2a1e', roughness: 0.1, clearcoat: 1, transmission: 0.3, thickness: 0.02 })); bottle.position.set(0.01, 0.04, 0); bottle.rotation.z = 0.25; bucket.add(bottle);
    const foil = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.02, 0.06, 16), mat.gold()); foil.position.set(-0.064, 0.345, 0); foil.rotation.z = 0.25; bucket.add(foil);
    enableShadows(bucket); bucket.position.set(-0.17, TABLE_H, 0.12); k.add(bucket, { type: 'drop', h: 0.4 });
    const sl = O.card({ w: 0.15, h: 0.21, map: T.printed([['Set list', 0.1, { bold: true, accent: true }], '—', ['Opening', 0.06, { sans: true }], ['Midnight drive', 0.06, { sans: true }], ['Silver lining', 0.06, { sans: true }], ['Encore', 0.06, { sans: true }]], { w: 300, h: 420 }) }); sl.position.set(0.2, TABLE_H + 0.002, 0.1); sl.rotation.y = -0.5; k.add(sl, { type: 'flip' });
  }
  if (W === 'exhibition') {
    for (let i = 0; i < 9; i++) { const map = T.printed([[['Aya K.', 'Jonas P.', 'Lea M.', 'Karim S.', 'Mira D.', 'Sam R.', 'Nadia F.', 'Elias T.', 'Hind A.'][i], 0.12, { sans: true, bold: true }], ['Visitor', 0.07, { sans: true }]], { w: 300, h: 420, bg: '#ffffff' }); const b = O.badge({ map }); b.position.set(-0.35 + (i % 3) * 0.11, TABLE_H + 0.003, -0.15 + Math.floor(i / 3) * 0.13); b.rotation.y = (i % 2 - 0.5) * 0.2; k.add(b, { type: 'flip' }); }
    const tb = O.tablet({ screenMap: ctx.screenTex }); tb.position.set(0.55, TABLE_H, 0); tb.rotation.y = 0.2; k.add(tb, { type: 'slide', from: [0.8, 0.2, 0] });
    for (let s = 0; s < 3; s++) { const st = new THREE.Group(); for (let j = 0; j < 6; j++) { const c = O.card({ w: 0.15, h: 0.21, map: T.printed([['Design Week', 0.1, { bold: true }], '—', ['Hall B · Floor plan', 0.06, { sans: true }]], { w: 300, h: 420, bg: ['#4C2030', '#f5f4f5', '#C5C9CE'][s], ink: s ? '#26232B' : '#f5f4f5' }) }); c.position.y = j * 0.002; c.rotation.y = (Math.random() - 0.5) * 0.08; st.add(c); } st.position.set(0.95 + s * 0.0, TABLE_H, -0.2 + s * 0.2); st.rotation.y = 0.15 * s; k.add(st, { type: 'drop', h: 0.3 }); }
  }
  k.stagger(0, 1, 0.4);
  // buffet / dessert station for wide shots
  if (!['concert', 'exhibition'].includes(ev.id)) {
    const bx = -8.2, bz = 4.9; const bt = new THREE.Group(); bt.position.set(bx, 0, bz);
    const tableTop = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.04, 0.8), ev.id === 'outdoor' ? mat.wood('#8a6440') : mat.linen(ev.cloth.color || '#f5f4f5')); tableTop.position.y = 0.88;
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(2.62, 0.86, 0.82), ev.id === 'outdoor' ? mat.wood('#6b4a33') : mat.linen(ev.cloth.color || '#f5f4f5')); skirt.position.y = 0.43; bt.add(tableTop, skirt);
    for (let i = 0; i < 3; i++) { const ch = chafing(); ch.position.set(-0.85 + i * 0.85, 0.9, 0); bt.add(ch); }
    enableShadows(bt); k.add(bt, { type: 'slide', from: [-3, 0, 0], t0: 0.5, t1: 1 });
  }
  // a place setting on the open side, then the others, then the table centre
  k.anchors = [...openSide(seats).map(p => new THREE.Vector3(p.x * 0.75, TABLE_H + 0.05, p.z * 0.75)), new THREE.Vector3(0, TABLE_H + 0.05, 0)];
  k.anchor = k.anchors[0]; k.anchorMirror = true;
  return k;
}
function chafing() {
  const g = new THREE.Group(); const st = mat.steel();
  const pan = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.12, 0.38), st); pan.position.y = 0.16; g.add(pan);
  const lid = new THREE.Mesh(new THREE.SphereGeometry(0.3, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2), mat.chrome()); lid.scale.set(1, 0.32, 0.64); lid.position.y = 0.22; g.add(lid);
  const h = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.006, 8, 20, Math.PI), mat.chrome()); h.position.y = 0.32; g.add(h);
  for (const x of [-0.27, 0.27]) for (const z of [-0.16, 0.16]) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.12, 8), st); l.position.set(x, 0.06, z); g.add(l); }
  return enableShadows(g);
}

// ---------------------------------------------------------------- Stages & Exhibitions
export function stageKit(ctx) {
  const { ev, assets } = ctx; const k = new Kit('stage', 'stage');
  const { stageZ: Z, stageW: W, stageD: D, stageH: H } = WORLD;
  const cols = 3, rows = 3; const pw = W / cols, pd = D / rows;
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const d = O.stageDeck({ w: pw, d: pd, h: ev.stage === 'acoustic' ? 0.4 : H });
    if (ev.stage === 'acoustic') d.traverse(o => { if (o.isMesh && o.position.y > 0.3) o.material = mat.wood('#7a5638'); });
    d.position.set(-W / 2 + pw * (i + 0.5), 0, Z - D / 2 + pd * (j + 0.5)); k.add(d, { type: 'rise', depth: H + 0.05 });
  }
  // stairs
  const stairs = new THREE.Group(); for (let s = 0; s < 3; s++) { const st = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.2 * (s + 1), 0.3), mat.stageDeck()); st.position.set(0, 0.1 * (s + 1), -s * 0.3); stairs.add(st); } enableShadows(stairs);
  stairs.position.set(W / 2 - 0.9, 0, Z + D / 2 + 0.75); k.add(stairs, { type: 'rise', depth: 0.6 });
  k.stagger(0, 0.65, 0.4);
  const deckTop = ev.stage === 'acoustic' ? 0.4 : H;
  if (ev.stage === 'dance') {
    const n = 6, s = 0.6; const tile = new THREE.BoxGeometry(s - 0.004, 0.025, s - 0.004);
    const light = new THREE.MeshPhysicalMaterial({ color: '#f5f4f5', roughness: 0.12, clearcoat: 1 }), dark = new THREE.MeshPhysicalMaterial({ color: '#1b1a1e', roughness: 0.12, clearcoat: 1 });
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const t = new THREE.Mesh(tile, (i + j) % 2 ? dark : light); t.receiveShadow = true; t.position.set(-n * s / 2 + s * (i + 0.5), 0.0125, -2.35 - j * s + 0.3); const d = Math.hypot(i - n / 2, j); k.add(t, { type: 'flip', arc: 0.15, t0: 0.35 + d * 0.035, t1: 0.6 + d * 0.035 }); }
  }
  if (ev.stage === 'keynote') {
    const l = O.lectern(); l.position.set(-1.6, deckTop, Z + 0.4); l.rotation.y = 0.25; k.add(l, { type: 'drop', h: 1, t0: 0.6, t1: 1 });
    const mic = O.gooseneckMic(); mic.scale.setScalar(0.9); mic.position.set(-1.6, deckTop + 1.1, Z + 0.45); mic.rotation.y = 0.25; k.add(mic, { type: 'pop', t0: 0.7, t1: 1 });
    for (const x of [-2.9, 2.9]) { const p = assets.clone('plant'); if (p) { p.traverse(o => { if (/firefly/i.test(o.name)) o.visible = false; }); p.scale.setScalar(1.3); p.position.set(x, deckTop, Z - 0.6); k.add(p, { type: 'grow', t0: 0.65, t1: 1 }); } }
    for (const x of [0.6, 1.4]) { const c = assets.clone('chair', '#C5C9CE'); if (c) { c.position.set(x, deckTop, Z - 0.1); c.rotation.y = -0.3 + x * 0.1; k.add(c, { type: 'settle', from: [0, 0.6, 0], t0: 0.7, t1: 1 }); } }
  }
  if (ev.stage === 'band' || ev.stage === 'acoustic') {
    const riser = O.stageDeck({ w: 2, d: 1.5, h: 0.3 }); riser.position.set(0, deckTop, Z - 0.5); k.add(riser, { type: 'rise', depth: 0.35, t0: 0.5, t1: 0.8 });
    if (ev.stage === 'band') { const dk = drums(); dk.position.set(0, deckTop + 0.3, Z - 0.5); k.add(dk, { type: 'pop', t0: 0.65, t1: 1 }); }
    for (const x of [-1.9, 0, 1.9]) { const ms = micStand(); ms.position.set(x, deckTop, Z + 0.6); k.add(ms, { type: 'rise', depth: 1.6, t0: 0.6, t1: 0.95 }); const w = wedge(); w.position.set(x, deckTop, Z + 1.15); k.add(w, { type: 'slide', from: [0, 0, -1], t0: 0.7, t1: 1 }); }
    for (const x of [-2.6, 2.6]) { const a = amp(); a.position.set(x, deckTop, Z - 0.8); k.add(a, { type: 'drop', h: 0.8, t0: 0.6, t1: 1 }); }
  }
  // exhibition booths
  if (ev.booths) {
    const names = [['Atelier Nord', 'Furniture rental'], ['Lumen Audio', 'Sound & light hire'], ['Saffron Table', 'Catering studio'], ['Frame & Field', 'Photo & film'], ['Petal House', 'Floral design'], ['Stagecraft', 'Staging & sets']];
    const spots = ev.boothsMany ? [[-6.6, -2.6, Math.PI / 2], [-6.6, 0.6, Math.PI / 2], [6.6, -2.6, -Math.PI / 2], [6.6, 0.6, -Math.PI / 2], [-6.6, 3.8, Math.PI / 2], [6.6, 3.8, -Math.PI / 2]] : [[-6.6, -1.2, Math.PI / 2], [6.6, -1.2, -Math.PI / 2]];
    spots.forEach(([x, z, r], i) => {
      const [n, sub] = names[i % names.length];
      const gfx = T.printed([[n, 0.11, { bold: true, accent: false }], '—', [sub, 0.06, { sans: true }]], { w: 640, h: 400, bg: i % 2 ? '#f5f4f5' : '#4C2030', ink: i % 2 ? '#26232B' : '#f5f4f5', accent: i % 2 ? '#4C2030' : '#C5C9CE', border: false });
      const b = O.booth({ w: 3, d: 2.4, h: 2.5, accent: i % 2 ? '#4C2030' : '#C5C9CE', graphic: gfx }); b.position.set(x, 0, z); b.rotation.y = r;
      const prod = i % 3 === 0 ? assets.clone('chair', '#4C2030') : i % 3 === 1 ? assets.clone('vase') : assets.clone('teacup');
      if (prod) { const pl = O.plinth(0.9); pl.position.set(-0.8, 0, 0.3); prod.scale.setScalar(i % 3 === 0 ? 0.8 : 2.2); prod.position.y = 0.9; pl.add(prod); b.add(pl); }
      k.add(b, { type: 'rise', depth: 2.6, t0: 0.3 + i * 0.08, t1: 0.75 + i * 0.05 });
    });
  }
  k.anchor = new THREE.Vector3(0, H + 0.3, Z + 0.6); k.exitType = 'sink';
  return k;
}
function drums() {
  const g = new THREE.Group(); const shell = new THREE.MeshPhysicalMaterial({ color: '#4C2030', roughness: 0.2, clearcoat: 1, metalness: 0.3 }); const head = new THREE.MeshStandardMaterial({ color: '#f2efe8', roughness: 0.6 }); const ch = mat.chrome();
  const drum = (r, h, x, y, z, rx = 0) => { const d = new THREE.Group(); const s = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 32, 1, true), shell); d.add(s); const t = new THREE.Mesh(new THREE.CircleGeometry(r, 32), head); t.rotation.x = -Math.PI / 2; t.position.y = h / 2; d.add(t); for (const yy of [-h / 2, h / 2]) { const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.008, 8, 40), ch); ring.rotation.x = Math.PI / 2; ring.position.y = yy; d.add(ring); } d.position.set(x, y, z); d.rotation.x = rx; g.add(d); return d; };
  drum(0.28, 0.4, 0, 0.3, 0.1, Math.PI / 2); drum(0.18, 0.18, -0.42, 0.62, 0.25, -0.2); drum(0.2, 0.2, 0.36, 0.55, 0.05, -0.15); drum(0.12, 0.12, -0.15, 0.72, 0.12, -0.3);
  for (const [x, z, r] of [[-0.75, 0.2, 0.22], [0.75, 0.05, 0.25], [0.55, -0.35, 0.18]]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1.0, 8), ch); p.position.set(x, 0.5, z); g.add(p); const c = new THREE.Mesh(new THREE.CylinderGeometry(r, 0.01, 0.015, 40), mat.brushedGold()); c.position.set(x, 1.0, z); c.rotation.z = 0.1; g.add(c); }
  return enableShadows(g);
}
function micStand() { const g = new THREE.Group(); const b = mat.blackMetal(); const base = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.15, 0.02, 32), b); base.position.y = 0.01; const p = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 1.45, 10), b); p.position.y = 0.73; const m = O.handheldMic(); m.rotation.z = -0.4; m.position.set(0, 1.45, 0.02); m.rotation.y = Math.PI / 2; g.add(base, p, m); return enableShadows(g); }
function wedge() { const g = new THREE.Group(); const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(0.5, 0); s.lineTo(0.5, 0.12); s.lineTo(0, 0.32); s.lineTo(0, 0); const geo = new THREE.ExtrudeGeometry(s, { depth: 0.6, bevelEnabled: false }); geo.translate(-0.25, 0, -0.3); const m = new THREE.Mesh(geo, mat.matteBlack()); m.rotation.y = Math.PI / 2; g.add(m); return enableShadows(g); }
function amp() { const g = new THREE.Group(); const c = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.6, 0.32), mat.leather('#151417')); c.position.y = 0.3; const gr = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.42, 0.01), mat.fabric('#2c2a2e')); gr.position.set(0, 0.26, 0.161); const top = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.06, 0.02), mat.brushedGold()); top.position.set(0, 0.54, 0.161); g.add(c, gr, top); return enableShadows(g); }

// ---------------------------------------------------------------- Sound & Lighting
export function soundKit(ctx) {
  const { ev } = ctx; const k = new Kit('sound', 'sound');
  const Z = WORLD.stageZ; const deck = ev.stage === 'acoustic' ? 0.4 : WORLD.stageH;
  const beams = [], heads = [];
  if (ev.stringLights) {
    // festoon lights zig-zagging over the long table + two small speakers on poles
    const lines = [];
    for (let i = 0; i < 4; i++) { const z = -1.6 + i * 1.05; const pts = [new THREE.Vector3(-4.2, 3.1, z), new THREE.Vector3(0, 2.55, z + 0.1), new THREE.Vector3(4.2, 3.1, z)]; const s = O.stringLights(pts); lines.push(s); k.add(s, { type: 'scaleX', t0: i * 0.12, t1: 0.5 + i * 0.12 }); }
    for (const x of [-4.2, 4.2]) for (const z of [-1.6, 1.55]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 3.2, 12), mat.wood('#5a3d28')); p.position.set(x, 1.6, z); enableShadows(p); k.add(p, { type: 'rise', depth: 3.2, t0: 0, t1: 0.4 }); }
    for (const x of [-3.0, 3.0]) { const sp = O.lineArray(2); sp.scale.setScalar(0.7); sp.position.set(x, 2.0, Z + 1.2); sp.rotation.y = x < 0 ? 0.3 : -0.3; const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.9, 8), mat.blackMetal()); pole.position.y = -0.95 - 0.1; sp.add(pole); k.add(sp, { type: 'rise', depth: 2, t0: 0.4, t1: 0.85 }); }
    k.onUpdate = (r) => lines.forEach((l, i) => l.userData.bulb.emissiveIntensity = Math.max(0, Math.min(1, (r - 0.5 - i * 0.08) / 0.2)) * 6);
    k.anchor = new THREE.Vector3(0, 2.6, 0); return k;
  }
  // truss: two towers + a front span
  const span = 8.4, ty = 5.0, tz = Z + 0.9;
  const front = O.trussSegment(span); front.position.set(0, ty, tz); enableShadows(front); k.add(front, { type: 'slide', from: [0, 4, 0], t0: 0.1, t1: 0.5 });
  for (const x of [-span / 2, span / 2]) { const tw = O.trussSegment(ty); tw.rotation.z = Math.PI / 2; tw.position.set(x, ty / 2, tz); enableShadows(tw); k.add(tw, { type: 'rise', depth: ty, t0: 0, t1: 0.4 }); }
  const rear = O.trussSegment(span); rear.position.set(0, ty + 0.2, Z - 1.1); enableShadows(rear); k.add(rear, { type: 'slide', from: [0, 4, 0], t0: 0.15, t1: 0.55 });
  const colors = ev.light;
  for (let i = 0; i < 6; i++) {
    const x = -span / 2 + 0.9 + i * (span - 1.8) / 5;
    const mh = O.movingHead(); mh.position.set(x, ty - 0.22, tz); mh.userData.noAO = false;
    const beam = O.beamCone(colors[i % 2], 7.5, 0.75); beam.userData.noAO = true; mh.userData.headG.add(beam);
    beams.push(beam); heads.push(mh); enableShadows(mh); mh.traverse(o => { if (o === beam) o.castShadow = false; });
    beam.castShadow = false; beam.receiveShadow = false;
    k.add(mh, { type: 'slide', from: [0, 3.5, 0], t0: 0.3 + i * 0.03, t1: 0.65 + i * 0.03 });
  }
  // line arrays + subs
  for (const x of [-span / 2 - 0.65, span / 2 + 0.65]) { const la = O.lineArray(6); la.position.set(x, ty - 0.35, tz - 0.2); la.rotation.y = x < 0 ? 0.25 : -0.25; k.add(la, { type: 'slide', from: [0, 3.5, 0], t0: 0.4, t1: 0.8 }); }
  for (const x of [-2.9, 2.9]) { const s = O.subwoofer(); s.position.set(x, 0, Z + WORLD.stageD / 2 + 0.55); k.add(s, { type: 'slide', from: [0, 0, 2.5], t0: 0.5, t1: 0.85 }); }
  // follow spot / uplight colour wash on the stage
  const spots = [];
  if (ev.id !== 'outdoor') for (let i = 0; i < 2; i++) { const s = new THREE.SpotLight(colors[i], 0, 18, 0.5, 0.7, 1.4); s.position.set(i ? 3 : -3, ty - 0.3, tz); s.target.position.set(i ? 1 : -1, deck, Z); k.group.add(s, s.target); spots.push(s); }
  k.onUpdate = (r, x, t) => {
    const on = Math.max(0, Math.min(1, (r - 0.7) / 0.3)) * (1 - x);
    heads.forEach((h, i) => {
      const ph = t * 0.55 + i * 0.9;
      h.userData.yoke.rotation.y = Math.sin(ph) * 0.6; h.userData.headG.rotation.x = Math.sin(ph * 0.7 + i) * 0.45 + 0.2;
      h.userData.lensM.emissiveIntensity = on * 6; h.userData.lensM.emissive.set(colors[i % 2]);
      beams[i].userData.beam.uniforms.uI.value = on * (ctx.beamI ?? 1) * 0.55;
    });
    spots.forEach(s => s.intensity = on * 90);
  };
  // point at a moving head's lens, not the truss leg
  // point at a moving head's lens, not the truss leg (first one that's in clear view wins)
  const lens = i => new THREE.Vector3(-span / 2 + 0.9 + i * (span - 1.8) / 5, ty - 0.5, tz + 0.1);
  const beamAt = i => new THREE.Vector3(-span / 2 + 0.9 + i * (span - 1.8) / 5, ty - 1.6, tz + 0.15);
  k.anchors = [lens(2), lens(3), lens(4), lens(1), beamAt(2), beamAt(3), beamAt(4), new THREE.Vector3(span / 2 + 0.65, ty - 1.4, tz - 0.2)]; k.anchor = k.anchors[0]; k.anchorMirror = true; k.exitType = 'lift';
  return k;
}

// ---------------------------------------------------------------- Screens & Displays
export function screensKit(ctx) {
  const { ev } = ctx; const k = new Kit('screens', 'screens');
  const tex = ctx.screenTex; const cols = 12, rows = 6; const { ledW: W, ledH: H, ledZ: Z } = WORLD; const deck = ev.stage === 'acoustic' ? 0.4 : WORLD.stageH;
  const y0 = deck + 0.35;
  const tw = W / cols, th = H / rows; const m = mat.screen(tex, 1.6);
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const g = new THREE.Group();
    const geo = new THREE.PlaneGeometry(tw - 0.006, th - 0.006); const uv = geo.attributes.uv;
    for (let q = 0; q < uv.count; q++) uv.setXY(q, (i + uv.getX(q)) / cols, (j + uv.getY(q)) / rows);
    const face = new THREE.Mesh(geo, m); face.position.z = 0.001; g.add(face);
    const back = new THREE.Mesh(new THREE.BoxGeometry(tw, th, 0.07), mat.matteBlack()); back.position.z = -0.036; g.add(back); back.castShadow = true;
    g.position.set(-W / 2 + tw * (i + 0.5), y0 + th * (j + 0.5), Z);
    const d = Math.hypot(i - cols / 2, j - rows / 2);
    k.add(g, { type: 'flip', arc: 0.0, t0: d * 0.045, t1: 0.35 + d * 0.045 });
  }
  // support frame
  const fr = new THREE.Mesh(new THREE.BoxGeometry(W + 0.2, 0.12, 0.25), mat.blackMetal()); fr.position.set(0, y0 - 0.06, Z - 0.05); k.add(fr, { type: 'scaleX', t0: 0, t1: 0.3 });
  // side portrait screens on totems
  if (ev.id !== 'outdoor') for (const x of [-5.0, 5.0]) {
    const g = new THREE.Group(); const sc = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.95), m); sc.position.set(0, 1.45, 0.031); const body = new THREE.Mesh(new THREE.BoxGeometry(1.2, 2.1, 0.06), mat.blackMetal()); body.position.y = 1.45; const ft = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.04, 0.5), mat.blackMetal()); ft.position.y = 0.02; const pole = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.4, 0.06), mat.blackMetal()); pole.position.y = 0.22; g.add(sc, body, ft, pole); enableShadows(g); sc.castShadow = false;
    g.position.set(x, 0, WORLD.stageZ + 1.9); g.rotation.y = x < 0 ? 0.45 : -0.45; k.add(g, { type: 'rise', depth: 2.6, t0: 0.5, t1: 1 });
  }
  if (ev.stage === 'keynote') { const cm = new THREE.Group(); const s = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.4), m); s.position.set(0, 0.25, 0.02); s.rotation.x = -0.6; const b = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.45, 0.05), mat.blackMetal()); b.position.set(0, 0.24, 0); b.rotation.x = -0.6; cm.add(b, s); cm.position.set(-0.6, deck, WORLD.stageZ + 1.1); k.add(cm, { type: 'rise', depth: 0.5, t0: 0.6, t1: 1 }); }
  // the LED wall itself, just off centre
  k.anchors = [new THREE.Vector3(W * 0.2, y0 + H * 0.6, Z + 0.1), new THREE.Vector3(0, y0 + H * 0.5, Z + 0.1), new THREE.Vector3(W * 0.38, y0 + H * 0.4, Z + 0.1)];
  k.anchor = k.anchors[0]; k.anchorMirror = true; k.exitType = 'sink';
  return k;
}

// ---------------------------------------------------------------- Photography & Media
export function photoKit(ctx) {
  const k = new Kit('photo', 'photo');
  const cam = O.tripodCamera(); cam.position.set(2.35, 0, 2.55); cam.lookAt(0, 0, 0); cam.userData.cam.lookAt(0, 0.9, 0);
  cam.userData.cam.rotation.set(-0.42, 0, 0); k.add(cam, { type: 'slide', from: [2.5, 0, 2.5], spin: 0.6, t0: 0, t1: 0.6 });
  const sb = O.softbox(); sb.position.set(-2.2, 0, 2.75); sb.lookAt(0, 0, 0); sb.userData.box.rotation.x = 0.35; k.add(sb, { type: 'rise', depth: 2, t0: 0.15, t1: 0.65 });
  const vid = O.tripodCamera(); vid.position.set(-3.6, 0, -2.2); vid.lookAt(0, 0, WORLD.stageZ); vid.userData.cam.scale.set(1.3, 1.3, 1.8); vid.userData.cam.rotation.x = -0.05; k.add(vid, { type: 'slide', from: [-2.5, 0, 0], t0: 0.25, t1: 0.8 });
  // photo booth backdrop
  const bd = new THREE.Group(); const frame = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.3, 0.05), new THREE.MeshPhysicalMaterial({ map: T.printed([['Rattiva', 0.1, { italic: true, accent: true }], '—', ['Say cheese', 0.06, { sans: true }]], { w: 640, h: 620, bg: '#EEE7EC' }), roughness: 0.7 })); frame.position.y = 1.15; bd.add(frame); enableShadows(bd);
  bd.position.set(5.6, 0, -3.2); bd.rotation.y = -0.9; k.add(bd, { type: 'rise', depth: 2.4, t0: 0.4, t1: 0.9 });
  k.cams = [cam, vid]; k.softbox = sb;
  k.onUpdate = (r, x) => { sb.userData.diff.emissiveIntensity = Math.max(0, (r - 0.6) / 0.4) * 2.5 * (1 - x); };
  k.anchors = [new THREE.Vector3(2.35, 1.7, 2.55), new THREE.Vector3(2.35, 1.0, 2.55), new THREE.Vector3(5.6, 1.4, -3.2)];
  k.anchor = k.anchors[0]; k.exitType = 'shrink';
  return k;
}

// ---------------------------------------------------------------- Venues & Spaces
export function venueKit(ctx) {
  const { ev, assets } = ctx; const k = new Kit('venue', 'venue');
  const B = WORLD.roomBack, L = WORLD.roomL, R = WORLD.roomR, Fz = WORLD.roomFront, Hh = 6.2;
  if (ev.walls) {
    const wm = new THREE.MeshPhysicalMaterial({ color: ev.walls, roughness: 0.85, sheen: 0.2 });
    const trim = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(ev.walls).offsetHSL(0, 0, 0.04), roughness: 0.6 });
    const back = new THREE.Mesh(new THREE.BoxGeometry(R - L, Hh, 0.3), wm); back.position.set(0, Hh / 2, B - 0.15);
    k.add(back, { type: 'rise', depth: Hh, t0: 0, t1: 0.5 });
    // left wall with tall windows (the key light enters here)
    const segs = 5, segL = (Fz - B) / segs;
    for (let i = 0; i < segs; i++) {
      const z0 = B + i * segL; const g = new THREE.Group();
      const pier = new THREE.Mesh(new THREE.BoxGeometry(0.4, Hh, 1.1), wm); pier.position.set(0, Hh / 2, 0.55); g.add(pier);
      const sill = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.6, segL - 1.1), wm); sill.position.set(0, 0.3, 1.1 + (segL - 1.1) / 2); g.add(sill);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.1, segL - 1.1), wm); head.position.set(0, Hh - 0.55, 1.1 + (segL - 1.1) / 2); g.add(head);
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(segL - 1.1, Hh - 1.7), new THREE.MeshStandardMaterial({ color: '#000', emissive: '#fff6ea', emissiveIntensity: 0.6 })); glass.rotation.y = Math.PI / 2; glass.position.set(-0.15, 0.6 + (Hh - 1.7) / 2, 1.1 + (segL - 1.1) / 2); g.add(glass);
      for (let m = 1; m < 3; m++) { const mull = new THREE.Mesh(new THREE.BoxGeometry(0.06, Hh - 1.7, 0.05), trim); mull.position.set(-0.1, 0.6 + (Hh - 1.7) / 2, 1.1 + m * (segL - 1.1) / 3); g.add(mull); }
      const tr = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, segL - 1.1), trim); tr.position.set(-0.1, 0.6 + (Hh - 1.7) * 0.62, 1.1 + (segL - 1.1) / 2); g.add(tr);
      enableShadows(g); glass.castShadow = false;
      g.position.set(L, 0, z0); k.add(g, { type: 'rise', depth: Hh, t0: 0.05 + i * 0.05, t1: 0.5 + i * 0.05 });
    }
    // right wall with pilasters
    const rw = new THREE.Mesh(new THREE.BoxGeometry(0.3, Hh, Fz - B), wm); rw.position.set(R + 0.15, Hh / 2, (B + Fz) / 2); k.add(rw, { type: 'rise', depth: Hh, t0: 0.1, t1: 0.6 });
    for (let i = 0; i < 5; i++) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.35, Hh, 0.5), trim); p.position.set(R - 0.1, Hh / 2, B + 1.5 + i * (Fz - B - 3) / 4); enableShadows(p); k.add(p, { type: 'rise', depth: Hh, t0: 0.15 + i * 0.04, t1: 0.6 }); }
    // crown moulding + skirting
    for (const [x, z, w, d] of [[0, B + 0.05, R - L, 0.2], [R - 0.05, (B + Fz) / 2, 0.2, Fz - B]]) { const c = new THREE.Mesh(new THREE.BoxGeometry(w, 0.25, d), trim); c.position.set(x, Hh - 0.12, z); k.add(c, { type: 'rise', depth: Hh, t0: 0.3, t1: 0.7 }); }
  } else {
    // garden: lamp posts + potted trees around the lawn
    for (const [x, z] of [[-6, -4], [6, -4], [-6, 3.5], [6, 3.5]]) { const l = assets.clone('lantern'); if (l) { l.scale.setScalar(0.12); l.position.set(x, 0, z); l.rotation.y = x < 0 ? 0 : Math.PI; k.add(l, { type: 'rise', depth: 3.5 }); } }
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; const p = assets.clone('plant'); if (p) { p.traverse(o => { if (/firefly/i.test(o.name)) o.visible = false; }); p.scale.setScalar(2.2 + (i % 3) * 0.4); p.position.set(Math.cos(a) * 9, 0, Math.sin(a) * 6.5 - 0.5); k.add(p, { type: 'grow' }); } }
  }
  k.layout = buildLayout(ctx, ctx.guests || 120);
  k.add(k.layout.group, { type: 'none', t0: 0.3, t1: 1 });
  const lay = k.layout;
  k.onUpdate = (r) => lay.update(Math.max(0, Math.min(1, (r - 0.3) / 0.7)));
  // the far wall of the room (or a garden lamp) on the open side of the frame, never behind the copy
  // the room itself: back wall, side wall or the floor it frames (or the garden lamps), whichever is in clear view
  k.anchors = ev.walls
    ? [new THREE.Vector3(3.2, 3.2, B + 0.2), new THREE.Vector3(1.5, 0.4, 1.5), new THREE.Vector3(3.5, 0.4, 4.5), new THREE.Vector3(-2.5, 3.6, B + 0.2), new THREE.Vector3(R - 0.3, 3.4, (B + Fz) / 2), new THREE.Vector3(-1, 0.4, 5.5)]
    : [new THREE.Vector3(-6, 1.6, -4), new THREE.Vector3(6, 1.6, -4), new THREE.Vector3(1.5, 0.3, 1.5), new THREE.Vector3(6, 1.4, 3.5), new THREE.Vector3(-1, 0.3, 5.5)];
  k.anchor = k.anchors[0]; k.anchorMirror = true; k.exitType = 'sink';
  return k;
}

// Satellite tables, laid out for the occasion and guest count (used by the planner).
export function buildLayout(ctx, guests) {
  const { ev, assets } = ctx; const group = new THREE.Group();
  const per = ev.perTable || 8; const n = Math.max(0, Math.min(26, Math.ceil(guests / Math.max(1, per)) - (ev.seats ? 1 : 0)));
  const spots = [];
  const ok = (x, z, r) => Math.hypot(x, z) > 2.2 + r && z > WORLD.stageZ + WORLD.stageD / 2 + 0.9 + (ev.stage === 'dance' ? 2.6 : 0) && !(x < -6.4 && z > 3.4 && !['concert', 'exhibition'].includes(ev.id)) && !(x > 6.2 && z > 3.4 && (ev.lounge || ev.id === 'concert')) && Math.abs(x) < (ev.booths ? 5.0 : 9.6) && z < 7.2;
  const lay = ev.layout;
  if (lay === 'rounds' || lay === 'cocktail') {
    const sp = lay === 'cocktail' ? 2.0 : 3.1;
    for (let gx = -4; gx <= 4; gx++) for (let gz = -3; gz <= 3; gz++) { const x = gx * sp + (gz % 2 ? sp / 2 : 0), z = gz * sp * 0.88; if (ok(x, z, 0.9)) spots.push({ x, z, r: 0 }); }
  } else {
    const len = lay === 'classroom' ? 3.8 : lay === 'booths' ? 0 : 4.4; const dz = lay === 'classroom' ? 1.9 : 2.3;
    if (lay === 'booths') { for (let gx = -1; gx <= 1; gx++) for (let gz = 0; gz <= 2; gz++) { const x = gx * 3.4, z = 2.6 + gz * 2.6 - 4; if (ok(x, z, 1.5)) spots.push({ x, z, r: 0 }); } }
    else for (let gz = -3; gz <= 4; gz++) for (const x of (lay === 'classroom' ? [-6.8, -2.4, 2.4, 6.8] : [-7.0, -2.5, 2.5, 7.0])) { const z = gz * dz; if (ok(x, z, 1.6) && ok(x - len / 2, z, 0.4) && ok(x + len / 2, z, 0.4)) spots.push({ x, z, r: 0 }); }
  }
  spots.sort((a, b) => Math.hypot(a.x, a.z * 1.2) - Math.hypot(b.x, b.z * 1.2));
  const chosen = spots.slice(0, n);
  // build one prototype, instance it
  const proto = new THREE.Group(); const long = ['classroom', 'banquet', 'family'].includes(lay);
  const tw = lay === 'classroom' ? 1.8 : 2.1, td = lay === 'classroom' ? 0.6 : 0.62;
  if (lay === 'rounds') {
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.93, 0.93, 0.02, 64), mat.linen(ev.cloth.color)); top.position.y = TABLE_H + 0.01;
    const sk = new THREE.Mesh(new THREE.CylinderGeometry(0.94, 0.97, TABLE_H, 64, 1, true), mat.linen(ev.cloth.color)); sk.position.y = TABLE_H / 2; proto.add(top, sk);
    perimeterPoints({ a: 0.95, b: 0.95, n: 2 }, per).forEach(s => { const c = chairFor(ev, assets); if (c) { c.position.set(s.x + s.nx * 0.3, 0, s.z + s.nz * 0.3); c.rotation.y = s.angle + Math.PI; proto.add(c); } const p = O.plate({ d: 0.3, rim: mat.gold() }); place(p, s, 0, -0.22, TABLE_H + 0.02); proto.add(p); });
  } else if (lay === 'cocktail') {
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.03, 48), mat.velvet('#1d1a20')); top.position.y = 1.1; const sk = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.3, 1.08, 48, 1, true), mat.velvet('#1d1a20')); sk.position.y = 0.55; proto.add(top, sk);
  } else if (long) {
    const cloth = ev.cloth.kind === 'none' ? mat.wood(ev.tableWood || '#8a6440') : ev.cloth.kind === 'velvet' ? mat.velvet(ev.cloth.color) : ev.cloth.kind === 'felt' ? mat.felt(ev.cloth.color) : mat.linen(ev.cloth.color);
    const top = new THREE.Mesh(new THREE.BoxGeometry(tw * 2, 0.03, td * 2), cloth); top.position.y = TABLE_H; proto.add(top);
    if (ev.cloth.kind !== 'none') { const sk = new THREE.Mesh(new THREE.BoxGeometry(tw * 2 + 0.02, TABLE_H - 0.02, td * 2 + 0.02), cloth); sk.position.y = (TABLE_H - 0.02) / 2; proto.add(sk); }
    else for (const x of [-1, 1]) for (const z of [-1, 1]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.07, TABLE_H, 0.07), mat.wood('#5a3d28')); l.position.set(x * (tw * 2 - 0.2) / 2, TABLE_H / 2, z * (td * 2 - 0.2) / 2); proto.add(l); }
    const seatsN = lay === 'classroom' ? 4 : per;
    const pts = lay === 'classroom' ? [-1.2, -0.4, 0.4, 1.2].map(x => ({ x, z: td, nx: 0, nz: 1, angle: 0 })) : perimeterPoints({ a: tw, b: td, n: 9 }, seatsN, { sidesOnly: true });
    pts.forEach(s => { const c = chairFor(ev, assets); if (c) { c.position.set(s.x + s.nx * 0.32, 0, s.z + s.nz * 0.32); c.rotation.y = s.angle + Math.PI; proto.add(c); } if (lay !== 'classroom') { const p = O.plate({ d: 0.28, material: ev.id === 'gala' ? mat.porcelain('#1c1a1e') : mat.porcelain(), rim: mat.gold() }); place(p, s, 0, -0.22, TABLE_H + 0.016); proto.add(p); } else { const n = O.notebook({}); place(n, s, 0, -0.25, TABLE_H + 0.016); proto.add(n); } });
    if (lay === 'classroom') proto.rotation.y = 0; // facing the stage (+z seats look to -z)
  } else if (lay === 'booths') {
    const b = O.booth({ w: 2.6, d: 2.2, h: 2.4, accent: '#4C2030', graphic: T.printed([['Exhibitor', 0.1, { bold: true }], '—', ['Hall B', 0.06, { sans: true }]], { w: 512, h: 320, bg: '#f5f4f5', border: false }) }); proto.add(b);
  }
  const inst = instancer(proto, Math.max(1, chosen.length));
  group.add(inst.group);
  // centrepieces (cloned, cheap: shared instanced geometry)
  const centres = [];
  if (lay === 'rounds' && ev.centre.type === 'roses') { const a = arrangement({ palette: ev.centre.palette, hydColor: ev.centre.hyd, roses: 9, hydrangea: 3, radius: 0.18, h: 0.12, eucalyptus: 8, leaves: 14 }); chosen.forEach(s => { const c = a.clone(); c.position.set(s.x, TABLE_H + 0.02, s.z); group.add(c); centres.push(c); }); }
  if (lay === 'rounds' && ev.centre.type === 'cake') chosen.forEach((s, i) => { const b = O.balloon(ev.balloons[i % ev.balloons.length]); b.position.set(s.x, 1.6, s.z); b.scale.setScalar(0.8); group.add(b); centres.push(b); });
  if (lay === 'banquet') { const cand = realCandelabra(assets) || O.candelabra({ arms: 3 }); chosen.forEach(s => { const c = cand.clone(); c.position.set(s.x, TABLE_H, s.z); group.add(c); centres.push(c); }); }
  if (lay === 'family') { const g = garland(3.6, 0.28, { density: 0.6 }); chosen.forEach(s => { const c = g.clone(); c.position.set(s.x, TABLE_H, s.z); group.add(c); centres.push(c); }); }
  const d = new THREE.Object3D();
  const update = (p) => {
    chosen.forEach((s, i) => {
      const t0 = i / Math.max(1, chosen.length) * 0.6; const e = Math.max(0, Math.min(1, (p - t0) / 0.4)); const ee = 1 - Math.pow(1 - e, 3);
      const fromAng = Math.atan2(s.z, s.x) + (1 - ee) * 0.9; const R = Math.hypot(s.x, s.z) * (1 + (1 - ee) * 0.8);
      d.position.set(Math.cos(fromAng) * R, (1 - ee) * 0.6, Math.sin(fromAng) * R); d.rotation.set(0, s.r + (1 - ee) * 1.5, 0); d.scale.setScalar(e > 0 ? Math.max(0.0001, ee) : 0.0001); d.updateMatrix();
      inst.set(i, d.matrix);
      if (centres[i]) { centres[i].position.set(d.position.x, centres[i].position.y, d.position.z); centres[i].visible = e > 0.85; }
    });
    inst.setCount(chosen.length); inst.commit();
  };
  update(0);
  return { group, update, count: chosen.length, seats: chosen.length * per + (ev.seats || 0), spots: chosen, dispose: () => inst.dispose() };
}

// ---------------------------------------------------------------- Event Planning
export function planningKit(ctx) {
  const { ev } = ctx; const k = new Kit('planning', 'planning');
  const pts = []; const push = (a, b) => pts.push(a.x, 0.012, a.z, b.x, 0.012, b.z);
  const rect = (cx, cz, w, d) => { const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => ({ x: cx + x * w / 2, z: cz + z * d / 2 })); for (let i = 0; i < 4; i++) push(c[i], c[(i + 1) % 4]); };
  const circle = (cx, cz, r, seg = 48) => { for (let i = 0; i < seg; i++) { const a = i / seg * Math.PI * 2, b = (i + 1) / seg * Math.PI * 2; push({ x: cx + Math.cos(a) * r, z: cz + Math.sin(a) * r }, { x: cx + Math.cos(b) * r, z: cz + Math.sin(b) * r }); } };
  // hero table outline (as built)
  const sh = ev.table; const N = 96; for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2, b = (i + 1) / N * Math.PI * 2; const ra = superR2(a, sh) + 0.4, rb = superR2(b, sh) + 0.4; push({ x: Math.cos(a) * ra, z: Math.sin(a) * ra }, { x: Math.cos(b) * rb, z: Math.sin(b) * rb }); }
  rect(0, WORLD.stageZ, WORLD.stageW, WORLD.stageD); rect(0, WORLD.ledZ, WORLD.ledW, 0.2);
  if (ev.stage === 'dance') rect(0, -2.35 - 1.5 + 0.3 + 0.3, 3.6, 3.6);
  if (!['concert', 'exhibition'].includes(ev.id)) rect(-8.2, 4.9, 2.6, 0.8);
  if (ev.booths) (ev.boothsMany ? [[-6.6, -2.6], [-6.6, 0.6], [6.6, -2.6], [6.6, 0.6], [-6.6, 3.8], [6.6, 3.8]] : [[-6.6, -1.2], [6.6, -1.2]]).forEach(([x, z]) => rect(x, z, 2.4, 3));
  const lay = ctx.layoutRef; if (lay) lay.spots.forEach(s => { if (ev.layout === 'rounds') circle(s.x, s.z, 1.35, 40); else if (ev.layout === 'cocktail') circle(s.x, s.z, 0.6, 24); else if (ev.layout === 'booths') rect(s.x, s.z, 2.6, 2.2); else rect(s.x, s.z, (ev.layout === 'classroom' ? 3.6 : 4.2), 2.0); });
  // dimension line along the front + flow arrows
  push({ x: WORLD.roomL + 0.5, z: WORLD.roomFront - 0.6 }, { x: WORLD.roomR - 0.5, z: WORLD.roomFront - 0.6 });
  for (const x of [WORLD.roomL + 0.5, WORLD.roomR - 0.5]) push({ x, z: WORLD.roomFront - 0.85 }, { x, z: WORLD.roomFront - 0.35 });
  for (let i = 0; i < 6; i++) { const z = 6.5 - i * 1.6; push({ x: 3.2, z }, { x: 3.2, z: z - 1 }); push({ x: 3.2, z: z - 1 }, { x: 3.0, z: z - 0.8 }); push({ x: 3.2, z: z - 1 }, { x: 3.4, z: z - 0.8 }); }
  // segments become flat ink ribbons (GL lines are 1px everywhere), drawn progressively
  const tri = []; const Wd = 0.045;
  for (let i = 0; i < pts.length; i += 6) {
    const ax = pts[i], az = pts[i + 2], bx = pts[i + 3], bz = pts[i + 5]; const dx = bx - ax, dz = bz - az; const l = Math.hypot(dx, dz) || 1; const nx = -dz / l * Wd / 2, nz = dx / l * Wd / 2; const y = 0.014;
    tri.push(ax + nx, y, az + nz, bx + nx, y, bz + nz, bx - nx, y, bz - nz, ax + nx, y, az + nz, bx - nx, y, bz - nz, ax - nx, y, az - nz);
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(tri, 3));
  const lm = new THREE.MeshBasicMaterial({ color: '#f5f4f5', transparent: true, opacity: 0.92, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const lines = new THREE.Mesh(geo, lm); lines.renderOrder = 5; lines.userData.noAO = true;
  k.group.add(lines);
  const wash = new THREE.Mesh(new THREE.PlaneGeometry(40, 34), new THREE.MeshBasicMaterial({ color: '#4C2030', transparent: true, opacity: 0, depthWrite: false })); wash.rotation.x = -Math.PI / 2; wash.position.set(0, 3.2, -1); wash.userData.noAO = true; wash.renderOrder = 4; k.group.add(wash);
  lines.position.y = 3.2;
  // faint metric grid
  const grid = new THREE.GridHelper(24, 24, '#C5C9CE', '#C5C9CE'); grid.material.transparent = true; grid.material.opacity = 0; grid.material.depthWrite = false; grid.position.set(0, 3.21, -0.4); grid.userData.noAO = true; k.group.add(grid);
  const total = pts.length / 6;
  k.onUpdate = (r) => { const e = Math.max(0, Math.min(1, r)); geo.setDrawRange(0, Math.floor(total * e) * 6); lines.visible = e > 0.001; grid.material.opacity = 0.25 * e; grid.visible = e > 0.001; wash.material.opacity = 0.55 * e; wash.visible = e > 0.001; };
  k.anchor = new THREE.Vector3(0, 0.1, 6.4); k.items = [];
  return k;
}
function superR2(t, { a, b, n }) { const c = Math.abs(Math.cos(t)) / a, s = Math.abs(Math.sin(t)) / b; return Math.pow(Math.pow(c, n) + Math.pow(s, n), -1 / n); }

export const BUILDERS = { delivery: deliveryKit, furniture: furnitureKit, decoration: decorationKit, catering: cateringKit, stage: stageKit, sound: soundKit, screens: screensKit, photo: photoKit, venue: venueKit, planning: planningKit };
