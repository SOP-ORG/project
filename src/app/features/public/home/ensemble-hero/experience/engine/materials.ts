// @ts-nocheck
/* eslint-disable */
// Physically based material library. Colours follow the brand tokens
// (Wine #4C2030, Silver #C5C9CE, Marble #F5F4F5, Ink #26232B) wherever an object
// carries a brand colour; everything else uses real-world material values.
import * as THREE from 'three';
import * as T from './textures';

export const BRAND = {
  wine: '#4C2030', wineHover: '#3B1724', silver: '#C5C9CE', silverHover: '#D6D9DE',
  marble: '#F5F4F5', ink: '#26232B', muted: '#615C69', divider: '#DBD8DE', selected: '#EEE7EC',
};

const lib = new Map();
const m = (key, fn) => { if (!lib.has(key)) lib.set(key, fn()); return lib.get(key); };
const P = (o) => new THREE.MeshPhysicalMaterial(o);
const S = (o) => new THREE.MeshStandardMaterial(o);
// Real metal is never uniformly smooth: fingerprints, polishing swirls and micro-scratches make the reflection
// vary across the surface. A tiled roughness map (G channel scales `roughness`) gives that without changing the
// overall gloss (map average is ~0.82, so the base roughness is divided by it).
const RMAP = 0.82;
let microMap = null;
const micro = () => microMap ||= (() => {
  const n = T.fbm(256, { base: 24, octaves: 5, seed: 41 });
  const c = T.canvas(256); const g = c.getContext('2d');
  g.fillStyle = '#e6e6e6'; g.fillRect(0, 0, 256, 256);
  g.globalCompositeOperation = 'multiply'; g.globalAlpha = 0.45; g.drawImage(n, 0, 0);
  g.globalAlpha = 0.5; g.fillStyle = '#c8c8c8';
  for (let i = 0; i < 160; i++) g.fillRect(Math.random() * 256, Math.random() * 256, 12 + Math.random() * 40, 0.7); // fine scratches
  return T.tex(c, { repeat: 3, srgb: false });
})();
// Glaze and glass are never perfectly even either: a very soft, low-contrast roughness map (average ~0.9) breaks up
// the reflections the way real glazing, fingerprints and wash marks do, without dulling the overall gloss.
let softMap = null;
const soft = () => softMap ||= (() => {
  const n = T.fbm(256, { base: 10, octaves: 4, seed: 77 });
  const c = T.canvas(256); const g = c.getContext('2d');
  g.fillStyle = '#f2f2f2'; g.fillRect(0, 0, 256, 256);
  g.globalCompositeOperation = 'multiply'; g.globalAlpha = 0.28; g.drawImage(n, 0, 0);
  return T.tex(c, { repeat: 2, srgb: false });
})();
const SOFT = 0.9;
const METAL = (color, roughness) => S({ color, metalness: 1, roughness: roughness / RMAP, roughnessMap: micro() });

export const mat = {
  porcelain: (tint = '#f6f3ee') => m('porc' + tint, () => P({ color: tint, roughness: 0.3 / SOFT, roughnessMap: soft(), clearcoat: 1, clearcoatRoughness: 0.05, ior: 1.52, specularIntensity: 1, sheen: 0.25, sheenRoughness: 0.5, sheenColor: '#fff8f0', transmission: 0.04, thickness: 0.004, attenuationColor: '#f1e4d3', attenuationDistance: 0.05 })),
  stoneware: (tint) => m('stone' + tint, () => {
    const n = T.fbm(256, { base: 32, octaves: 4, seed: 8 });
    const c = T.canvas(256); const g = c.getContext('2d'); g.fillStyle = tint; g.fillRect(0, 0, 256, 256);
    // glaze speckle
    for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(40,30,25,${Math.random() * 0.5})`; g.fillRect(Math.random() * 256, Math.random() * 256, 1.2, 1.2); }
    g.globalCompositeOperation = 'overlay'; g.globalAlpha = 0.3; g.drawImage(n, 0, 0);
    return P({ map: T.tex(c, { repeat: 2 }), roughness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.2 });
  }),
  gold: () => m('gold', () => METAL('#d9b77a', 0.22)),
  brushedGold: () => m('bgold', () => METAL('#c9a66b', 0.38)),
  silver: () => m('silver', () => METAL('#dfe1e4', 0.16)),
  steel: () => m('steel', () => METAL('#b9bcc0', 0.32)),
  blackMetal: () => m('bmetal', () => S({ color: '#1b1a1d', metalness: 0.8, roughness: 0.42 })),
  aluminium: () => m('alu', () => METAL('#c7cace', 0.3)),
  chrome: () => m('chrome', () => METAL('#ffffff', 0.06)),
  glass: () => m('glass', () => P({ color: '#ffffff', metalness: 0, roughness: 0.04 / SOFT, roughnessMap: soft(), transmission: 1, thickness: 0.006, ior: 1.52, dispersion: 0.15, specularIntensity: 1, envMapIntensity: 1.3, attenuationColor: '#eaf4f0', attenuationDistance: 0.35, side: THREE.DoubleSide, transparent: false })),
  water: () => m('water', () => P({ color: '#eef6f8', roughness: 0.02, transmission: 1, thickness: 0.05, ior: 1.33, attenuationColor: '#dfeff2', attenuationDistance: 0.5 })),
  wine: () => m('wineLiquid', () => P({ color: '#5a0f1f', roughness: 0.05, transmission: 0.7, thickness: 0.05, ior: 1.36, attenuationColor: '#5a0a1a', attenuationDistance: 0.025, clearcoat: 0.3, clearcoatRoughness: 0.02 })),
  champagne: () => m('champ', () => P({ color: '#f3df9e', roughness: 0.05, transmission: 0.85, thickness: 0.04, ior: 1.34, attenuationColor: '#e7c766', attenuationDistance: 0.06 })),
  coffee: () => m('coffee', () => P({ color: '#2a160c', roughness: 0.1, clearcoat: 1 })),
  wax: (c = '#f4efe4') => m('wax' + c, () => P({ color: c, roughness: 0.5, sheen: 0.6, sheenColor: '#fff6e0', transmission: 0.15, thickness: 0.02, emissive: '#ffb45a', emissiveIntensity: 0.0 })),
  linen: (c) => m('linen' + c, () => P({ color: '#ffffff', map: T.fabricColor(c, 'linen'), normalMap: T.clothNormal('linen'), normalScale: new THREE.Vector2(0.35, 0.35), roughness: 0.86, sheen: 0.7, sheenRoughness: 0.6, sheenColor: '#ffffff' })),
  velvet: (c) => m('velvet' + c, () => P({ color: '#ffffff', map: T.fabricColor(c, 'velvet'), normalMap: T.clothNormal('velvet'), normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.95, sheen: 1, sheenRoughness: 0.35, sheenColor: new THREE.Color(c).lerp(new THREE.Color('#ffd9e2'), 0.55) })),
  felt: (c) => m('felt' + c, () => P({ color: '#ffffff', map: T.fabricColor(c, 'felt'), normalMap: T.clothNormal('felt'), normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.95, sheen: 0.5, sheenRoughness: 0.8, sheenColor: '#cfd3da' })),
  fabric: (c) => m('fab' + c, () => P({ color: c, roughness: 0.9, sheen: 0.8, sheenRoughness: 0.5, sheenColor: new THREE.Color(c).lerp(new THREE.Color('#fff'), 0.4), normalMap: T.clothNormal('felt'), normalScale: new THREE.Vector2(0.4, 0.4) })),
  leather: (c = '#2b2326') => m('leather' + c, () => P({ color: c, roughness: 0.55, clearcoat: 0.3, clearcoatRoughness: 0.5, normalMap: T.clothNormal('velvet'), normalScale: new THREE.Vector2(0.25, 0.25) })),
  paper: (c = '#fbfaf6') => m('paper' + c, () => S({ color: c, roughness: 0.92 })),
  printed: (map) => P({ map, roughness: 0.85, sheen: 0.2 }),
  wood: (tone) => m('wood' + tone, () => { const w = T.woodSet(tone); return P({ map: w.map, normalMap: w.normalMap, normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.55, clearcoat: 0.35, clearcoatRoughness: 0.35 }); }),
  plastic: (c) => m('plastic' + c, () => P({ color: c, roughness: 0.4, clearcoat: 0.4 })),
  matteBlack: () => m('mblack', () => S({ color: '#141316', roughness: 0.7 })),
  rubber: () => m('rubber', () => S({ color: '#0d0d0f', roughness: 0.9 })),
  latex: (c) => m('latex' + c, () => P({ color: c, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.25, sheen: 0.4, sheenColor: '#ffffff' })),
  satin: (c) => m('satin' + c, () => P({ color: c, roughness: 0.38, sheen: 1, sheenRoughness: 0.25, sheenColor: new THREE.Color(c).lerp(new THREE.Color('#fff'), 0.5), clearcoat: 0.2 })),
  buttercream: (c = '#f6efe6') => m('cream' + c, () => P({ color: c, roughness: 0.62, sheen: 0.5, sheenColor: '#ffffff', normalMap: T.clothNormal('felt'), normalScale: new THREE.Vector2(0.3, 0.3) })),
  berry: (c = '#7b0f22') => m('berry' + c, () => P({ color: c, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.1 })),
  bread: () => m('bread', () => { const n = T.fbm(256, { base: 16, octaves: 5, seed: 17 }); return P({ color: '#b5793d', roughness: 0.75, normalMap: T.tex(T.heightToNormal(n, 4), { srgb: false }), sheen: 0.3, sheenColor: '#f0c890' }); }),
  leaf: () => m('leaf', () => P({ color: '#4d5e33', roughness: 0.55, side: THREE.DoubleSide, sheen: 0.3, sheenColor: '#b9c98a' })),
  petal: (c) => m('petal' + c, () => P({ color: c, roughness: 0.55, side: THREE.DoubleSide, sheen: 1, sheenColor: '#ffffff', transmission: 0.15, thickness: 0.002 })),
  emissive: (c, i = 1) => m('em' + c + i, () => S({ color: '#000', emissive: c, emissiveIntensity: i, roughness: 0.4 })),
  screen: (map, i = 1.2) => S({ color: '#000', emissive: '#fff', emissiveMap: map, emissiveIntensity: i, roughness: 0.25, metalness: 0 }),
  slate: () => m('slate', () => { const n = T.fbm(512, { base: 8, octaves: 6, seed: 23 }); return P({ color: '#2a2a2d', roughness: 0.7, normalMap: T.tex(T.heightToNormal(n, 2), { srgb: false }) }); }),
  marbleTop: () => m('marbleTop', () => P({ map: T.marble('#f5f4f5', '#8f8794').map, roughness: 0.15, clearcoat: 0.6 })),
  stageDeck: () => m('deck', () => P({ color: '#151417', roughness: 0.55, clearcoat: 0.25, clearcoatRoughness: 0.4 })),
  grille: () => m('grille', () => S({ color: '#1c1c1f', metalness: 0.6, roughness: 0.5, normalMap: T.grille() })),
};

export function enableShadows(o, cast = true, receive = true) {
  o.traverse(c => { if (c.isMesh) { c.castShadow = cast; c.receiveShadow = receive; } });
  return o;
}
