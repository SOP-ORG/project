// @ts-nocheck
/* eslint-disable */
// Renderer, lights and the photographic post chain (AO, bloom, grade, grain).
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import * as T from './textures';

const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uVig: { value: 0.32 }, uGrain: { value: 0.035 }, uFlash: { value: 0 }, uTint: { value: new THREE.Color(1, 1, 1) }, uAspect: { value: 1 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime, uVig, uGrain, uFlash, uAspect; uniform vec3 uTint; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
    void main(){
      vec2 d = vUv - .5; d.x *= uAspect;
      // tiny lateral chromatic aberration toward the edges, like a real lens
      float ca = dot(d,d)*0.0035;
      vec3 c = vec3(texture2D(tDiffuse, vUv + d*ca).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - d*ca).b);
      c *= uTint;
      float v = smoothstep(1.05, 0.25, length(d)*1.15); c *= mix(1.-uVig, 1., v);
      float g = h(vUv*vec2(1931.,1123.) + fract(uTime*7.13)) - .5; c += g*uGrain*(0.6+0.4*(1.-dot(c,vec3(.33))));
      c = mix(c, vec3(1.), uFlash);
      gl_FragColor = vec4(c, 1.);
    }`,
};


// Depth of field: a gather blur driven by a circle of confusion computed from the depth the AO pass already renders,
// so it costs one extra full-screen pass and no extra scene render. Sample weights use each sample's own CoC so a
// sharp object in focus never smears into the blurred background behind it.
const DofShader = {
  uniforms: { tDiffuse: { value: null }, tDepth: { value: null }, uNear: { value: 0.05 }, uFar: { value: 200 }, uFocus: { value: 4 }, uAperture: { value: 60 }, uMaxBlur: { value: 5 }, uTexel: { value: new THREE.Vector2(1 / 1024, 1 / 768) } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: `#include <packing>
    uniform sampler2D tDiffuse, tDepth; uniform float uNear, uFar, uFocus, uAperture, uMaxBlur; uniform vec2 uTexel; varying vec2 vUv;
    float dist(vec2 uv){ return -perspectiveDepthToViewZ(texture2D(tDepth, uv).x, uNear, uFar); }
    float coc(float z){ return clamp(abs(z - uFocus) / max(z, 0.01) * uAperture, 0., uMaxBlur); }
    void main(){
      float z = dist(vUv); float c = coc(z);
      vec4 base = texture2D(tDiffuse, vUv);
      if (c < 0.5) { gl_FragColor = base; return; }
      vec3 acc = base.rgb; float wsum = 1.;
      for (int i = 1; i <= 28; i++) {
        float r = sqrt(float(i) / 28.) * c; float a = float(i) * 2.39996;
        vec2 uv = vUv + vec2(cos(a), sin(a)) * r * uTexel;
        float cs = coc(dist(uv));
        float w = clamp((cs - r * 0.5) / (r * 0.5 + 0.001), 0., 1.);
        acc += texture2D(tDiffuse, uv).rgb * w; wsum += w;
      }
      gl_FragColor = vec4(acc / wsum, base.a);
    }`,
};

export class Stage {
  constructor(canvas, { quality = 'high' } = {}) {
    this.quality = quality;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', alpha: false, stencil: false });
    r.setPixelRatio(Math.min(window.devicePixelRatio, quality === 'high' ? 2 : quality === 'mid' ? 1.5 : 1));
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.AgXToneMapping; r.toneMappingExposure = 1.0;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#141114');
    this.scene.fog = new THREE.Fog('#141114', 20, 46);
    this.camera = new THREE.PerspectiveCamera(32, 1, 0.05, 200);

    // Key light: a large window (or the sun, or a follow spot) projected through a gobo.
    const key = this.key = new THREE.SpotLight('#fff3e2', 70, 40, 0.55, 0.85, 1.6);
    key.position.set(-5.5, 9.5, 4); key.target.position.set(0, 0.7, 0);
    key.castShadow = true; { const ms = quality === 'low' ? 1024 : quality === 'mid' ? 2048 : 4096; key.shadow.mapSize.set(ms, ms); }
    key.shadow.bias = -0.00008; key.shadow.normalBias = 0.012; key.shadow.radius = 6; key.shadow.camera.near = 4; key.shadow.camera.far = 24;
    key.map = T.goboWindow();
    this.scene.add(key, key.target);
    // Wide area light for establishing shots (no gobo, soft shadows)
    const sun = this.sun = new THREE.DirectionalLight('#ffe9d2', 0.0);
    sun.position.set(-8, 14, 6); sun.castShadow = true; sun.shadow.mapSize.set(quality === 'high' ? 4096 : 2048, quality === 'high' ? 4096 : 2048);
    Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 40 }); sun.shadow.bias = -0.0002; sun.shadow.normalBias = 0.02;
    this.scene.add(sun);
    this.fill = new THREE.HemisphereLight('#f3eef2', '#2a2228', 0.15); this.scene.add(this.fill);
    // candle glow
    this.candle = new THREE.PointLight('#ffae5c', 0, 3.2, 1.6); this.candle.position.set(0, 1.35, 0); this.scene.add(this.candle);

    // multisampled HDR target: without it the post-processing chain leaves every edge (chair backs,
    // plates, cutlery, the table rim) stair-stepped, which is the main thing that reads as "CG"
    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: quality === 'high' ? 4 : 2 });
    this.composer = new EffectComposer(r, target);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    if (quality === 'high') {
      const ao = this.ao = new GTAOPass(this.scene, this.camera, 1, 1);
      ao.updateGtaoMaterial({ radius: 0.18, distanceExponent: 1.2, thickness: 1, scale: 1, samples: 16 });
      ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 });
      ao.blendIntensity = 0.85;
      this.composer.addPass(ao);
      const dof = this.dof = new ShaderPass(DofShader);
      dof.uniforms.tDepth.value = ao.depthTexture;
      dof.uniforms.uNear.value = this.camera.near; dof.uniforms.uFar.value = this.camera.far;
      this.composer.addPass(dof);
      // additive sprites / light beams must not write into the AO depth-normal buffer
      const orig = ao.render.bind(ao);
      ao.render = (...a) => { const hidden = []; this.scene.traverse(o => { if ((o.isSprite || o.userData.noAO) && o.visible) { o.visible = false; hidden.push(o); } }); orig(...a); hidden.forEach(o => o.visible = true); };
    }
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.42, 0.35, 5.5);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.grade = new ShaderPass(GradeShader);
    this.composer.addPass(this.grade);
    this.size = { w: 1, h: 1 }; this.offset = { x: 0, y: 0 };
  }
  resize(w, h) {
    this.size = { w, h };
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h; this.applyOffset();
    this.grade.uniforms.uAspect.value = w / h;
    if (this.dof) { // blur is specified in 1080p pixels so the look is the same at any size or pixel ratio
      const pr = this.renderer.getPixelRatio(), k = (h * pr) / 1080;
      this.dof.uniforms.uTexel.value.set(1 / (w * pr), 1 / (h * pr));
      this.dof.uniforms.uAperture.value = 55 * k; this.dof.uniforms.uMaxBlur.value = 6 * k;
    }
  }
  setFocus(distance) { if (this.dof) this.dof.uniforms.uFocus.value = distance; }
  // shift the optical centre so the subject sits beside the copy, not under it
  applyOffset() {
    const { w, h } = this.size; const c = this.camera;
    if (this.offset.x || this.offset.y) c.setViewOffset(w, h, -this.offset.x * w, -this.offset.y * h, w, h); else c.clearViewOffset();
    c.updateProjectionMatrix();
  }
  render(t) { this.grade.uniforms.uTime.value = t; this.composer.render(); }
  dispose(resources) {
    this.scene.environment = null;
    resources.object(this.scene);
    this.scene.clear();
    for (const pass of this.composer.passes) pass.dispose?.();
    this.composer.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
