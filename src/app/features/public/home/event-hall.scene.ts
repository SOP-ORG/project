import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createHallCameraFlight } from './event-hall.camera';

export interface EventHallScene {
  progress(value: number): void;
  resize(): void;
  dispose(): void;
}

/** An authored architectural model. No external models, textures, keys or idle render loop. */
export function mountEventHall(
  host: HTMLElement,
  onSelect: (route: string) => void,
  onLost: () => void,
): EventHallScene {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#f8f7f8');
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: 'low-power',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.94;
  host.prepend(renderer.domElement);
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 400);
  const flight = createHallCameraFlight();
  const environment = new RoomEnvironment();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const environmentMap = pmrem.fromScene(environment, 0.06);
  scene.environment = environmentMap.texture;
  scene.environmentIntensity = 0.55;
  environment.dispose();
  pmrem.dispose();
  const ambient = new THREE.HemisphereLight('#ffffff', '#b1a5ab', 0.85);
  scene.add(ambient);
  const sun = new THREE.DirectionalLight('#fff4e6', 2.8);
  sun.position.set(-12, 20, 8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(
    window.innerWidth > 760 ? 2048 : 1024,
    window.innerWidth > 760 ? 2048 : 1024,
  );
  Object.assign(sun.shadow.camera, {
    left: -23,
    right: 23,
    top: 20,
    bottom: -20,
    near: 1,
    far: 70,
  });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.025;
  scene.add(sun);
  const fill = new THREE.DirectionalLight('#e8efff', 0.45);
  fill.position.set(14, 10, -10);
  scene.add(fill);
  const generatedTextures: THREE.Texture[] = [];
  const surfaceTexture = (kind: 'linen' | 'stone' | 'grille') => {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const context = c.getContext('2d')!;
    const image = context.createImageData(256, 256);
    let seed = 731;
    for (let y = 0; y < 256; y++)
      for (let x = 0; x < 256; x++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        const noise = seed / 4294967296 - 0.5;
        const index = (y * 256 + x) * 4;
        const value =
          kind === 'linen'
            ? 242 + noise * 9 + (x % 4 === 0 ? -7 : 0) + (y % 4 === 0 ? 4 : 0)
            : kind === 'stone'
              ? 238 + noise * 4 + Math.sin(x * 0.031 + y * 0.019 + Math.sin(y * 0.04)) * 2
              : ((x % 10) - 5) ** 2 + ((y % 10) - 5) ** 2 < 5
                ? 17
                : 65 + noise * 8;
        image.data[index] = image.data[index + 1] = image.data[index + 2] = value;
        image.data[index + 3] = 255;
      }
    context.putImageData(image, 0, 0);
    const texture = new THREE.CanvasTexture(c);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(
      kind === 'linen' ? 7 : kind === 'stone' ? 5 : 2,
      kind === 'linen' ? 7 : kind === 'stone' ? 4 : 2,
    );
    texture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    generatedTextures.push(texture);
    return texture;
  };
  const weave = surfaceTexture('linen'),
    stone = surfaceTexture('stone'),
    grille = surfaceTexture('grille');
  const mats = {
    white: new THREE.MeshStandardMaterial({ color: '#faf9fa', roughness: 0.55 }),
    wine: new THREE.MeshPhysicalMaterial({
      color: '#4c2030',
      roughness: 0.85,
      bumpMap: weave,
      bumpScale: 0.008,
      sheen: 0.22,
      sheenColor: new THREE.Color('#81516a'),
    }),
    linen: new THREE.MeshPhysicalMaterial({
      color: '#fffdf9',
      map: weave,
      bumpMap: weave,
      bumpScale: 0.012,
      roughness: 0.95,
      sheen: 0.35,
      side: THREE.DoubleSide,
    }),
    porcelain: new THREE.MeshPhysicalMaterial({
      color: '#fffefa',
      roughness: 0.18,
      clearcoat: 0.65,
      clearcoatRoughness: 0.15,
    }),
    glass: new THREE.MeshPhysicalMaterial({
      color: '#f8fbff',
      roughness: 0.06,
      metalness: 0,
      transparent: true,
      opacity: 0.38,
      clearcoat: 1,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
    silver: new THREE.MeshStandardMaterial({ color: '#c5c9ce', metalness: 0.9, roughness: 0.23 }),
    floor: new THREE.MeshStandardMaterial({
      color: '#f7f5f3',
      map: stone,
      bumpMap: stone,
      bumpScale: 0.006,
      roughness: 0.55,
    }),
    grille: new THREE.MeshStandardMaterial({ color: '#888888', map: grille, roughness: 0.75 }),
    dark: new THREE.MeshStandardMaterial({ color: '#29262e', roughness: 0.55 }),
    green: new THREE.MeshStandardMaterial({ color: '#667563', roughness: 0.9 }),
    flower: new THREE.MeshStandardMaterial({ color: '#efe4de', roughness: 0.85 }),
    gold: new THREE.MeshStandardMaterial({ color: '#cdbb96', metalness: 0.55, roughness: 0.35 }),
    glow: new THREE.MeshStandardMaterial({
      color: '#fff5dc',
      emissive: '#ffe1a5',
      emissiveIntensity: 0.8,
    }),
  };
  const unitBox = new THREE.BoxGeometry(1, 1, 1),
    cylinder = new THREE.CylinderGeometry(1, 1, 1, 24),
    sphere = new THREE.SphereGeometry(1, 12, 8);
  const torus = new THREE.TorusGeometry(1, 0.07, 5, 24);
  const roundedBox = new RoundedBoxGeometry(1, 1, 1, 3, 0.12);
  const tube = new THREE.CylinderGeometry(1, 1, 1, 10);
  const backShape = new THREE.Shape();
  backShape.moveTo(-0.36, 0);
  backShape.lineTo(0.36, 0);
  backShape.lineTo(0.36, 0.58);
  backShape.quadraticCurveTo(0.36, 0.95, 0, 0.98);
  backShape.quadraticCurveTo(-0.36, 0.95, -0.36, 0.58);
  backShape.closePath();
  const chairBack = new THREE.ExtrudeGeometry(backShape, {
    depth: 0.1,
    bevelEnabled: true,
    bevelThickness: 0.035,
    bevelSize: 0.035,
    bevelSegments: 2,
    curveSegments: 12,
  });
  const plate = new THREE.LatheGeometry(
    [
      [0, 0],
      [0.18, 0.005],
      [0.28, 0.025],
      [0.34, 0.065],
      [0.36, 0.07],
    ].map(([x, y]) => new THREE.Vector2(x, y)),
    32,
  );
  const glass = new THREE.LatheGeometry(
    [
      [0, 0],
      [0.12, 0.008],
      [0.13, 0.025],
      [0.035, 0.045],
      [0.025, 0.3],
      [0.12, 0.35],
      [0.19, 0.49],
      [0.18, 0.62],
    ].map(([x, y]) => new THREE.Vector2(x, y)),
    20,
  );
  const cloth = new THREE.BufferGeometry();
  const vertices: number[] = [],
    uvs: number[] = [],
    indices: number[] = [];
  const rings = [
    [0.001, 1.59],
    [1, 1.59],
    [1.95, 1.585],
    [2.05, 1.5],
    [2.1, 1.15],
    [2.13, 0.8],
  ];
  for (let j = 0; j < rings.length; j++)
    for (let i = 0; i <= 96; i++) {
      const a = (i / 96) * Math.PI * 2;
      const fold =
        j < 3 ? 0 : ((Math.sin(a * 18) * 0.028 + Math.sin(a * 31) * 0.012) * (j - 2)) / 3;
      const r = rings[j][0] + fold;
      vertices.push(
        Math.sin(a) * r,
        rings[j][1] + (j === 5 ? Math.sin(a * 18) * 0.025 : 0),
        Math.cos(a) * r,
      );
      uvs.push(i / 96, j / (rings.length - 1));
      if (j < rings.length - 1 && i < 96) {
        const k = j * 97 + i;
        indices.push(k, k + 97, k + 1, k + 1, k + 97, k + 98);
      }
    }
  cloth.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  cloth.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  cloth.setIndex(indices);
  cloth.computeVertexNormals();
  type Material = THREE.Material;
  const mesh = (
    parent: THREE.Object3D,
    geometry: THREE.BufferGeometry,
    mat: Material,
    x: number,
    y: number,
    z: number,
    sx = 1,
    sy = sx,
    sz = sx,
  ) => {
    const node = new THREE.Mesh(geometry, mat);
    node.position.set(x, y, z);
    node.scale.set(sx, sy, sz);
    node.castShadow = true;
    node.receiveShadow = true;
    parent.add(node);
    return node;
  };
  const box = (
    p: THREE.Object3D,
    m: Material,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) => mesh(p, unitBox, m, x, y, z, w, h, d);
  const round = (
    p: THREE.Object3D,
    m: Material,
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
  ) => mesh(p, cylinder, m, x, y, z, r, h, r);
  const rod = (
    p: THREE.Object3D,
    m: Material,
    from: THREE.Vector3,
    to: THREE.Vector3,
    r = 0.035,
  ) => {
    const delta = to.clone().sub(from);
    const mid = from.clone().add(to).multiplyScalar(0.5);
    const node = mesh(p, tube, m, mid.x, mid.y, mid.z, r, delta.length(), r);
    node.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
    return node;
  };
  const group = (p: THREE.Object3D, x = 0, y = 0, z = 0, route?: string) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    if (route) g.userData['route'] = route;
    p.add(g);
    return g;
  };
  const room = group(scene);
  box(room, mats.floor, 0, -0.28, 0, 32, 0.5, 22);
  box(room, mats.white, 0, 2, -11, 32, 4, 0.3);
  box(room, mats.white, -16, 1, 0, 0.3, 2, 22);
  for (let x = -14; x <= 14; x += 4) {
    box(room, mats.silver, x, 1.5, -10.8, 0.04, 3, 0.06);
    box(room, mats.wine, x, 2.65, -10.65, 2.2, 0.7, 0.08);
  }
  // Floor joints and a central aisle make the scale and layout legible from the first frame.
  for (let x = -14; x < 16; x += 2) box(room, mats.white, x, 0.002, 0, 0.012, 0.01, 22);
  for (let z = -9; z < 11; z += 2) box(room, mats.white, 0, 0.002, z, 32, 0.01, 0.012);
  box(room, mats.wine, 0, 0.02, 2, 3.2, 0.025, 16);
  const entries: {
    node: THREE.Group;
    at: number;
    span: number;
    origin: THREE.Vector3;
    direction: number;
  }[] = [];
  const arrival = (node: THREE.Group, at: number, span = 0.2, direction = 1) => {
    entries.push({ node, at, span, origin: node.position.clone(), direction });
  };
  function chair(p: THREE.Object3D, x: number, z: number, angle: number) {
    const c = group(p, x, 0, z);
    c.rotation.y = angle;
    mesh(c, roundedBox, mats.silver, 0, 0.78, 0, 0.79, 0.09, 0.79);
    mesh(c, roundedBox, mats.wine, 0, 0.9, 0, 0.78, 0.19, 0.78);
    const back = mesh(c, chairBack, mats.wine, 0, 1.02, 0.28);
    back.rotation.x = 0.1;
    for (const dx of [-0.27, 0.27])
      for (const dz of [-0.25, 0.25])
        rod(
          c,
          mats.silver,
          new THREE.Vector3(dx * 1.25, 0.03, dz * 1.3),
          new THREE.Vector3(dx, 0.81, dz),
        );
    for (const dx of [-0.28, 0.28])
      rod(
        c,
        mats.silver,
        new THREE.Vector3(dx, 0.72, 0.27),
        new THREE.Vector3(dx, 1.72, 0.4),
        0.025,
      );
  }
  let index = 0;
  for (const x of [-8, 8])
    for (const z of [-0.8, 6.2]) {
      const table = group(room, x, 0, z, '/products');
      arrival(table, -0.24 + index++ * 0.03, 0.2, x < 0 ? -1 : 1);
      round(table, mats.silver, 0, 0.75, 0, 0.17, 1.5);
      round(table, mats.silver, 0, 0.08, 0, 0.75, 0.1);
      round(table, mats.white, 0, 1.5, 0, 2.05, 0.16);
      mesh(table, cloth, mats.linen, 0, 0, 0);
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        chair(
          table,
          Math.sin(a) * (2.85 + Math.sin(i * 7 + index) * 0.055),
          Math.cos(a) * 2.85,
          a + Math.sin(i * 3 + index) * 0.035,
        );
        const px = Math.sin(a) * 1.5,
          pz = Math.cos(a) * 1.5;
        mesh(table, plate, mats.porcelain, px, 1.6, pz);
        const rim = mesh(table, torus, mats.silver, px, 1.63, pz, 0.3, 0.3, 0.3);
        rim.rotation.x = Math.PI / 2;
        const napkin = mesh(table, roundedBox, mats.wine, px, 1.71, pz, 0.23, 0.065, 0.4);
        napkin.rotation.y = a;
        mesh(table, glass, mats.glass, px + Math.cos(a) * 0.48, 1.6, pz - Math.sin(a) * 0.48);
        for (const side of [-1, 1]) {
          const dx = Math.cos(a) * 0.43 * side,
            dz = -Math.sin(a) * 0.43 * side;
          const cutlery = mesh(
            table,
            roundedBox,
            mats.silver,
            px + dx,
            1.64,
            pz + dz,
            0.045,
            0.025,
            0.45,
          );
          cutlery.rotation.y = a;
        }
      }
    }
  const stage = group(room, 0, 0, -7, '/products');
  arrival(stage, 0.12, 0.16);
  box(stage, mats.dark, 0, 0.4, 0, 9, 0.8, 4);
  box(stage, mats.wine, 0, 0.82, 0, 8.85, 0.05, 3.85);
  for (let x = -4; x <= 4; x += 0.5) box(stage, mats.dark, x, 0.85, 0, 0.012, 0.008, 3.8);
  for (const x of [-6, 6]) {
    const cable = new THREE.CatmullRomCurve3([
      new THREE.Vector3(x, 0.04, 1.8),
      new THREE.Vector3(x * 0.8, 0.04, 1.2),
      new THREE.Vector3(x * 0.6, 0.04, 0.4),
      new THREE.Vector3(x * 0.5, 0.04, -0.4),
    ]);
    mesh(stage, new THREE.TubeGeometry(cable, 18, 0.018, 5, false), mats.dark, 0, 0, 0);
  }
  for (let i = 0; i < 3; i++)
    box(stage, mats.dark, 0, 0.12 + i * 0.1, 2.4 - i * 0.3, 3, 0.24 + i * 0.2, 0.65);
  const screen = group(stage, 0, 0, -1.7);
  for (const x of [-3.7, 3.7]) box(screen, mats.silver, x, 2.5, 0, 0.12, 3.4, 0.12);
  box(screen, mats.dark, 0, 4.3, 0, 8.1, 3.9, 0.22);
  const screenCanvas = document.createElement('canvas');
  screenCanvas.width = 1024;
  screenCanvas.height = 512;
  const ctx = screenCanvas.getContext('2d')!;
  ctx.fillStyle = '#4c2030';
  ctx.fillRect(0, 0, 1024, 512);
  ctx.strokeStyle = '#aa8192';
  ctx.lineWidth = 2;
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.ellipse(780, 240, 190 + i * 42, 120 + i * 30, -0.45, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 88px Arial';
  ctx.fillText('RATTIVA', 65, 255);
  ctx.fillStyle = '#c5c9ce';
  ctx.fillRect(70, 290, 190, 5);
  const texture = new THREE.CanvasTexture(screenCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const display = new THREE.MeshStandardMaterial({
    map: texture,
    emissiveMap: texture,
    emissive: '#ffffff',
    emissiveIntensity: 0.5,
    roughness: 0.4,
  });
  box(screen, display, 0, 4.3, 0.13, 7.8, 3.6, 0.02);
  for (const x of [-6, 6]) {
    const speaker = group(room, x, 0, -6, '/products');
    arrival(speaker, 0.16, 0.16, x < 0 ? -1 : 1);
    for (let i = 0; i < 2; i++) {
      box(speaker, mats.dark, 0, 0.8 + i * 1.5, 0, 1.1, 1.4, 1);
      for (const y of [0.5, 1.1]) {
        const driver = round(speaker, mats.silver, 0, y + i * 1.5, 0.52, 0.31, 0.035);
        driver.rotation.x = Math.PI / 2;
        const cone = round(speaker, mats.dark, 0, y + i * 1.5, 0.55, 0.26, 0.04);
        cone.rotation.x = Math.PI / 2;
      }
      const front = box(speaker, mats.grille, 0, 0.8 + i * 1.5, 0.575, 1.02, 1.32, 0.015);
      front.castShadow = false;
    }
  }
  const rig = group(room, 0, 0, -7.7, '/products');
  arrival(rig, 0.18, 0.16);
  for (const x of [-10.5, 10.5]) {
    for (const dx of [-0.16, 0.16]) box(rig, mats.silver, x + dx, 3.4, 0, 0.06, 6.8, 0.06);
    for (let y = 0.3; y < 6.8; y += 0.45) {
      const brace = box(rig, mats.silver, x, y, 0, 0.39, 0.035, 0.06);
      brace.rotation.z = y % 1 > 0.5 ? 0.6 : -0.6;
    }
  }
  for (const z of [-0.18, 0.18]) box(rig, mats.silver, 0, 6.8, z, 21, 0.08, 0.08);
  for (let x = -9; x <= 9; x += 1.5) {
    const diagonal = box(rig, mats.silver, x, 6.8, 0, 1.55, 0.04, 0.04);
    diagonal.rotation.y = 0.23;
  }
  for (const x of [-8, -4, 0, 4, 8]) {
    box(rig, mats.dark, x, 6.45, 0, 0.45, 0.55, 0.5);
    const lamp = round(rig, mats.glow, x, 6.12, 0, 0.17, 0.05);
    lamp.rotation.z = 0.2;
  }
  for (const z of [-4, 2]) {
    const booth = group(room, -13.3, 0, z, '/services');
    arrival(booth, 0.3 + (z + 4) * 0.008, 0.18, -1);
    box(booth, mats.white, 0, 1.7, -1.25, 3.6, 3.4, 0.12);
    box(booth, mats.white, -1.75, 1.7, 0, 0.12, 3.4, 2.6);
    box(booth, mats.wine, 0, 3.4, -1.2, 3.8, 0.5, 0.22);
    box(booth, mats.white, 0, 0.6, 0.55, 2.6, 1.2, 0.8);
    box(booth, mats.wine, 0, 0.65, 0.97, 2.35, 0.8, 0.03);
    box(booth, mats.silver, 0, 1.25, 0.55, 2.8, 0.1, 0.95);
  }
  const catering = group(room, 13, 0, 3, '/catering');
  arrival(catering, 0.38, 0.17);
  box(catering, mats.white, 0, 0.72, 0, 2.5, 1.44, 7);
  box(catering, mats.silver, 0, 1.48, 0, 2.65, 0.12, 7.2);
  for (const z of [-2.2, 0, 2.2]) {
    box(catering, mats.silver, 0, 1.64, z, 1.5, 0.2, 1.3);
    mesh(catering, roundedBox, mats.silver, 0, 1.83, z, 1.35, 0.32, 1.1);
    box(catering, mats.silver, 0, 1.94, z, 0.5, 0.05, 0.06);
  }
  function flowers(p: THREE.Object3D, x: number, y: number, z: number, scale = 1) {
    const g = group(p, x, y, z);
    g.scale.setScalar(scale);
    round(g, mats.gold, 0, 0.24, 0, 0.22, 0.48);
    const ivoryPetals = new THREE.InstancedMesh(sphere, mats.flower, 42),
      winePetals = new THREE.InstancedMesh(sphere, mats.wine, 21);
    g.add(ivoryPetals, winePetals);
    ivoryPetals.castShadow = winePetals.castShadow = true;
    const petal = new THREE.Object3D();
    let ivoryIndex = 0,
      wineIndex = 0;
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4;
      const px = Math.sin(a) * 0.4,
        pz = Math.cos(a) * 0.4;
      const stem = box(g, mats.green, px, 0.65, pz, 0.035, 0.8, 0.035);
      stem.rotation.z = 0.2 * Math.sin(a);
      for (let j = 0; j < 7; j++) {
        const angle = (j / 6) * Math.PI * 2;
        const radius = j === 6 ? 0 : 0.12;
        petal.position.set(
          px + Math.sin(angle) * radius,
          0.97 + Math.sin(a) * 0.1 + (j === 6 ? 0.035 : 0),
          pz + Math.cos(angle) * radius,
        );
        petal.rotation.set(0.3, angle, 0.2);
        petal.scale.set(j === 6 ? 0.09 : 0.13, 0.065, 0.16);
        petal.updateMatrix();
        if (i % 3) ivoryPetals.setMatrixAt(ivoryIndex++, petal.matrix);
        else winePetals.setMatrixAt(wineIndex++, petal.matrix);
      }
    }
  }
  const decor = group(room, 0, 0, 0, '/services');
  arrival(decor, 0.2, 0.2);
  flowers(decor, -5.3, 0.85, -7, 2);
  flowers(decor, 5.3, 0.85, -7, 2);
  for (const x of [-8, 8]) for (const z of [-0.8, 6.2]) flowers(decor, x, 1.6, z, 0.85);
  const greenery = group(room, 0, 0, 0, '/services');
  arrival(greenery, 0.25, 0.2);
  for (const [x, z] of [
    [-14, -8],
    [14, -8],
    [14, 8],
    [-14, 8],
  ]) {
    round(greenery, mats.white, x, 0.45, z, 0.55, 0.9);
    for (let i = 0; i < 7; i++) {
      const leaf = mesh(
        greenery,
        sphere,
        mats.green,
        x + Math.sin(i * 2) * 0.5,
        1.5 + i * 0.12,
        z + Math.cos(i * 2) * 0.5,
        0.2,
        0.85,
        0.32,
      );
      leaf.rotation.z = Math.sin(i) * 0.6;
    }
  }
  const stageLights: THREE.SpotLight[] = [];
  for (const x of [-5, 5]) {
    const light = new THREE.SpotLight('#ffe8c3', 0, 25, 0.5, 0.8, 1.5);
    light.position.set(x, 6.4, -7);
    light.target.position.set(x * 0.45, 0.9, -5);
    scene.add(light, light.target);
    stageLights.push(light);
  }
  let value = 0,
    disposed = false;
  const update = () => {
    for (const entry of entries) {
      const t = THREE.MathUtils.clamp((value - entry.at) / entry.span, 0, 1);
      const ease = 1 - Math.pow(1 - t, 3);
      entry.node.visible = t > 0;
      entry.node.position.copy(entry.origin);
      // Furniture stays in floor contact; only the overhead lighting rig lowers into place.
      entry.node.position.y +=
        (1 - ease) *
        (entry.node === rig ? 4 : entry.node === decor || entry.node === greenery ? 0.3 : 0);
      entry.node.position.x += (1 - ease) * entry.direction * (entry.node === rig ? 0 : 4.5);
      entry.node.scale.setScalar(1);
    }
    display.emissiveIntensity = 0.2 + Math.max(0, value - 0.45) * 1.3;
    stageLights.forEach(
      (light) => (light.intensity = Math.max(0, Math.min(1, (value - 0.6) / 0.25)) * 22),
    );
    flight(
      camera,
      value,
      host.clientWidth / host.clientHeight < 0.8,
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    );
    renderer.render(scene, camera);
  };
  const resize = () => {
    if (disposed) return;
    const w = host.clientWidth,
      h = host.clientHeight;
    if (!w || !h) return;
    const aspect = w / h;
    camera.aspect = aspect;
    if (aspect < 0.8) camera.setViewOffset(w, h, 0, h * 0.18, w, h);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, aspect < 0.8 ? 1 : 1.5));
    renderer.setSize(w, h);
    update();
  };
  const raycaster = new THREE.Raycaster(),
    pointer = new THREE.Vector2();
  let down: { x: number; y: number } | undefined;
  const pointerDown = (e: PointerEvent) => {
    down = { x: e.clientX, y: e.clientY };
  };
  const pointerUp = (e: PointerEvent) => {
    if (!down || Math.hypot(down.x - e.clientX, down.y - e.clientY) > 6) return;
    down = undefined;
    const r = renderer.domElement.getBoundingClientRect();
    pointer.set(
      ((e.clientX - r.left) / r.width) * 2 - 1,
      (-(e.clientY - r.top) / r.height) * 2 + 1,
    );
    raycaster.setFromCamera(pointer, camera);
    for (const hit of raycaster.intersectObjects(room.children, true)) {
      let node: THREE.Object3D | null = hit.object;
      let visible = true;
      while (node) {
        if (!node.visible) {
          visible = false;
          break;
        }
        node = node.parent;
      }
      if (!visible) continue;
      node = hit.object;
      while (node) {
        if (node.userData['route']) {
          onSelect(node.userData['route']);
          return;
        }
        node = node.parent;
      }
    }
  };
  const lost = (e: Event) => {
    e.preventDefault();
    onLost();
  };
  renderer.domElement.addEventListener('pointerdown', pointerDown);
  renderer.domElement.addEventListener('pointerup', pointerUp);
  renderer.domElement.addEventListener('webglcontextlost', lost);
  resize();
  return {
    progress(p) {
      if (!disposed) {
        value = THREE.MathUtils.clamp(p, 0, 1);
        update();
      }
    },
    resize,
    dispose() {
      if (disposed) return;
      disposed = true;
      renderer.domElement.removeEventListener('pointerdown', pointerDown);
      renderer.domElement.removeEventListener('pointerup', pointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', lost);
      const geometries = new Set<THREE.BufferGeometry>(),
        materials = new Set<THREE.Material>();
      scene.traverse((o) => {
        if (o instanceof THREE.InstancedMesh) o.dispose();
        if (o instanceof THREE.Mesh) {
          geometries.add(o.geometry);
          for (const m of Array.isArray(o.material) ? o.material : [o.material]) materials.add(m);
        }
      });
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      texture.dispose();
      generatedTextures.forEach((texture) => texture.dispose());
      environmentMap.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
}
