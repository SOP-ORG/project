// @ts-nocheck
/* eslint-disable */
// Procedural texture factory. Everything is generated on <canvas> at runtime so the
// prototype ships with no photographic texture dependencies; each function can be
// swapped for a scanned PBR texture set later (see ASSETS.md).
import * as THREE from 'three';
import { sceneLang, isAr, tr, FONT } from './i18n';

const cache = new Map();
const rnd = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(1234567);

export function canvas(w, h = w) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

// Cheap value-noise: random pixels at low resolution, upscaled with smoothing,
// summed over octaves. Returns a grayscale canvas.
export function fbm(size, { base = 4, octaves = 6, gain = 0.55, seed = 1 } = {}) {
  const c = canvas(size); const g = c.getContext('2d');
  g.fillStyle = '#808080'; g.fillRect(0, 0, size, size);
  let amp = 0.5, res = base;
  let s = seed * 9301 + 49297;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let o = 0; o < octaves; o++) {
    const n = canvas(res); const ng = n.getContext('2d'); const id = ng.createImageData(res, res);
    for (let i = 0; i < res * res; i++) { const v = r() * 255; id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = v; id.data[i * 4 + 3] = 255; }
    ng.putImageData(id, 0, 0);
    // tile seamlessly by drawing 3x3
    const t = canvas(res * 3); const tg = t.getContext('2d');
    for (let x = 0; x < 3; x++) for (let y = 0; y < 3; y++) tg.drawImage(n, x * res, y * res);
    g.globalAlpha = amp; g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.drawImage(t, res, res, res, res, 0, 0, size, size);
    amp *= gain; res *= 2;
    if (res > size) break;
  }
  g.globalAlpha = 1;
  return c;
}

// Height canvas -> tangent space normal map canvas (Sobel).
export function heightToNormal(src, strength = 2) {
  const w = src.width, h = src.height;
  const sd = src.getContext('2d').getImageData(0, 0, w, h).data;
  const out = canvas(w, h); const og = out.getContext('2d'); const od = og.createImageData(w, h);
  const H = (x, y) => sd[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (H(x + 1, y) - H(x - 1, y)) * strength;
    const dy = (H(x, y + 1) - H(x, y - 1)) * strength;
    const l = Math.hypot(dx, dy, 1);
    const i = (y * w + x) * 4;
    od.data[i] = (-dx / l * 0.5 + 0.5) * 255;
    od.data[i + 1] = (dy / l * 0.5 + 0.5) * 255;
    od.data[i + 2] = (1 / l * 0.5 + 0.5) * 255;
    od.data[i + 3] = 255;
  }
  og.putImageData(od, 0, 0);
  return out;
}

export function tex(c, { repeat = 1, srgb = true, aniso = 16 } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}

function memo(key, fn) { if (!cache.has(key)) cache.set(key, fn()); return cache.get(key); }

// ---------- Fabric (linen / velvet / felt) ----------
// One normal map for the whole cloth top: soft wrinkles + pressed fold creases
// (real tablecloths show a grid of ironed folds) + fine slub noise.
export function clothNormal(kind = 'linen') {
  return memo('clothN' + kind, () => {
    const S = 1024;
    const c = fbm(S, { base: kind === 'velvet' ? 6 : 3, octaves: 8, gain: kind === 'velvet' ? 0.62 : 0.5, seed: kind.length });
    const g = c.getContext('2d');
    if (kind === 'linen') {
      // creases: folded in quarters then eighths
      const crease = (pos, vertical, w, a) => {
        const grd = vertical ? g.createLinearGradient(pos - w, 0, pos + w, 0) : g.createLinearGradient(0, pos - w, 0, pos + w);
        grd.addColorStop(0, 'rgba(128,128,128,0)'); grd.addColorStop(0.5, `rgba(255,255,255,${a})`); grd.addColorStop(1, 'rgba(128,128,128,0)');
        g.fillStyle = grd;
        vertical ? g.fillRect(pos - w, 0, 2 * w, S) : g.fillRect(0, pos - w, S, 2 * w);
      };
      [0.25, 0.5, 0.75].forEach((p, i) => { crease(p * S, true, i === 1 ? 7 : 5, i === 1 ? 0.35 : 0.22); crease(p * S, false, i === 1 ? 7 : 5, i === 1 ? 0.35 : 0.22); });
      // horizontal slub threads
      for (let i = 0; i < 900; i++) {
        g.strokeStyle = `rgba(${rnd() > 0.5 ? 255 : 0},${0},${0},0.05)`;
        g.strokeStyle = rnd() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)';
        const y = rnd() * S; g.lineWidth = 0.6 + rnd();
        g.beginPath(); g.moveTo(rnd() * S, y); g.lineTo(rnd() * S, y + (rnd() - 0.5) * 2); g.stroke();
      }
    }
    return tex(heightToNormal(c, kind === 'velvet' ? 3 : kind === 'felt' ? 1.2 : 2.2), { srgb: false });
  });
}

// subtle colour variation for fabric
export function fabricColor(hex, kind = 'linen') {
  return memo('clothC' + hex + kind, () => {
    const S = 512; const n = fbm(S, { base: 4, octaves: 7, seed: 3 });
    const c = canvas(S); const g = c.getContext('2d');
    g.fillStyle = hex; g.fillRect(0, 0, S, S);
    g.globalCompositeOperation = 'overlay'; g.globalAlpha = kind === 'velvet' ? 0.5 : 0.22; g.drawImage(n, 0, 0);
    return tex(c);
  });
}

// ---------- Wood ----------
export function woodSet(tone = '#8a5a35', { planks = 6, size = 1024 } = {}) {
  return memo('wood' + tone + planks, () => {
    const S = size; const c = canvas(S); const g = c.getContext('2d');
    const h = canvas(S); const hg = h.getContext('2d');
    const col = new THREE.Color(tone);
    const pw = S / planks;
    for (let p = 0; p < planks; p++) {
      const shift = (rnd() - 0.5) * 0.18;
      const pc = col.clone().offsetHSL((rnd() - 0.5) * 0.02, (rnd() - 0.5) * 0.08, shift * 0.6);
      g.fillStyle = '#' + pc.getHexString(); g.fillRect(0, p * pw, S, pw);
      hg.fillStyle = '#909090'; hg.fillRect(0, p * pw, S, pw);
      // grain lines
      const lines = 60 + rnd() * 40;
      for (let i = 0; i < lines; i++) {
        const y0 = p * pw + rnd() * pw; const amp = 2 + rnd() * 6; const fr = 0.002 + rnd() * 0.006; const ph = rnd() * 10;
        g.strokeStyle = `rgba(40,20,8,${0.04 + rnd() * 0.12})`; g.lineWidth = 0.5 + rnd() * 1.6;
        hg.strokeStyle = `rgba(30,30,30,${0.1 + rnd() * 0.2})`; hg.lineWidth = g.lineWidth;
        g.beginPath(); hg.beginPath();
        for (let x = 0; x <= S; x += 8) {
          const y = Math.min(p * pw + pw - 1, Math.max(p * pw + 1, y0 + Math.sin(x * fr + ph) * amp + Math.sin(x * fr * 3.1) * amp * 0.3));
          x ? (g.lineTo(x, y), hg.lineTo(x, y)) : (g.moveTo(x, y), hg.moveTo(x, y));
        }
        g.stroke(); hg.stroke();
      }
      // knots
      if (rnd() > 0.6) {
        const kx = rnd() * S, ky = p * pw + pw * (0.3 + rnd() * 0.4);
        const rg = g.createRadialGradient(kx, ky, 1, kx, ky, 14); rg.addColorStop(0, 'rgba(40,18,6,0.6)'); rg.addColorStop(1, 'rgba(40,18,6,0)');
        g.fillStyle = rg; g.beginPath(); g.ellipse(kx, ky, 26, 9, 0, 0, 7); g.fill();
      }
      // seam
      g.fillStyle = 'rgba(20,10,4,0.55)'; g.fillRect(0, p * pw, S, 1.5);
      hg.fillStyle = '#000'; hg.fillRect(0, p * pw, S, 2);
    }
    const n = fbm(S, { base: 8, octaves: 5, seed: 7 });
    g.globalCompositeOperation = 'overlay'; g.globalAlpha = 0.25; g.drawImage(n, 0, 0);
    return { map: tex(c), normalMap: tex(heightToNormal(h, 1.5), { srgb: false }) };
  });
}

// ---------- Floors ----------
export function herringbone(tone = '#b38a5e') {
  // chevron parquet, computed per pixel: columns of slanted oak blades, alternating direction
  return memo('herring' + tone, () => {
    const S = 1024; const c = canvas(S); const g = c.getContext('2d'); const id = g.createImageData(S, S);
    const h = canvas(S); const hg = h.getContext('2d'); const hd = hg.createImageData(S, S);
    const base = new THREE.Color(tone); const W = 128, L = 128; // column width / blade pitch (px)
    const hash = (a, b) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const col = Math.floor(x / W); const u = x - col * W; const dir = col % 2 ? 1 : -1;
      const yy = y + (dir > 0 ? u : W - u) * 0.9; const j = Math.floor(yy / L); const v = yy - j * L;
      const r = hash(col, j); const r2 = hash(j, col + 7);
      // grain runs along the blade (diagonal); warped stripes
      const along = (dir > 0 ? (u - v * 0.9) : (u + v * 0.9));
      const grain = 0.5 + 0.5 * Math.sin(along * 0.55 + Math.sin((v + u * 0.3) * 0.09 + r * 30) * 2.5 + r * 50);
      const fine = hash(Math.floor(along * 2.1), j * 13 + col) * 0.5;
      let k = 0.82 + r * 0.3 - grain * 0.08 - fine * 0.05;
      const joint = Math.min(u, W - u, v, L - v) < 1.2 ? 1 : 0;
      if (joint) k *= 0.45;
      const i = (y * S + x) * 4;
      id.data[i] = Math.min(255, base.r * 255 * k * (1 + (r2 - 0.5) * 0.06)); id.data[i + 1] = Math.min(255, base.g * 255 * k); id.data[i + 2] = Math.min(255, base.b * 255 * k * (1 - (r2 - 0.5) * 0.08)); id.data[i + 3] = 255;
      const hv = joint ? 0 : 150 + grain * 20 + fine * 10; hd.data[i] = hd.data[i + 1] = hd.data[i + 2] = hv; hd.data[i + 3] = 255;
    }
    g.putImageData(id, 0, 0); hg.putImageData(hd, 0, 0);
    return { map: tex(c), normalMap: tex(heightToNormal(h, 1.4), { srgb: false }) };
  });
}

export function marble(tone = '#f5f4f5', vein = '#9c97a0') {
  return memo('marble' + tone + vein, () => {
    const S = 1024; const c = canvas(S); const g = c.getContext('2d');
    g.fillStyle = tone; g.fillRect(0, 0, S, S);
    const n = fbm(S, { base: 3, octaves: 8, seed: 11 });
    g.globalCompositeOperation = 'multiply'; g.globalAlpha = 0.18; g.drawImage(n, 0, 0);
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    // veins: wandering polylines with soft glow
    const vc = new THREE.Color(vein);
    // veins follow a shared diagonal flow, as in Carrara slabs: soft clouds + fine threads
    const flow = -0.6;
    for (let v = 0; v < 70; v++) {
      let x = rnd() * S * 1.4 - S * 0.2, y = rnd() * S * 1.4 - S * 0.2, a = flow + (rnd() - 0.5) * 0.8;
      const major = v < 6; const len = major ? 900 : 150 + rnd() * 400;
      g.strokeStyle = `rgba(${vc.r * 255 | 0},${vc.g * 255 | 0},${vc.b * 255 | 0},${major ? 0.1 : 0.05 + rnd() * 0.1})`;
      g.lineWidth = major ? 6 + rnd() * 10 : 0.3 + rnd() * 0.9; g.filter = major ? 'blur(6px)' : 'blur(0.6px)';
      g.beginPath(); g.moveTo(x, y);
      for (let s = 0; s < len; s += 5) { a += (rnd() - 0.5) * 0.35 + (flow - a) * 0.02; x += Math.cos(a) * 5; y += Math.sin(a) * 5; g.lineTo(x, y); }
      g.stroke();
    }
    g.filter = 'none';
    g.shadowBlur = 0;
    return { map: tex(c), roughnessMap: null };
  });
}

export function carpet(tone = '#3d3a44') {
  return memo('carpet' + tone, () => {
    const S = 512; const n = fbm(S, { base: 32, octaves: 4, gain: 0.7, seed: 5 });
    const c = canvas(S); const g = c.getContext('2d'); g.fillStyle = tone; g.fillRect(0, 0, S, S);
    g.globalCompositeOperation = 'overlay'; g.globalAlpha = 0.6; g.drawImage(n, 0, 0);
    return { map: tex(c), normalMap: tex(heightToNormal(n, 3), { srgb: false }) };
  });
}

export function concrete(tone = '#2a2a2e') {
  return memo('concrete' + tone, () => {
    const S = 1024; const n = fbm(S, { base: 4, octaves: 9, gain: 0.6, seed: 9 });
    const c = canvas(S); const g = c.getContext('2d'); g.fillStyle = tone; g.fillRect(0, 0, S, S);
    g.globalCompositeOperation = 'overlay'; g.globalAlpha = 0.55; g.drawImage(n, 0, 0);
    g.globalCompositeOperation = 'source-over';
    // saw cuts
    g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 2;
    for (let i = 0; i <= 2; i++) { g.beginPath(); g.moveTo(i * S / 2, 0); g.lineTo(i * S / 2, S); g.moveTo(0, i * S / 2); g.lineTo(S, i * S / 2); g.stroke(); }
    return { map: tex(c), normalMap: tex(heightToNormal(n, 0.8), { srgb: false }) };
  });
}

export function lawn() {
  return memo('lawn', () => {
    const S = 1024; const c = canvas(S); const g = c.getContext('2d');
    g.fillStyle = '#3d4a22'; g.fillRect(0, 0, S, S);
    const n = fbm(S, { base: 4, octaves: 6, seed: 13 });
    g.globalCompositeOperation = 'overlay'; g.globalAlpha = 0.5; g.drawImage(n, 0, 0);
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    for (let i = 0; i < 60000; i++) {
      const x = rnd() * S, y = rnd() * S, a = rnd() * 6.28, l = 3 + rnd() * 6;
      const L = 18 + rnd() * 30; const H = 70 + rnd() * 30;
      g.strokeStyle = `hsla(${H},${35 + rnd() * 25}%,${L}%,0.8)`; g.lineWidth = 0.8 + rnd() * 0.8;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    }
    return { map: tex(c) };
  });
}

// ---------- Light gobos (projected through the key SpotLight) ----------
export function goboWindow() {
  return memo('goboWin', () => {
    const S = 512; const c = canvas(S); const g = c.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
    g.filter = 'blur(6px)'; g.fillStyle = '#fff';
    const cols = 3, rows = 4, m = 70, gap = 10;
    const cw = (S - 2 * m - (cols - 1) * gap) / cols, rh = (S - 2 * m - (rows - 1) * gap) / rows;
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) g.fillRect(m + i * (cw + gap), m + j * (rh + gap), cw, rh);
    g.filter = 'none';
    const t = tex(c); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
  });
}

export function goboLeaves() {
  return memo('goboLeaves', () => {
    const S = 512; const c = canvas(S); const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, S, S);
    g.filter = 'blur(3px)'; g.fillStyle = 'rgba(0,0,0,0.85)';
    for (let i = 0; i < 380; i++) {
      const x = rnd() * S, y = rnd() * S;
      g.save(); g.translate(x, y); g.rotate(rnd() * 6.28);
      g.beginPath(); g.ellipse(0, 0, 6 + rnd() * 12, 3 + rnd() * 4, 0, 0, 7); g.fill(); g.restore();
    }
    g.filter = 'none';
    const t = tex(c); return t;
  });
}

// ---------- Printed paper (menus, place cards, badges, tickets) ----------
export function printed(lines, { w = 512, h = 720, bg = '#fbfaf7', ink = '#26232B', accent = '#4C2030', serif = true, border = true, align = 'center', rule = true } = {}) {
  const key = 'print' + sceneLang() + JSON.stringify([lines, w, h, bg, ink, accent]);
  return memo(key, () => {
    const c = canvas(w, h); const g = c.getContext('2d');
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    const n = fbm(256, { base: 16, octaves: 4, seed: 21 });
    g.globalAlpha = 0.06; g.drawImage(n, 0, 0, w, h); g.globalAlpha = 1;
    if (border) { g.strokeStyle = accent; g.lineWidth = Math.max(2, w / 160); g.strokeRect(w * 0.06, w * 0.06, w * 0.88, h - w * 0.12); }
    g.textAlign = align; g.textBaseline = 'middle'; g.direction = isAr() ? 'rtl' : 'ltr';
    let y = h * 0.18;
    for (const ln of lines) {
      const [txt, size = 0.07, opts = {}] = Array.isArray(ln) ? ln : [ln];
      if (txt === '—') { if (rule) { g.fillStyle = accent; g.fillRect(w * 0.42, y, w * 0.16, Math.max(1.5, w / 260)); } y += h * 0.05; continue; }
      g.fillStyle = opts.accent ? accent : ink;
      g.font = `${opts.italic && !isAr() ? 'italic ' : ''}${opts.bold ? '700 ' : '400 '}${Math.round(w * size)}px ${opts.sans ? FONT.sans() : serif ? FONT.serif() : FONT.sans()}`;
      g.fillText(tr(txt), align === 'center' ? w / 2 : w * 0.12, y);
      y += w * size * (opts.gap || 1.9);
    }
    const t = tex(c, { repeat: 1 }); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
  });
}

// speaker grille (perforated metal)
export function grille() {
  return memo('grille', () => {
    const S = 256; const c = canvas(S); const g = c.getContext('2d');
    g.fillStyle = '#9a9a9a'; g.fillRect(0, 0, S, S);
    g.fillStyle = '#000';
    for (let y = 0; y < S; y += 8) for (let x = (y / 8) % 2 ? 4 : 0; x < S; x += 8) { g.beginPath(); g.arc(x, y, 2.4, 0, 7); g.fill(); }
    const t = tex(heightToNormal(c, 4), { srgb: false, repeat: 6 }); return t;
  });
}

export function gradientSprite(stops) {
  const S = 128; const c = canvas(S); const g = c.getContext('2d');
  const rg = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  stops.forEach(([o, col]) => rg.addColorStop(o, col));
  g.fillStyle = rg; g.fillRect(0, 0, S, S);
  return tex(c);
}

export function wrapPaper(base = '#EEE7EC', pattern = '#4C2030', kind = 'dots') {
  return memo('wrap' + base + pattern + kind, () => {
    const S = 256; const c = canvas(S); const g = c.getContext('2d');
    g.fillStyle = base; g.fillRect(0, 0, S, S); g.fillStyle = pattern; g.strokeStyle = pattern;
    if (kind === 'dots') for (let y = 0; y < S; y += 32) for (let x = (y / 32) % 2 ? 16 : 0; x < S; x += 32) { g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); }
    else if (kind === 'stripes') { g.lineWidth = 10; for (let x = -S; x < S * 2; x += 40) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + S, S); g.stroke(); } }
    else { g.globalAlpha = 0.35; const n = fbm(S, { base: 8, octaves: 4, seed: 4 }); g.drawImage(n, 0, 0); }
    return tex(c, { repeat: 2 });
  });
}
