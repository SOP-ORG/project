// @ts-nocheck
/* eslint-disable */
// The Director owns the scene state: which occasion is showing, which marketplace
// chapters are revealed, the camera, light and the transitions between them.
import * as THREE from 'three';
import { gsap } from 'gsap';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { Table, TABLE_H } from '../engine/table';
import { mat } from '../engine/materials';
import * as T from '../engine/textures';
import { updateFlame } from '../engine/objects';
import { BUILDERS, WORLD, buildLayout } from './kits';
import { CATEGORIES, EVENTS } from '../data/content';
import { isAr, tr, FONT } from '../engine/i18n';

const ORDER = CATEGORIES.map(c => c.id);
const EAGER_KITS = 2; // delivery + furniture are what the first seconds show
// keep choreography on wall-clock time even when a weak GPU drops frames
gsap.ticker.lagSmoothing(0);

export class Director {
  constructor(stage, assets, { reducedMotion = false, mobile = false } = {}) {
    this.tweens = gsap.context(() => {});
    this.stage = stage; this.assets = assets; this.rm = reducedMotion; this.mobile = mobile;
    this.scene = stage.scene; this.camera = stage.camera;
    this.rev = Object.fromEntries(ORDER.map(id => [id, 0]));
    this.kits = {}; this.retiring = []; this.chapter = -1; this.ev = null; this.guests = 120;
    this.listeners = {}; this.time = 0;
    this.pointer = { x: 0, y: 0 }; this.par = { x: 0, y: 0 }; // pointer parallax: the camera drifts a little with the cursor
    this.camState = { px: 0.4, py: 1.1, pz: 0.5, tx: 0, ty: TABLE_H, tz: 0, ox: 0, oy: 0 };
    this.root = new THREE.Group(); this.scene.add(this.root);
    this.buildFloor();
    this.table = new Table(); this.root.add(this.table.group);
    this.tableIntro = 0; this.applyTableIntro();
    this.screen = this.makeScreen();
    this.raycaster = new THREE.Raycaster();
  }
  tween(method, ...args) {
    // Prune finished tweens while keeping in-flight callbacks owned by this director.
    this.tweens.data = this.tweens.data.filter(tween => tween.parent);
    return this.tweens.add(() => gsap[method](...args));
  }

  dispose(resources) {
    clearTimeout(this._kitTimer);
    this.disposed = true;
    this.tweens.kill();
    this.listeners = {};
    resources.texture(this.screen.tex);
    Object.values(this._woods ?? {}).forEach(resources.material);
  }

  on(n, f) { (this.listeners[n] ||= []).push(f); }
  emit(n, ...a) { (this.listeners[n] || []).forEach(f => f(...a)); }
  dur(d) { return this.rm ? 0.001 : d; }

  // ------------------------------------------------------------ floor with radial material wipe
  buildFloor() {
    const mk = () => { const m = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshPhysicalMaterial()); m.rotation.x = -Math.PI / 2; m.receiveShadow = true; m.position.z = -1; return m; };
    this.floorA = mk(); this.floorB = mk(); this.floorB.position.y = 0.0015; this.floorB.visible = false;
    this.root.add(this.floorA, this.floorB);
    this.floorU = { uR: { value: 0 } };
    if (this.stage.quality === 'high') this.buildMirror();
  }

  // Polished floors reflect the room. A planar reflection is rendered at reduced size, blurred in the shader to match the
  // floor's roughness, and blended over the floor with a Fresnel falloff and a fade with distance.
  buildMirror() {
    const shader = {
      uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, uStrength: { value: 0 }, uBlur: { value: 0.0035 } },
      vertexShader: `uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vWorld;
        void main(){ vUv = textureMatrix * vec4(position, 1.0); vWorld = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform vec3 color; uniform sampler2D tDiffuse; uniform float uStrength, uBlur; varying vec4 vUv; varying vec3 vWorld;
        void main(){
          vec2 p = vUv.xy / vUv.w; vec3 acc = texture2D(tDiffuse, p).rgb;
          for (int i = 0; i < 12; i++) { float a = float(i) * 0.5236; vec2 o = vec2(cos(a), sin(a)) * uBlur * ((i / 2) * 2 == i ? 1. : 0.5); acc += texture2D(tDiffuse, p + o).rgb; }
          acc = min(acc / 13., vec3(6.));
          vec3 V = normalize(cameraPosition - vWorld);
          float fres = pow(1. - clamp(V.y, 0., 1.), 3.);
          float fade = 1. - smoothstep(5., 18., length(vWorld.xz));
          gl_FragColor = vec4(acc * color, uStrength * mix(0.3, 1., fres) * fade);
        }`,
    };
    const r = this.mirror = new Reflector(new THREE.PlaneGeometry(80, 80), { textureWidth: 1024, textureHeight: 640, clipBias: 0.003, multisample: 0, shader, color: 0xffffff });
    r.rotation.x = -Math.PI / 2; r.position.set(0, 0.003, -1); r.visible = false;
    r.userData.noAO = true; // keep it out of the AO / depth pre-pass: no second mirrored render, no depth of its own
    r.material.transparent = true; r.material.depthWrite = false;
    this.root.add(r);
  }
  // how glossy each floor is: 0 hides the mirror entirely (carpet, lawn)
  setMirror(kind) {
    if (!this.mirror) return;
    const s = { 'marble-dark': 0.62, herringbone: 0.2, concrete: 0.3, marble: 0.55, deck: 0.35 }[kind] || 0;
    this.mirror.visible = s > 0 && this.mirrorOn !== false; this.mirrorStrength = s;
    this.mirror.material.uniforms.uStrength.value = s;
  }
  setReflections(on) { this.mirrorOn = on; if (this.mirror) this.mirror.visible = on && (this.mirrorStrength || 0) > 0; }
  floorMaterial(kind) {
    const rep = (t, metres) => { if (!t) return t; const c = t.clone(); c.repeat.set(80 / metres, 80 / metres); c.needsUpdate = true; return c; };
    let m;
    if (kind === 'herringbone') { const h = T.herringbone('#a7825c'); m = new THREE.MeshPhysicalMaterial({ map: rep(h.map, 1.6), normalMap: rep(h.normalMap, 1.6), normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.5, clearcoat: 0.3, clearcoatRoughness: 0.35 }); }
    else if (kind === 'marble-dark') { const h = T.marble('#3a2a30', '#a08c95'); m = new THREE.MeshPhysicalMaterial({ map: rep(h.map, 3.2), roughness: 0.38, clearcoat: 0.25, clearcoatRoughness: 0.3, envMapIntensity: 0.5 }); }
    else if (kind === 'carpet') { const h = T.carpet('#3a3740'); m = new THREE.MeshPhysicalMaterial({ map: rep(h.map, 1.2), normalMap: rep(h.normalMap, 1.2), roughness: 0.95 }); }
    else if (kind === 'carpet-light') { const h = T.carpet('#8d8a93'); m = new THREE.MeshPhysicalMaterial({ map: rep(h.map, 1.2), normalMap: rep(h.normalMap, 1.2), roughness: 0.95 }); }
    else if (kind === 'lawn') { const h = T.lawn(); m = new THREE.MeshPhysicalMaterial({ map: rep(h.map, 2.5), roughness: 0.95, sheen: 0.4, sheenColor: '#b6c48a' }); }
    else if (kind === 'concrete') { const h = T.concrete('#2b2a2e'); m = new THREE.MeshPhysicalMaterial({ map: rep(h.map, 3), normalMap: rep(h.normalMap, 3), roughness: 0.55, clearcoat: 0.25 }); }
    else { const h = T.marble(); m = new THREE.MeshPhysicalMaterial({ map: rep(h.map, 3.2), roughness: 0.3, clearcoat: 0.15 }); }
    return m;
  }
  wipeFloor(kind, d = 2) {
    this.setMirror(kind);
    const m = this.floorMaterial(kind); const U = { uR: { value: 0 } };
    m.onBeforeCompile = sh => {
      sh.uniforms.uR = U.uR;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvW = (modelMatrix*vec4(transformed,1.)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; uniform float uR;').replace('void main() {', 'void main() { float nz = sin(vW.x*3.1)*sin(vW.z*2.7)*0.35 + sin(vW.x*11.)*0.08; if (length(vW.xz) > uR + nz) discard;');
    };
    m.customProgramCacheKey = () => 'floorwipe' + kind;
    if (!this.floorA.material.map || d < 0.01) { this.floorA.material.dispose(); this.floorA.material = this.floorMaterial(kind); return; }
    this.floorB.material = m; this.floorB.visible = true;
    this.tween('fromTo', U.uR, { value: 0 }, { value: 30, duration: this.dur(d), ease: 'power2.in', onComplete: () => { const old = this.floorA.material; this.floorA.material = this.floorMaterial(kind); old.dispose(); this.floorB.visible = false; } });
  }

  // ------------------------------------------------------------ LED / laptop content
  makeScreen() {
    const c = T.canvas(1024, 512); const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    return { c, g: c.getContext('2d'), tex, last: 0 };
  }
  drawScreen(t) {
    const { g, c, tex } = this.screen; const W = c.width, H = c.height; const ev = this.ev; if (!ev) return;
    const [a, b] = ev.light; const wine = '#4C2030';
    const grd = g.createLinearGradient(0, 0, W, H); grd.addColorStop(0, '#120c10'); grd.addColorStop(1, wine); g.fillStyle = grd; g.fillRect(0, 0, W, H);
    // slow drifting light shapes
    for (let i = 0; i < 4; i++) { const x = W * (0.5 + 0.45 * Math.sin(t * 0.25 + i * 1.7)), y = H * (0.5 + 0.4 * Math.cos(t * 0.2 + i)); const r = g.createRadialGradient(x, y, 0, x, y, W * 0.35); r.addColorStop(0, i % 2 ? a + '55' : b + '44'); r.addColorStop(1, 'transparent'); g.fillStyle = r; g.fillRect(0, 0, W, H); }
    if (ev.id === 'concert') { for (let i = 0; i < 48; i++) { const h = (0.2 + 0.8 * Math.abs(Math.sin(t * 3 + i * 0.7) * Math.sin(t * 1.3 + i * 0.21))) * H * 0.45; g.fillStyle = i % 2 ? a : b; g.globalAlpha = 0.65; g.fillRect(i * W / 48 + 3, H - h, W / 48 - 6, h); } g.globalAlpha = 1; }
    g.fillStyle = '#f5f4f5'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.direction = isAr() ? 'rtl' : 'ltr'; const title = tr(ev.screen.title);
    let fs = ev.id === 'concert' ? 150 : 74; g.font = `700 ${fs}px ${FONT.serif()}`;
    const tw = g.measureText(title).width; if (tw > W * 0.86) { fs = Math.floor(fs * W * 0.86 / tw); g.font = `700 ${fs}px ${FONT.serif()}`; }
    g.fillText(title, W / 2, H * 0.44);
    g.font = `500 30px ${FONT.sans()}`; g.fillStyle = '#C5C9CE'; g.fillText(tr(ev.screen.sub), W / 2, H * 0.62);
    g.fillStyle = '#C5C9CE'; g.fillRect(W / 2 - 40, H * 0.54, 80, 2);
    tex.needsUpdate = true;
  }

  // ------------------------------------------------------------ table intro (furniture chapter)
  applyTableIntro() {
    const e = this.tableIntro; const g = this.table.group;
    g.visible = e > 0.001; const q = 1 - Math.min(1, e);
    g.position.y = 0; g.scale.set(1, Math.max(0.001, Math.min(1, e * 1.4)), 1);
    this.table.top.position.y = q * 0.6; g.rotation.y = q * 0.6;
  }

  // ------------------------------------------------------------ occasions
  ctx(ev) { return { ev, assets: this.assets, screenTex: this.screen.tex, guests: this.guests, layoutRef: this.kits.venue?.layout, beamI: 1 }; }
  async setEvent(id, { instant = false, force = false } = {}) {
    const ev = EVENTS.find(e => e.id === id) || EVENTS[0];
    if (this.ev && this.ev.id === ev.id && !force) return;
    if (force) this.ev = null;
    const prev = this.ev; this.ev = ev; this.emit('event', ev);
    // the camera swings around the subject while the table re-sets itself
    if (prev && !instant && !this.rm) { this.spin = this.spin || { v: 0 }; gsap.killTweensOf(this.spin); this.tween('fromTo', this.spin, { v: 0 }, { v: 1, duration: 3.4, ease: 'power2.inOut', onComplete: () => { this.spin.v = 0; } }); }
    const D = instant ? 0.001 : this.dur(1);
    // look
    this.applyLook(ev, D * 2.2);
    this.wipeFloor(ev.floor, prev && !instant ? 2.2 : 0);
    // table shape + top
    const s0 = { ...this.table.shape };
    if (instant || !prev) this.table.setShape(ev.table);
    else this.tween('to', s0, { a: ev.table.a, b: ev.table.b, n: ev.table.n, duration: this.dur(1.8), delay: 0.5, ease: 'power3.inOut', onUpdate: () => this.table.setShape(s0) });
    this.table.top.material = this.tableWood(ev.tableWood || '#6b4a33');
    this.transitionCloth(prev, ev, instant);
    // rebuild kits: old ones exit along orbits, new ones enter with their own moves
    const old = this.kits; this.kits = {}; clearTimeout(this._kitTimer);
    // the opening scene only needs the first chapters; the rest is built in the background (see queueKits)
    const lazy = instant && !prev;
    ORDER.forEach((cat, i) => {
      if (lazy && i >= EAGER_KITS) return;
      const k = this.buildKit(cat, i, ev, instant);
      const o = old[cat]; if (o) {
        this.retiring.push(o);
        this.tween('to', o, { exit: 1, duration: instant ? 0.001 : this.dur(1.1), delay: instant ? 0 : i * 0.05, ease: 'power2.in', onComplete: () => { o.layout?.dispose?.(); o.dispose(); this.retiring = this.retiring.filter(x => x !== o); } });
      }
    });
    if (lazy) this.queueKits(ev);
    if (ev.confetti && this.rev.decoration > 0) this.burstConfetti();
  }
  buildKit(cat, i, ev, instant) {
    const k = BUILDERS[cat](this.ctx(ev)); this.kits[cat] = k; this.root.add(k.group);
    if (cat === 'venue') this.layout = k.layout;
    k.cap = instant ? 1 : 0; k.reveal = this.rev[cat] * k.cap; k.update(0);
    if (!instant) this.tween('to', k, { cap: 1, duration: this.rev[cat] > 0 ? this.dur(1.9) : 0.001, delay: this.rev[cat] > 0 ? 0.55 + i * 0.12 : 0, ease: 'power1.inOut' });
    return k;
  }
  // build the remaining kits one at a time so the first frame is not held back by scenery nobody sees yet
  queueKits(ev) {
    const pump = () => {
      if (this.ev !== ev || this.disposed) return;
      const i = ORDER.findIndex(c => !this.kits[c]); if (i < 0) return;
      this.buildKit(ORDER[i], i, ev, true);
      this._kitTimer = setTimeout(pump, 60);
    };
    this._kitTimer = setTimeout(pump, 600);
  }
  // a chapter was requested before its kits were built: build them now, in order (venue before planning)
  flushKits(ch) {
    for (let i = 0; i <= ch; i++) if (!this.kits[ORDER[i]] && this.ev) this.buildKit(ORDER[i], i, this.ev, true);
  }
  tableWood(tone) { // real plank scale on the table top (UVs span the whole top)
    this._woods ||= {}; if (this._woods[tone]) return this._woods[tone];
    const m = mat.wood(tone).clone(); const ext = 2.2;
    m.map = m.map.clone(); m.map.repeat.set(ext * 1.4, ext * 1.4); m.map.needsUpdate = true; m.normalMap = m.normalMap.clone(); m.normalMap.repeat.set(ext * 1.4, ext * 1.4); m.normalMap.needsUpdate = true;
    return (this._woods[tone] = m);
  }
  planStats() { const l = this.layout; return l ? { tables: l.count + (this.ev.seats ? 1 : 0), seats: l.seats } : null; }
  transitionCloth(prev, ev, instant) {
    const A = this.table.clothA, B = this.table.clothB; const kind = ev.cloth.kind;
    const matFor = (c) => c.kind === 'velvet' ? mat.velvet(c.color) : c.kind === 'felt' ? mat.felt(c.color) : mat.linen(c.color);
    const decoOn = this.rev.decoration;
    if (!prev || instant || decoOn === 0) {
      if (kind !== 'none') A.setMaterial(matFor(ev.cloth), kind); A.drop = ev.cloth.drop || 0.7; A.setShape(ev.table);
      this.clothEnabled = kind !== 'none'; this.syncCloth(); return;
    }
    const dir = Math.random() * Math.PI * 2;
    if (kind === 'none') { // pull the cloth back, revealing wood
      this.clothEnabled = false; A.setDirection(dir);
      this.tween('to', A, { skirtReveal: 0, duration: this.dur(0.6), onUpdate: () => A.setSkirt(A.skirtReveal) });
      const f = { v: 2.6 }; this.tween('to', f, { v: -2.6, duration: this.dur(1.8), delay: 0.3, ease: 'power2.inOut', onUpdate: () => A.setFront(f.v) });
      return;
    }
    const wasNone = prev.cloth.kind === 'none';
    B.setMaterial(matFor(ev.cloth), kind); B.setShape(ev.table); B.setDirection(dir); B.setFront(-2.6); B.drop = ev.cloth.drop; B.setSkirt(0);
    this.clothEnabled = true; this.clothBusy = true;
    this.tween('to', A, { skirtReveal: 0, duration: this.dur(0.5), onUpdate: () => A.setSkirt(A.skirtReveal) });
    const f = { v: -2.6 };
    this.tween('to', f, { v: 2.6, duration: this.dur(2.1), delay: 0.5, ease: 'power2.inOut', onUpdate: () => B.setFront(f.v), onComplete: () => {
      A.setMaterial(B.base, kind); A.setDirection(0); A.drop = ev.cloth.drop; A.setShape(this.table.shape); A.setFront(2.6); B.setFront(-2.6);
      this.clothBusy = false;
      this.tween('fromTo', A, { skirtReveal: 0 }, { skirtReveal: this.rev.decoration, duration: this.dur(0.8), onUpdate: () => A.setSkirt(A.skirtReveal) });
    } });
  }
  syncCloth() { // cloth follows the decoration chapter
    if (this.clothBusy) return; const A = this.table.clothA; const r = this.clothEnabled ? this.rev.decoration : 0;
    A.setDirection(0.0);
    const lay = Math.min(1, r / 0.45); A.setFront(-2.6 + 5.2 * (1 - Math.pow(1 - lay, 2)));
    A.setSkirt(Math.max(0, Math.min(1, (r - 0.3) / 0.35)));
    this.table.clothB.setFront(-2.6);
  }
  applyLook(ev, d) {
    const st = this.stage, D = this.dur(d);
    this.assets.env(ev.env).then(tex => { if (this.disposed || !tex) return; const s = { i: this.scene.environmentIntensity ?? 1 };
      this.tween('to', s, { i: 0.05, duration: D * 0.4, onUpdate: () => this.scene.environmentIntensity = s.i, onComplete: () => { this.scene.environment = tex; this.tween('to', s, { i: ev.envI, duration: D * 0.6, onUpdate: () => this.scene.environmentIntensity = s.i }); } }); });
    const tc = (obj, hex) => { const c = new THREE.Color(hex); this.tween('to', obj, { r: c.r, g: c.g, b: c.b, duration: D }); };
    tc(st.key.color, ev.key); tc(st.scene.background, ev.bg); tc(st.scene.fog.color, ev.bg);
    this.look = { keyI: ev.keyI, candle: ev.candle, exposure: ev.exposure };
    this.tween('to', st.renderer, { toneMappingExposure: ev.exposure, duration: D });
    const gobo = ev.gobo === 'leaves' ? T.goboLeaves() : ev.gobo === 'window' ? T.goboWindow() : null;
    setTimeout(() => { st.key.map = gobo; }, D * 500);
    this.lightForChapter(D);
  }
  lightForChapter(D = 1.5) {
    if (!this.ev) return; const st = this.stage; const wide = this.chapter >= 4; const ev = this.ev;
    const dark = ev.id === 'concert' || ev.id === 'gala';
    this.tween('to', st.key, { intensity: this.look.keyI * (wide ? 0.55 : 1), duration: D });
    this.tween('to', st.sun, { intensity: wide ? (dark ? 0.25 : ev.id === 'outdoor' ? 2.2 : 1.1) : 0, duration: D });
    st.sun.color.set(ev.id === 'outdoor' ? '#ffd7a8' : '#fff1e2');
    this.tween('to', st.fill, { intensity: wide ? (dark ? 0.12 : 0.35) : 0.15, duration: D });
  }

  // ------------------------------------------------------------ chapters
  goTo(ch, { fast = false } = {}) {
    ch = Math.max(0, Math.min(ORDER.length - 1, ch));
    if (ch === this.chapter) return; const prev = this.chapter; this.chapter = ch;
    this.flushKits(ch);
    const forward = ch > prev;
    ORDER.forEach((cat, i) => {
      const target = i <= ch ? 1 : 0; const k = this.kits[cat]; const cur = this.rev[cat];
      if (cur === target) return;
      const steps = forward ? i - Math.max(prev, -1) - 1 : prev - i;
      const delay = fast ? 0 : Math.min(0.9, Math.max(0, steps) * (forward ? 0.3 : 0.08));
      const dur = this.dur(fast ? 0.6 : target ? (cat === 'furniture' ? 1.9 : cat === 'venue' ? 2.0 : 1.6) : 0.8);
      gsap.killTweensOf(this.rev, cat);
      this.tween('to', this.rev, { [cat]: target, duration: dur, delay, ease: target ? 'power1.inOut' : 'power2.in' });
      if (cat === 'decoration' && target && this.ev?.confetti) setTimeout(() => this.burstConfetti(), (delay + dur * 0.4) * 1000);
      if (cat === 'photo' && target) setTimeout(() => this.flash(), (delay + dur * 0.9) * 1000);
    });
    this.backstage ||= { v: 0 }; this.tween('to', this.backstage, { v: ch >= 4 ? 1 : 0, duration: this.dur(1.8), delay: ch >= 4 ? 0.2 : 0, ease: 'power2.inOut' });
    this.emit('chapter', ch, CATEGORIES[ch]);
    this.moveCamera(fast ? 1.2 : 1.8);
    this.lightForChapter(this.dur(2));
  }
  burstConfetti() { const k = this.kits.decoration; if (!k?.confetti) return; const o = { p: 0 }; this.tween('to', o, { p: 1, duration: this.dur(2.4), ease: 'power1.out', onUpdate: () => k.confetti.userData.set(o.p, this.time) }); }
  flash() { const g = this.stage.grade.uniforms.uFlash; const k = this.kits.photo; if (this.rm) return;
    this.tween('fromTo', g, { value: 0.0 }, { value: 0.28, duration: 0.06, yoyo: true, repeat: 1, ease: 'power1.out' });
    k?.cams?.forEach(c => { this.tween('fromTo', c.userData.flashM, { emissiveIntensity: 0 }, { emissiveIntensity: 30, duration: 0.05, yoyo: true, repeat: 1 }); });
  }

  // ------------------------------------------------------------ camera
  shot(ch) {
    const ev = this.ev || EVENTS[0]; const ext = Math.max(ev.table.a, ev.table.b * 1.6, 0.95);
    const m = this.mobile; const asp = this.stage.size.w / this.stage.size.h; const portrait = asp < 0.9;
    const k = portrait ? 1.65 : 1;
    const S = [
      // three-quarter views (about 40° above the table) so chairs, tableware and centrepieces read as objects with
      // depth instead of a flat plan; the phone layout below keeps its overhead framing to fit the table footprint
      { p: [4.6 * k, 7.0 * k, 9.2 * k], t: [0.9, 0.3, 0.1], o: [0.17, 0] },                 // delivery
      this.threeQuarter((6.6 + ext * 2.2) * k, 0.05, 0.2),                                    // furniture
      this.threeQuarter((5.4 + ext * 1.9) * k, 0.02, 0.2),                                    // decoration
      this.threeQuarter((4.4 + ext * 1.7) * k, 0.1, 0.2),                                     // catering
      { p: [6.2, 6.6, 9.6], t: [0, 0.6, -3.0], o: [0.12, 0] },                               // stage
      { p: [0.6, 2.3, 7.4], t: [0, 3.0, -5.6], o: [0.1, 0.02] },                             // sound & light
      { p: [-1.2, 1.8, 0.6], t: [0, 2.3, -7.1], o: [0.12, 0] },                              // screens
      { p: [4.0, 1.95, 4.5], t: [0.6, 0.95, 0.6], o: [0.1, 0] },                             // photo
      { p: [-11, 14.5, 17], t: [0, 0, -1.2], o: [0.1, 0] },                                  // venue
      { p: [0, 41, 3.0], t: [0, 0, -0.6], o: [0.12, 0] },                                    // planning
    ];
    const s = S[Math.max(0, ch)];
    if (portrait && ch <= 3) { // overhead on a phone: fit the real table footprint, long tables run vertically
      const A = Math.max(ev.table.a, ev.table.b), B = Math.min(ev.table.a, ev.table.b); const tf = Math.tan(this.camera.fov * Math.PI / 360) * 2;
      const zoom = [0.62, 1, 1.12, 1.0][ch];
      const h = Math.max((2 * B + 1.9) / (tf * asp), (2 * A + 1.9) / (tf * 0.6)) / zoom * (ch === 0 ? 1.25 : 1);
      const long = ev.table.a > ev.table.b * 1.3;
      return { p: long ? [h * 0.12, h, 0.001] : [0, h, h * 0.12], t: [0, TABLE_H, 0], o: [0, ch <= 1 ? 0.17 : 0.03] };
    }
    if (portrait) { // stack: copy on top, subject lower; pull wide shots back
      const p = s.p.map((v, i) => ch >= 4 ? (i === 1 ? v * 1.25 : v * 1.45) : v);
      return { p, t: s.t, o: [0, ch >= 4 ? 0.1 : 0.17] };
    }
    if (document.documentElement.dir === 'rtl') return { ...s, p: [-s.p[0], s.p[1], s.p[2]], t: [-s.t[0], s.t[1], s.t[2]], o: [-s.o[0], s.o[1]] };
    return s;
  }
  // camera on a sphere of radius `dist` around the table, ~40° up and a little to the side
  threeQuarter(dist, tz, ox) { dist *= 1.1; return { p: [dist * 0.3, dist * 0.6, dist * 0.74], t: [0, TABLE_H, tz], o: [ox, 0] }; }
  moveCamera(d = 2.6) {
    const s = this.shot(this.chapter); const c = this.camState;
    this.tween('to', c, { px: s.p[0], py: s.p[1], pz: s.p[2], tx: s.t[0], ty: s.t[1], tz: s.t[2], ox: s.o[0], oy: s.o[1], duration: this.dur(d), ease: 'power3.inOut', overwrite: true });
  }
  focus(cat) { // gentle push towards a hovered/selected category
    const k = this.kits[cat]; this.focusCat = cat; this.focusPoint = k?.anchor?.clone() || null;
  }

  // ------------------------------------------------------------ planner
  setGuests(n) {
    this.guests = n; const k = this.kits.venue; if (!k) return;
    const old = k.layout; const lay = buildLayout(this.ctx(this.ev), n);
    k.group.add(lay.group); k.layout = lay; this.layout = lay;
    k.onUpdate = (r) => lay.update(Math.max(0, Math.min(1, (r - 0.3) / 0.7)));
    const o = { p: 1 }; this.tween('to', o, { p: 0, duration: this.dur(0.7), onUpdate: () => old.update(o.p), onComplete: () => old.dispose() });
    const q = { p: 0 }; this.tween('to', q, { p: 1, duration: this.dur(1.8), delay: 0.4, ease: 'power1.out', onUpdate: () => lay.update(q.p * (k.reveal > 0.3 ? 1 : 0)) });
    // rebuild the plan drawing for the new layout
    const pk = this.kits.planning; if (pk) { const r = pk.reveal; pk.dispose(); const np = BUILDERS.planning(this.ctx(this.ev)); np.reveal = r; this.kits.planning = np; this.root.add(np.group); }
    return { tables: lay.count + (this.ev.seats ? 1 : 0), seats: lay.seats };
  }

  // ------------------------------------------------------------ picking
  pick(ndc) {
    this.raycaster.setFromCamera(ndc, this.camera);
    const groups = ORDER.map(c => this.kits[c]?.group).filter(Boolean);
    groups.push(this.table.group);
    const hits = this.raycaster.intersectObjects(groups, true);
    for (const h of hits) {
      let o = h.object; if (o.isSprite || o.userData.noAO || o.isLine || o.isLineSegments) continue;
      if (!o.visible) continue;
      while (o && !o.userData.category && o !== this.table.group) o = o.parent;
      if (o === this.table.group) return { cat: this.rev.decoration > 0.5 ? 'decoration' : 'furniture', point: h.point };
      if (o && this.rev[o.userData.category] > 0.5) return { cat: o.userData.category, point: h.point };
    }
    return null;
  }
  project(v) { const p = v.clone().project(this.camera); return { x: (p.x * 0.5 + 0.5) * this.stage.size.w, y: (-p.y * 0.5 + 0.5) * this.stage.size.h, behind: p.z > 1 }; }

  // ------------------------------------------------------------ frame
  update(dt) {
    this.time += dt; const t = this.time; const st = this.stage;
    // furniture chapter also brings the table in
    const tIn = Math.min(1, this.rev.furniture / 0.4); const e = 1 - Math.pow(1 - tIn, 3);
    if (Math.abs(e - this.tableIntro) > 1e-4) { this.tableIntro = e; this.applyTableIntro(); }
    this.syncCloth();
    if (this.kits.delivery) this.kits.delivery.backstage = this.backstage?.v || 0;
    for (const cat of ORDER) { const k = this.kits[cat]; if (k) { k.reveal = this.rev[cat] * (k.cap ?? 1); k.update(t); } }
    for (const k of this.retiring) k.update(t);
    // flames + candle light
    let lit = 0; const all = [...ORDER.map(c => this.kits[c]), ...this.retiring];
    for (const k of all) if (k) for (const f of k.flames) { updateFlame(f, t); lit = Math.max(lit, f.userData.flame.lit); }
    st.candle.intensity = (this.look?.candle || 0) * lit * (0.9 + Math.sin(t * 9) * 0.05 + Math.sin(t * 23) * 0.04);
    // wind in the leaf gobo
    if (st.key.map && this.ev?.gobo === 'leaves') { st.key.map.offset.set(Math.sin(t * 0.3) * 0.02, Math.cos(t * 0.23) * 0.015); st.key.map.rotation = Math.sin(t * 0.17) * 0.03; }
    // LED content at ~24fps when visible
    const needScreen = this.rev.screens > 0 || (this.ev?.ware === 'conference' && this.rev.catering > 0) || (this.ev?.ware === 'exhibition' && this.rev.catering > 0);
    if (needScreen && t - this.screen.last > 1 / 24) { this.screen.last = t; this.drawScreen(t); }
    // camera with breathing drift + focus nudge
    const c = this.camState; const drift = this.rm ? 0 : 1;
    const pos = new THREE.Vector3(c.px + Math.sin(t * 0.11) * 0.08 * drift, c.py + Math.sin(t * 0.07) * 0.05 * drift, c.pz + Math.cos(t * 0.09) * 0.08 * drift);
    const tgt = new THREE.Vector3(c.tx, c.ty, c.tz);
    if (!this.rm && !this.mobile) {
      this.par.x += (this.pointer.x - this.par.x) * 0.06; this.par.y += (this.pointer.y - this.par.y) * 0.06;
      const dist = pos.distanceTo(tgt); pos.x += this.par.x * dist * 0.05; pos.y -= this.par.y * dist * 0.025;
    }
    if (this.spin?.v) { // swing: yaw around the target and a gentle rise, returning to the shot
      const a = Math.sin(this.spin.v * Math.PI) * 0.42; const dx = pos.x - tgt.x, dz = pos.z - tgt.z;
      pos.x = tgt.x + dx * Math.cos(a) - dz * Math.sin(a); pos.z = tgt.z + dx * Math.sin(a) + dz * Math.cos(a);
      pos.y += Math.sin(this.spin.v * Math.PI) * 0.6;
    }
    this.camera.position.copy(pos); this.camera.lookAt(tgt);
    if (this.chapter <= 3 && this.chapter >= 0 && !this.rm) this.camera.rotateZ(Math.sin(t * 0.05) * 0.03);
    st.offset.x = c.ox; st.offset.y = c.oy; st.applyOffset();
    st.setFocus(pos.distanceTo(tgt)); // depth of field focuses on what the camera is looking at
    // key light / shadow frustum follows the subject
    st.key.target.position.lerp(tgt.clone().setY(0.5), 0.05);
  }
}
