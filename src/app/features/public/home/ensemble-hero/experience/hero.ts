// @ts-nocheck
/* eslint-disable */
// HeroExperience — framework-agnostic entry point. Angular (or any UI layer) creates
// one, passes a canvas, listens to events and calls the public methods.
import * as THREE from 'three';
import { isAr, arabicFontLoads } from './engine/i18n';
import { createResourceDisposer } from './engine/dispose';
import { Stage } from './engine/stage';
import { Assets } from './engine/assets';
import { Director } from './scene/director';
import { CATEGORIES, EVENTS } from './data/content';

export { CATEGORIES, EVENTS };

export function webglAvailable() {
  try { const c = document.createElement('canvas'); return !!(window.WebGL2RenderingContext && c.getContext('webgl2')); } catch { return false; }
}

export class HeroExperience {
  constructor(canvas, { assetBase = '', event = 'gala', quality = null, reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches } = {}) {
    this.canvas = canvas; this.listeners = {}; this.running = false; this.visible = !document.hidden;
    const mobile = matchMedia('(max-width: 760px)').matches || /Mobi/i.test(navigator.userAgent);
    const cores = navigator.hardwareConcurrency || 4;
    this.quality = quality || (mobile || cores <= 4 ? 'mid' : 'high');
    this.stage = new Stage(canvas, { quality: this.quality });
    this.assets = new Assets(this.stage.renderer, assetBase);
    this.assets.onProgress = p => this.emit('progress', p);
    this.director = new Director(this.stage, this.assets, { reducedMotion, mobile });
    this.director.on('chapter', (i, c) => this.emit('chapter', i, c));
    this.director.on('event', e => this.emit('event', e));
    this.initialEvent = event; this.reducedMotion = reducedMotion;
    this.clock = new THREE.Clock(); this.frames = []; this.degraded = 0;
    this._resize = () => this.resize(); window.addEventListener('resize', this._resize);
    this._vis = () => { this.visible = !document.hidden; }; document.addEventListener('visibilitychange', this._vis);
    this._ptr = e => { const d = this.director; if (d) { d.pointer.x = (e.clientX / innerWidth) * 2 - 1; d.pointer.y = (e.clientY / innerHeight) * 2 - 1; } }; window.addEventListener('pointermove', this._ptr, { passive: true });
    this.resize();
  }
  on(n, f) { (this.listeners[n] ||= []).push(f); return this; }
  emit(n, ...a) { (this.listeners[n] || []).forEach(f => f(...a)); }

  async init() {
    const ev = EVENTS.find(e => e.id === this.initialEvent) || EVENTS[0];
    // models and lighting download while the fonts load; fonts are only needed for canvas textures
    const assets = Promise.all([this.assets.env(ev.env), this.assets.model('chair'), this.assets.model('plant'), this.assets.model('teacup'), this.assets.model('diningChair'), this.assets.model('brassCandles')]);
    try { await Promise.race([Promise.all(['700 40px "Libre Baskerville"', 'italic 400 40px "Libre Baskerville"', '600 20px Manrope', '400 20px Manrope', ...(isAr() ? arabicFontLoads() : [])].map(f => document.fonts.load(f))), new Promise(resolve => {
      this.finishFontWait = resolve;
      this.fontTimeout = setTimeout(resolve, 2500);
    })]); } catch { }
    clearTimeout(this.fontTimeout); this.finishFontWait = null;
    if (this.disposed) return;
    await assets;
    if (this.disposed) return;
    await this.director.setEvent(ev.id, { instant: true });
    if (this.disposed) return;
    this.director.goTo(0, { fast: true });
    // compile shaders before the first visible frame so the reveal does not stutter
    try { await Promise.race([this.stage.renderer.compileAsync(this.stage.scene, this.stage.camera), new Promise(r => setTimeout(r, 1200))]); } catch { }
    if (this.disposed) return;
    this.ready = true;
    this.start();
    this.emit('ready');
    // everything else streams in after the first frame, when the browser is idle: small models first,
    // then the other occasions' lighting one at a time so they never compete with the opening scene
    const idle = (fn, ms) => setTimeout(() => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 4000 }) : fn()), ms);
    idle(async () => {
      for (const k of ['vase', 'chairTufted', 'lantern']) { if (this.disposed) return; await this.assets.model(k); }
      for (const k of ['studio', 'night', 'garden']) { if (this.disposed) return; await this.assets.env(k); }
    }, 2500);
  }
  start() { if (this.running || !this.ready || this.disposed) return; this.running = true; this.clock.getDelta(); const loop = () => { if (!this.running) return; this.raf = requestAnimationFrame(loop); this.frame(); }; loop(); }
  stop() { this.running = false; cancelAnimationFrame(this.raf); }
  setActive(on) { on ? this.start() : this.stop(); } // pause when the hero is off screen
  frame() {
    if (!this.visible) return;
    const dt = Math.min(0.05, this.clock.getDelta());
    this.director.update(dt);
    this.stage.render(this.director.time);
    this.emit('frame', dt);
    this.adapt(dt);
  }
  // graceful degradation on weaker GPUs
  adapt(dt) {
    this.frames.push(dt); if (this.frames.length < 50) return;
    const avg = this.frames.reduce((a, b) => a + b, 0) / this.frames.length; this.frames = [];
    if (avg > 0.026 && this.degraded < 3) {
      this.degraded++;
      if (this.degraded === 1) { if (this.stage.ao) this.stage.ao.enabled = false; if (this.stage.dof) this.stage.dof.enabled = false; this.director.setReflections(false); }
      else if (this.degraded === 2) { this.stage.renderer.setPixelRatio(Math.max(1, this.stage.renderer.getPixelRatio() * 0.75)); this.resize(); }
      else if (this.degraded === 3) { this.stage.bloom.enabled = false; this.stage.key.shadow.mapSize.set(1024, 1024); this.stage.key.shadow.map?.dispose(); this.stage.key.shadow.map = null; }
    }
  }
  resize() {
    const r = this.canvas.getBoundingClientRect(); const w = Math.max(1, r.width), h = Math.max(1, r.height);
    this.stage.resize(w, h); if (this.director?.chapter >= 0) this.director.moveCamera(0.6);
  }

  // ---- public API
  setEvent(id) { return this.director.setEvent(id); }
  goToChapter(i, opts) { this.director.goTo(i, opts); }
  setGuests(n) { return this.director.setGuests(n); }
  planStats() { return this.director.planStats(); }
  async setLanguageDirection() {
    // the scene's own text (screen, menus, badges) is redrawn in the new language, so its faces must be ready first
    if (isAr()) { try { await Promise.all(arabicFontLoads().map(f => document.fonts.load(f, '\u0627\u0628\u062a'))); } catch { } }
    if (this.disposed) return;
    const id = this.director.ev?.id; if (id) this.director.setEvent(id, { force: true }); this.director.moveCamera(1.4);
  }
  pick(clientX, clientY) {
    const r = this.canvas.getBoundingClientRect(); const ndc = new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    return this.director.pick(ndc);
  }
  screenPoint(x, y, z) { // canvas position of a world point, or null when off screen
    if (!this.ready) return null; const p = this.director.project(new THREE.Vector3(x, y, z));
    return p.behind ? null : p;
  }
  // screen positions of each revealed category's anchor points (several candidates per category,
  // in order of preference); the page picks the first one in clear view
  anchors(categoryId, minReveal = 0.9) {
    const d = this.director; const out = []; const rtl = document.documentElement.dir === 'rtl';
    for (const c of CATEGORIES) {
      if (categoryId && c.id !== categoryId) continue; const k = d.kits[c.id];
      if (!k || !k.anchor || d.rev[c.id] < minReveal) continue;
      for (const v of k.anchors || [k.anchor]) {
        const a = k.anchorMirror && rtl ? new THREE.Vector3(-v.x, v.y, v.z) : v;
        const p = d.project(a); if (!p.behind && p.x > 0 && p.y > 0 && p.x < d.stage.size.w && p.y < d.stage.size.h) out.push({ id: c.id, ...p });
      }
    }
    return out;
  }
  // Render each category close-up into an image for the marketplace cards.
  snapshots(w = 560, h = 400) {
    const d = this.director, st = this.stage; const saved = { ...d.rev }; const size = { ...st.size }; const cam = { ...d.camState };
    const ev = d.ev; const ext = Math.max(ev.table.a, ev.table.b);
    const poses = {
      delivery: [[4.6, 2.0, 1.6], [2.8, 0.5, -0.3]], furniture: [[1.1 + ext * 0.4, 1.5, 1.9], [0.2, 0.55, 0.3]], decoration: [[0.55, 1.35, 0.75], [0, TABLE_Hs(), 0]],
      catering: [[0.2, 1.45, 1.4], [0, 0.78, 0.45 + (ev.table.b > 0.7 ? 0.3 : 0)]], stage: [[4.5, 3.2, 3.5], [0, 0.8, -5.2]], sound: [[2.8, 3.0, 1.5], [0, 4.2, -4.6]],
      screens: [[-1.6, 1.9, -1.2], [0, 2.2, -7.1]], photo: [[3.6, 1.8, 4.0], [2.35, 1.5, 2.5]], venue: [[-10, 12, 14], [0, 0, -1]], planning: [[0, 28, 2.6], [0, 0, -0.8]],
    };
    function TABLE_Hs() { return 0.85; }
    const out = {};
    try {
      Object.keys(d.rev).forEach(k => { d.rev[k] = 1; });
      d.update(0); st.resize(w, h); st.offset.x = st.offset.y = 0; st.applyOffset();
      for (const c of CATEGORIES) {
        const [p, t] = poses[c.id]; const pp = [...p]; if (document.documentElement.dir === 'rtl') { pp[0] = -pp[0]; t[0] = -t[0]; }
        d.rev.planning = c.id === 'planning' ? 1 : 0; d.update(0);
        st.camera.position.set(...pp); st.camera.lookAt(...t); st.camera.updateProjectionMatrix();
        st.render(d.time);
        const cv = document.createElement('canvas'); cv.width = w; cv.height = h; cv.getContext('2d').drawImage(st.renderer.domElement, 0, 0, w, h);
        out[c.id] = cv.toDataURL('image/jpeg', 0.86);
      }
    } catch (e) { console.warn('snapshot failed', e); }
    Object.assign(d.rev, saved); Object.assign(d.camState, cam); st.resize(size.w, size.h); d.update(0);
    return out;
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.stop();
    clearTimeout(this.fontTimeout);
    this.finishFontWait?.();
    window.removeEventListener('resize', this._resize);
    document.removeEventListener('visibilitychange', this._vis); window.removeEventListener('pointermove', this._ptr);
    this.listeners = {};
    const resources = createResourceDisposer();
    this.director.dispose(resources);
    this.assets.dispose(resources);
    this.stage.dispose(resources);
  }
}
