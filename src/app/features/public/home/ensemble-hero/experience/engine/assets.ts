// @ts-nocheck
/* eslint-disable */
// Asset loading: glTF models (meshopt + WebP compressed) and CC0 HDR environments.
import * as THREE from 'three';
import { createResourceDisposer } from './dispose';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/examples/jsm/loaders/RGBELoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

export const MODELS = {
  chair: 'models/SheenChair.glb',            // CC0 — Eric Chadwick / Wayfair
  chairTufted: 'models/ChairDamaskPurplegold.glb', // CC-BY 4.0 — Eric Chadwick / Wayfair
  vase: 'models/GlassVaseFlowers.glb',       // CC0 — Eric Chadwick, Rico Cilliers
  teacup: 'models/DiffuseTransmissionTeacup.glb', // CC0 — Poly Haven, Eric Chadwick
  plant: 'models/DiffuseTransmissionPlant.glb',   // CC-BY 4.0 — Eric Chadwick (CC0 parts Rico Cilliers)
  lantern: 'models/Lantern.glb',
  diningChair: 'models/DiningChair02.glb',        // CC0 — Poly Haven, James Ray Cock
  brassCandles: 'models/BrassCandleholders.glb',  // CC0 — Poly Haven, Tina             // CC0 — sbtron, Frank Galligan
};
export const ENVS = {
  studio: 'env/monochrome_studio_02_1k.hdr',
  sunset: 'env/venice_sunset_1k.hdr',
  night: 'env/moonless_golf_1k.hdr',
  garden: 'env/spruit_sunrise_1k.hdr',
};

// Binary assets are shipped as base64 inside .js files (the host serves scripts, not .glb/.hdr).
// Requests are shared at module level so the entrance screen can prefetch them while the visitor
// chooses an occasion; the hero then finds them already downloaded and decoded.
const binaries = new Map();
async function decode(response, url) {
  if (!url.endsWith('.js')) return response.arrayBuffer();
  const txt = await response.text(); const b64 = txt.slice(txt.indexOf('"') + 1, txt.lastIndexOf('"'));
  if (typeof Uint8Array.fromBase64 === 'function') return Uint8Array.fromBase64(b64).buffer;
  // native decoder: much faster than an atob + charCodeAt loop over megabytes
  return (await fetch('data:application/octet-stream;base64,' + b64)).arrayBuffer();
}
function fetchBinary(url) {
  if (!binaries.has(url)) {
    const p = fetch(url).then(response => {
      if (!response.ok) throw new Error(`Asset request failed (${response.status}): ${url}`);
      return decode(response, url);
    });
    p.catch(() => binaries.delete(url));
    binaries.set(url, p);
  }
  return binaries.get(url);
}
// What the first scene needs: three models and the chosen occasion's lighting.
export function prefetchHero(env = 'sunset', base = '') {
  ['chair', 'plant', 'teacup', 'diningChair', 'brassCandles'].forEach(k => fetchBinary(base + MODELS[k]).catch(() => {}));
  prefetchEnv(env, base);
}
export function prefetchEnv(env, base = '') { if (ENVS[env]) fetchBinary(base + ENVS[env]).catch(() => {}); }
export class Assets {
  constructor(renderer, base = '') {
    this.requests = new AbortController();
    this.envTargets = {};
    this.base = base; this.models = {}; this.envs = {}; this.pending = new Map();
    this.gltf = new GLTFLoader(); this.gltf.setMeshoptDecoder(MeshoptDecoder);
    this.rgbe = new RGBELoader();
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.progress = { loaded: 0, total: 0 };
    this.onProgress = null;
  }
  _track(p) { this.progress.total++; p.finally(() => { this.progress.loaded++; this.onProgress && this.onProgress(this.progress); }); return p; }
  model(key) {
    if (this.models[key]) return Promise.resolve(this.models[key]);
    if (this.pending.has(key)) return this.pending.get(key);
    const p = this._track(fetchBinary(this.base + MODELS[key]).then(buf => this.gltf.parseAsync(buf, '')).then(g => {
      const root = g.scene; root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.geometry.userData.shared = true; o.userData.shared = true; } });
      if (this.requests.signal.aborted) { createResourceDisposer().object(root); return null; }
      this.models[key] = root; return root;
    }).catch(e => { if (!this.requests.signal.aborted) console.warn('model failed', key, e); return null; }));
    this.pending.set(key, p); return p;
  }
  dispose(resources) {
    this.requests.abort();
    this.onProgress = null;
    Object.values(this.models).forEach(resources.object);
    Object.values(this.tints ?? {}).forEach(resources.material);
    Object.values(this.envTargets).forEach(resources.release);
    this.pending.clear();
    this.pmrem.dispose();
  }

  // instance of a loaded model (geometry + materials shared)
  clone(key, tint = null) {
    const m = this.models[key]; if (!m) return null; const c = m.clone(true);
    c.traverse(o => { if (!o.isMesh) return; o.userData.shared = true;
      // recolour upholstery to the brand palette (the source fabric is orange / purple)
      if (tint && /fabric/i.test(o.name + (o.material?.name || ''))) {
        const k = key + tint; this.tints ||= {};
        if (!this.tints[k]) { const mm = o.material.clone(); mm.map = null; mm.color = new THREE.Color(tint); if ('sheenColor' in mm) { mm.sheenColor = new THREE.Color(tint).lerp(new THREE.Color('#ffffff'), 0.45); mm.sheenColorMap = null; } this.tints[k] = mm; }
        o.material = this.tints[k];
      } });
    return c;
  }
  env(key) {
    if (this.envs[key]) return Promise.resolve(this.envs[key]);
    if (this.pending.has('env' + key)) return this.pending.get('env' + key);
    const p = this._track(fetchBinary(this.base + ENVS[key]).then(buf => { const d = this.rgbe.parse(buf); const t = new THREE.DataTexture(d.data, d.width, d.height, THREE.RGBAFormat, d.type); t.colorSpace = THREE.LinearSRGBColorSpace; t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.flipY = true; t.needsUpdate = true; return t; }).then(t => {
      if (this.requests.signal.aborted) { t.dispose(); return null; }
      t.mapping = THREE.EquirectangularReflectionMapping;
      // clamp the brightest studio panels / sun so glass highlights do not flood bloom
      const d = t.image.data; const half = d instanceof Uint16Array; const MAX = 12;
      for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) {
        const v = half ? THREE.DataUtils.fromHalfFloat(d[i + c]) : d[i + c];
        if (v > MAX) d[i + c] = half ? THREE.DataUtils.toHalfFloat(MAX) : MAX;
      }
      t.needsUpdate = true;
      const rt = this.pmrem.fromEquirectangular(t); t.dispose();
      this.envTargets[key] = rt;
      this.envs[key] = rt.texture; return rt.texture;
    }).catch(e => { if (!this.requests.signal.aborted) console.warn('env failed', key, e); return null; }));
    this.pending.set('env' + key, p); return p;
  }
}
