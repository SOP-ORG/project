// @ts-nocheck
/* eslint-disable */
// Procedural florals. Each rose is ~30 cupped petals laid on a golden-angle spiral,
// tighter and more upright towards the bud; hydrangea heads are clusters of four-petal
// florets; eucalyptus is round silver-green leaves on arcing stems. Everything is
// instanced so a full centrepiece costs a handful of draw calls.
import * as THREE from 'three';

const petalGeo = (() => {
  // a cupped petal: sphere slice, flattened, with a curled rim
  const g = new THREE.SphereGeometry(1, 14, 10, 0, Math.PI * 0.9, 0, Math.PI * 0.55);
  g.rotateY(-Math.PI * 0.45); g.translate(0, 0, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); p.setXYZ(i, x * 0.85, y * 1.15, z * 0.35 + (1 - y) * 0.15 * Math.abs(x)); }
  g.computeVertexNormals(); return g;
})();
const leafGeo = (() => { const s = new THREE.Shape(); s.moveTo(0, 0); s.bezierCurveTo(0.6, 0.3, 0.6, 1.1, 0, 1.4); s.bezierCurveTo(-0.6, 1.1, -0.6, 0.3, 0, 0); const g = new THREE.ShapeGeometry(s, 10); const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, -Math.pow(p.getX(i), 2) * 0.35 + Math.sin(p.getY(i) * 2) * 0.05); g.computeVertexNormals(); return g; })();
const roundLeaf = (() => { const g = new THREE.CircleGeometry(1, 16); const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, -(p.getX(i) ** 2 + p.getY(i) ** 2) * 0.12); g.computeVertexNormals(); return g; })();

const petalMat = new THREE.MeshPhysicalMaterial({ roughness: 0.5, side: THREE.DoubleSide, sheen: 1, sheenRoughness: 0.4, sheenColor: '#ffffff', transmission: 0.12, thickness: 0.002 });
const leafMat = new THREE.MeshPhysicalMaterial({ color: '#566b46', roughness: 0.5, side: THREE.DoubleSide, sheen: 0.5, sheenColor: '#c8d4b8', clearcoat: 0.2 });
const babyMat = new THREE.MeshPhysicalMaterial({ color: '#fbfaf7', roughness: 0.6, sheen: 1, sheenColor: '#ffffff' });
const euMat = new THREE.MeshPhysicalMaterial({ color: '#8fa092', roughness: 0.6, side: THREE.DoubleSide, sheen: 0.8, sheenColor: '#e5ece6' });

const d = new THREE.Object3D(), c = new THREE.Color(), m4 = new THREE.Matrix4();

// palette: array of petal colours, roses: count, radius: dome radius, h: dome height
export function arrangement({ palette = ['#f3e6e2', '#e9cfd3', '#ffffff', '#d7b4bb'], roses = 13, hydrangea = 5, hydColor = '#f1eef2', radius = 0.26, h = 0.2, eucalyptus = 16, leaves = 28, seed = 1, base = 0.06 } = {}) {
  let s = seed * 999 + 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const g = new THREE.Group();
  const heads = [];
  // positions on a dome; roses first, hydrangeas fill gaps
  const total = roses + hydrangea;
  for (let i = 0; i < total; i++) {
    const t = (i + 0.5) / total; const a = i * 2.39996 + r() * 0.3; const rr = Math.sqrt(t) * radius * 0.92;
    const y = base + h * Math.cos(Math.min(1, rr / radius) * Math.PI / 2) * (0.92 + r() * 0.16);
    heads.push({ x: Math.cos(a) * rr, z: Math.sin(a) * rr, y, rose: i % Math.round(total / Math.max(1, hydrangea)) !== 1 || hydrangea === 0, tilt: rr / radius * 0.9, a });
  }
  const roseHeads = heads.filter(h => h.rose).slice(0, roses);
  const hydHeads = heads.filter(h => !h.rose);
  const PET = 34;
  const pi = new THREE.InstancedMesh(petalGeo, petalMat, roseHeads.length * PET);
  let k = 0;
  roseHeads.forEach((hd, j) => {
    const size = radius * 0.21 + r() * radius * 0.06; const col = palette[j % palette.length];
    const head = new THREE.Object3D(); head.position.set(hd.x, hd.y, hd.z); head.rotation.set(Math.sin(hd.a) * hd.tilt, 0, -Math.cos(hd.a) * hd.tilt); head.updateMatrix();
    for (let p = 0; p < PET; p++) {
      const t = p / PET; const ang = p * 2.39996;
      const open = Math.pow(1 - t, 1.3); // outer petals open wide, inner ones tight and upright
      d.position.set(Math.cos(ang) * size * 0.12 * (1 - t), size * (0.05 + 0.22 * t), Math.sin(ang) * size * 0.12 * (1 - t));
      d.rotation.set(0, -ang + Math.PI / 2, 0); d.rotateX(-(0.08 + open * 1.25)); d.rotateZ((r() - 0.5) * 0.25);
      d.scale.set(size * (0.42 + 0.62 * open), size * (0.5 + 0.6 * open), size * (0.42 + 0.62 * open));
      d.updateMatrix(); m4.multiplyMatrices(head.matrix, d.matrix);
      pi.setMatrixAt(k, m4); pi.setColorAt(k, c.set(col).offsetHSL(0, t * 0.08, -t * 0.12 + (1 - t) * 0.03)); k++;
    }
  });
  pi.castShadow = true; pi.receiveShadow = true; g.add(pi);
  // hydrangea: florets
  const FL = 130; const fl = new THREE.InstancedMesh(roundLeaf, petalMat, hydHeads.length * FL * 4); k = 0;
  hydHeads.forEach(hd => {
    for (let f = 0; f < FL; f++) {
      const u = r() * Math.PI * 2, v = Math.acos(1 - r() * 1.1); const R = radius * 0.3;
      const px = hd.x + Math.sin(v) * Math.cos(u) * R, py = hd.y - 0.02 + Math.cos(v) * R * 0.8, pz = hd.z + Math.sin(v) * Math.sin(u) * R;
      for (let q = 0; q < 4; q++) {
        d.position.set(px + Math.cos(q * 1.57 + u) * 0.006, py, pz + Math.sin(q * 1.57 + u) * 0.006);
        d.lookAt(px + Math.sin(v) * Math.cos(u), py + Math.cos(v) + 0.5, pz + Math.sin(v) * Math.sin(u)); d.scale.setScalar(radius * 0.045);
        d.updateMatrix(); fl.setMatrixAt(k, d.matrix); fl.setColorAt(k, c.set(hydColor).offsetHSL((r() - 0.5) * 0.03, 0, (r() - 0.5) * 0.08)); k++;
      }
    }
  });
  fl.count = k; fl.castShadow = true; fl.receiveShadow = true; g.add(fl);
  // foliage collar
  const lf = new THREE.InstancedMesh(leafGeo, leafMat, leaves);
  for (let i = 0; i < leaves; i++) { const a = i / leaves * Math.PI * 2 + r() * 0.2; d.position.set(Math.cos(a) * radius * 0.7, base * 0.5 + r() * 0.03, Math.sin(a) * radius * 0.7); d.rotation.order = 'YXZ'; d.rotation.set(-Math.PI / 2 + 0.25 + r() * 0.2, -a - Math.PI / 2, (r() - 0.5) * 0.5); d.scale.setScalar(radius * (0.24 + r() * 0.1)); d.updateMatrix(); lf.setMatrixAt(i, d.matrix); }
  lf.castShadow = true; lf.receiveShadow = true; g.add(lf);
  // eucalyptus sprigs trailing outwards
  const per = 9; const eu = new THREE.InstancedMesh(roundLeaf, euMat, eucalyptus * per); k = 0;
  for (let i = 0; i < eucalyptus; i++) {
    const a = i / eucalyptus * Math.PI * 2 + r() * 0.4; const len = radius * (0.35 + r() * 0.45);
    for (let j = 0; j < per; j++) {
      const t = j / per; const rr = radius * 0.75 + t * len; const side = j % 2 ? 1 : -1;
      const ax = a + t * 0.25 + side * 0.06;
      d.position.set(Math.cos(ax) * rr, base * 0.6 + 0.02 + h * 0.35 * (1 - t), Math.sin(ax) * rr);
      d.rotation.order = 'YXZ'; d.rotation.set(-Math.PI / 2 + 0.9 * (1 - t * 0.5) + side * 0.35, -ax, r() * 0.6); d.scale.set(0.014 * (1 - t * 0.4), 0.012 * (1 - t * 0.4), 0.014); d.updateMatrix(); eu.setMatrixAt(k++, d.matrix);
    }
  }
  eu.castShadow = true; eu.receiveShadow = true; g.add(eu);
  // baby's breath: tiny white florets catching the light between the blooms
  const bb = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), babyMat, 160);
  for (let i = 0; i < 160; i++) { const a = r() * 6.28, rr = Math.sqrt(r()) * radius * 1.05; d.position.set(Math.cos(a) * rr, base + h * Math.cos(Math.min(1, rr / radius) * 1.5) * 0.95 + 0.012 + r() * 0.03, Math.sin(a) * rr); d.rotation.set(0, 0, 0); d.scale.setScalar(0.0035 + r() * 0.002); d.updateMatrix(); bb.setMatrixAt(i, d.matrix); }
  g.add(bb);
  return g;
}

// A long runner of greenery (garden / gala tables)
export function garland(length = 3, width = 0.3, { flowers = ['#f3e6e2', '#ffffff'], density = 1 } = {}) {
  const g = new THREE.Group();
  const n = Math.round(length * 70 * density);
  const lf = new THREE.InstancedMesh(leafGeo, leafMat, n); const eu = new THREE.InstancedMesh(roundLeaf, euMat, n);
  for (let i = 0; i < n; i++) {
    const x = (Math.random() - 0.5) * length, z = (Math.random() - 0.5) * width * (1 - Math.pow(Math.abs(x) / (length / 2), 4) * 0.6);
    d.position.set(x, 0.01 + Math.random() * 0.05, z); d.rotation.set(-Math.PI / 2 + (Math.random() - 0.5) * 0.8, 0, Math.random() * 6.28); d.scale.setScalar(0.04 + Math.random() * 0.03); d.updateMatrix(); lf.setMatrixAt(i, d.matrix);
    d.position.set((Math.random() - 0.5) * length, 0.02 + Math.random() * 0.06, (Math.random() - 0.5) * width * 1.2); d.scale.setScalar(0.017); d.updateMatrix(); eu.setMatrixAt(i, d.matrix);
  }
  [lf, eu].forEach(o => { o.castShadow = o.receiveShadow = true; g.add(o); });
  const blooms = Math.round(length * 3);
  for (let i = 0; i < blooms; i++) { const a = arrangement({ palette: flowers, roses: 2, hydrangea: 0, radius: 0.05, h: 0.03, eucalyptus: 0, leaves: 0, seed: i + 3, base: 0.04 }); a.position.set(-length / 2 + (i + 0.5) * length / blooms, 0, (Math.random() - 0.5) * width * 0.4); g.add(a); }
  return g;
}
