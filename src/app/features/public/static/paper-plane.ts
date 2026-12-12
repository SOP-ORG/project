/* محرك «الطائرة الورقية»: طيّ حقيقي للورقة بـ WebGL2 ثم طيرانها مع أثر منقّط.
   منقول إلى TypeScript من مكوّن Paper Plane (MouseUI، mouseui.21st.dev). */
/* ── tiny vector + matrix kit ──────────────────────────────────────────── */

type V3 = number[];
type M4 = Float32Array;

function rotAbout(p: V3, a: V3, u: V3, th: number): V3 {
  const vx = p[0] - a[0],
    vy = p[1] - a[1],
    vz = p[2] - a[2];
  const c = Math.cos(th),
    s = Math.sin(th);
  const cx = u[1] * vz - u[2] * vy,
    cy = u[2] * vx - u[0] * vz,
    cz = u[0] * vy - u[1] * vx;
  const d = (u[0] * vx + u[1] * vy + u[2] * vz) * (1 - c);
  return [a[0] + vx * c + cx * s + u[0] * d, a[1] + vy * c + cy * s + u[1] * d, a[2] + vz * c + cz * s + u[2] * d];
}

function m4(): M4 {
  const m = new Float32Array(16);
  m[0] = m[5] = m[10] = m[15] = 1;
  return m;
}
function mul(a: M4, b: M4): M4 {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
      o[c * 4 + r] = s;
    }
  return o;
}
function tr(x: number, y: number, z: number): M4 {
  const m = m4();
  m[12] = x;
  m[13] = y;
  m[14] = z;
  return m;
}
function rx(t: number): M4 {
  const m = m4(),
    c = Math.cos(t),
    s = Math.sin(t);
  m[5] = c;
  m[6] = s;
  m[9] = -s;
  m[10] = c;
  return m;
}
function ry(t: number): M4 {
  const m = m4(),
    c = Math.cos(t),
    s = Math.sin(t);
  m[0] = c;
  m[2] = -s;
  m[8] = s;
  m[10] = c;
  return m;
}
function rz(t: number): M4 {
  const m = m4(),
    c = Math.cos(t),
    s = Math.sin(t);
  m[0] = c;
  m[1] = s;
  m[4] = -s;
  m[5] = c;
  return m;
}
function sc(k: number): M4 {
  const m = m4();
  m[0] = m[5] = m[10] = k;
  return m;
}
function persp(fov: number, asp: number, n: number, f: number): M4 {
  const m = new Float32Array(16);
  const t = 1 / Math.tan(fov / 2);
  m[0] = t / asp;
  m[5] = t;
  m[10] = (f + n) / (n - f);
  m[11] = -1;
  m[14] = (2 * f * n) / (n - f);
  return m;
}
function xf(m: M4, p: V3): V3 {
  const x = p[0],
    y = p[1],
    z = p[2];
  const w = m[3] * x + m[7] * y + m[11] * z + m[15];
  return [(m[0] * x + m[4] * y + m[8] * z + m[12]) / w, (m[1] * x + m[5] * y + m[9] * z + m[13]) / w, (m[2] * x + m[6] * y + m[10] * z + m[14]) / w];
}

/* ── the fold model ────────────────────────────────────────────────────── */

type Vert = { u: number; v: number; st: V3[] };
type Rot = { side: (p: V3) => boolean; axisA: V3; axisU: V3; th: number; lift: number; dist: (p: V3) => number };
type Stage = { rots: Rot[] };

function buildPlane(W: number, H: number) {
  const hw = W / 2,
    hh = H / 2;
  const verts = [] as Vert[];
  let tris = [] as number[][];
  const GX = 4,
    GY = 5;
  for (let j = 0; j <= GY; j++)
    for (let i = 0; i <= GX; i++) {
      const x = -hw + (W * i) / GX,
        y = -hh + (H * j) / GY;
      verts.push({ u: i / GX, v: j / GY, st: [[x, y, 0]] });
    }
  for (let j = 0; j < GY; j++)
    for (let i = 0; i < GX; i++) {
      const a = j * (GX + 1) + i,
        b = a + 1,
        c = a + GX + 2,
        d = a + GX + 1;
      tris.push([a, b, c], [a, c, d]);
    }

  let edgeCache = {} as Record<string, number>;

  /** split every triangle by a 2D line evaluated on stage `ls` positions */
  const split = (ls: number, a: number[], d: number[]) => {
    edgeCache = {};
    const sd = (i: number) => {
      const p = verts[i].st[ls];
      return d[0] * (p[1] - a[1]) - d[1] * (p[0] - a[0]);
    };
    const mid = (i: number, j: number) => {
      const key = i < j ? i + "-" + j : j + "-" + i;
      const hit = edgeCache[key];
      if (hit !== undefined) return hit;
      const si = sd(i),
        sj = sd(j);
      const t = si / (si - sj);
      const A = verts[i],
        B = verts[j];
      const st = A.st.map((p, k) => [p[0] + (B.st[k][0] - p[0]) * t, p[1] + (B.st[k][1] - p[1]) * t, p[2] + (B.st[k][2] - p[2]) * t]);
      verts.push({ u: A.u + (B.u - A.u) * t, v: A.v + (B.v - A.v) * t, st });
      edgeCache[key] = verts.length - 1;
      return verts.length - 1;
    };
    const out = [] as number[][];
    const eps = 0.01;
    for (const t of tris) {
      const s = t.map(sd);
      if (s.every((x) => x >= -eps) || s.every((x) => x <= eps)) {
        out.push(t);
        continue;
      }
      const pos = [] as number[],
        neg = [] as number[];
      for (let k = 0; k < 3; k++) {
        const i = t[k],
          j = t[(k + 1) % 3];
        const si = s[k],
          sj = s[(k + 1) % 3];
        if (si >= -eps) pos.push(i);
        if (si <= eps) neg.push(i);
        if ((si > eps && sj < -eps) || (si < -eps && sj > eps)) {
          const m = mid(i, j);
          pos.push(m);
          neg.push(m);
        }
      }
      for (const poly of [pos, neg]) for (let k = 1; k < poly.length - 1; k++) out.push([poly[0], poly[k], poly[k + 1]]);
    }
    tris = out;
  };

  const sideFn = (ls: number, a: number[], d: number[], probe: number[]) => {
    const sgn = Math.sign(d[0] * (probe[1] - a[1]) - d[1] * (probe[0] - a[0]));
    return {
      side: (p: V3) => sgn * (d[0] * (p[1] - a[1]) - d[1] * (p[0] - a[0])) > 0.01,
      dist: (p: V3) => Math.abs(d[0] * (p[1] - a[1]) - d[1] * (p[0] - a[0])),
      ls,
    };
  };

  const norm = (x: number, y: number) => {
    const l = Math.hypot(x, y);
    return [x / l, y / l];
  };

  const stages = [] as Stage[];
  const sideStage = [] as number[][];

  /* rotation sign so the moving side swings toward the viewer (+z) */
  const signFor = (a: V3, u: V3, probe: V3, wantUp: boolean) => {
    const r = rotAbout(probe, a, u, Math.PI / 2);
    return (r[2] > probe[2]) === wantUp ? 1 : -1;
  };

  const addStage = (defs: { ls: number; a: number[]; d: number[]; probe: number[]; th: number; lift: number; axis?: (st: number) => { A: V3; U: V3 }; up: boolean }[]) => {
    const k = stages.length; // new stage index k+1 built from st[k]
    for (const df of defs) split(df.ls, df.a, df.d);
    const rots = [] as Rot[];
    const lsList = [] as number[];
    for (const df of defs) {
      const sf = sideFn(df.ls, df.a, df.d, df.probe);
      const ax = df.axis ? df.axis(k) : { A: [df.a[0], df.a[1], 0], U: [df.d[0], df.d[1], 0] };
      const probe3: V3 = [df.probe[0], df.probe[1], 0];
      const sgn = signFor(ax.A, ax.U, df.axis ? rotAbout(probe3, [0, 0, 0], [0, 1, 0], 0) : probe3, df.up);
      rots.push({ side: sf.side, dist: sf.dist, axisA: ax.A, axisU: ax.U, th: df.th * sgn, lift: df.lift });
      lsList.push(df.ls);
    }
    stages.push({ rots });
    sideStage.push(lsList);
    for (const vt of verts) {
      const prev = vt.st[k];
      let next = prev;
      for (let r = 0; r < rots.length; r++) {
        const R = rots[r];
        const sp = vt.st[lsList[r]];
        if (R.side(sp)) {
          next = rotAbout(prev, R.axisA, R.axisU, R.th);
          if (R.lift) next = [next[0], next[1], next[2] + R.lift * Math.min(1, R.dist(sp) / 18)];
          break;
        }
      }
      vt.st[k + 1] = next;
    }
  };

  /* 1 · top corners to the centre line */
  const L1 = norm(-hw, -hw);
  const R1 = norm(hw, -hw);
  addStage([
    { ls: 0, a: [0, hh], d: L1, probe: [-hw, hh], th: Math.PI, lift: 1.4, up: true },
    { ls: 0, a: [0, hh], d: R1, probe: [hw, hh], th: Math.PI, lift: 1.4, up: true },
  ]);
  /* 2 · the new edges to the centre again */
  const b = Math.tan(Math.PI / 8);
  addStage([
    { ls: 1, a: [0, hh], d: norm(-b, -1), probe: [-hw, -hh * 0.2], th: Math.PI, lift: 3.2, up: true },
    { ls: 1, a: [0, hh], d: norm(b, -1), probe: [hw, -hh * 0.2], th: Math.PI, lift: 3.2, up: true },
  ]);
  /* 3 · fold in half: both halves rise into a V around the keel */
  const keel = (80 * Math.PI) / 180;
  addStage([
    { ls: 2, a: [0, 0], d: [0, 1], probe: [-hw, 0], th: keel, lift: 0, up: true },
    { ls: 2, a: [0, 0], d: [0, -1], probe: [hw, 0], th: keel, lift: 0, up: true },
  ]);
  /* 4 · wings back out to level */
  const dk = Math.max(14, W * 0.1);
  const s3 = stages[2];
  const hingeL = rotAbout([-dk, 0, 0], s3.rots[0].axisA, s3.rots[0].axisU, s3.rots[0].th);
  const hingeR = rotAbout([dk, 0, 0], s3.rots[1].axisA, s3.rots[1].axisU, s3.rots[1].th);
  const wingTh = keel;
  addStage([
    { ls: 2, a: [-dk, 0], d: [0, 1], probe: [-hw, 0], th: wingTh, lift: 0, axis: () => ({ A: hingeL, U: [0, 1, 0] }), up: false },
    { ls: 2, a: [dk, 0], d: [0, -1], probe: [hw, 0], th: wingTh, lift: 0, axis: () => ({ A: hingeR, U: [0, 1, 0] }), up: false },
  ]);
  /* pick the wing direction that lands level with the hinge */
  for (let r = 0; r < 2; r++) {
    const R = stages[3].rots[r];
    const tip = rotAbout(r === 0 ? [-hw, 0, 0] : [hw, 0, 0], s3.rots[r].axisA, s3.rots[r].axisU, s3.rots[r].th);
    const a1 = rotAbout(tip, R.axisA, R.axisU, R.th);
    const a2 = rotAbout(tip, R.axisA, R.axisU, -R.th);
    if (Math.abs(a2[2] - R.axisA[2]) < Math.abs(a1[2] - R.axisA[2])) {
      R.th = -R.th;
    }
  }
  /* recompute stage 4 with the chosen directions */
  for (const vt of verts) {
    const prev = vt.st[3];
    let next = prev;
    for (let r = 0; r < 2; r++) {
      const R = stages[3].rots[r];
      if (R.side(vt.st[2])) {
        next = rotAbout(prev, R.axisA, R.axisU, R.th);
        break;
      }
    }
    vt.st[4] = next;
  }

  const idx = new Uint16Array(tris.flat());
  const uv = new Float32Array(verts.length * 2);
  verts.forEach((v, i) => {
    uv[i * 2] = v.u;
    uv[i * 2 + 1] = v.v;
  });

  /** positions at stage s (0–4) with progress t into stage s+1 */
  const pose = (s: number, t: number, out: Float32Array) => {
    for (let i = 0; i < verts.length; i++) {
      const vt = verts[i];
      let p = vt.st[s];
      if (s < 4 && t > 0) {
        const st = stages[s];
        const ls = sideStage[s];
        for (let r = 0; r < st.rots.length; r++) {
          const R = st.rots[r];
          const sp = vt.st[ls[r]];
          if (R.side(sp)) {
            p = rotAbout(p, R.axisA, R.axisU, R.th * t);
            if (R.lift) p = [p[0], p[1], p[2] + R.lift * t * Math.min(1, R.dist(sp) / 18)];
            break;
          }
        }
      }
      out[i * 3] = p[0];
      out[i * 3 + 1] = p[1];
      out[i * 3 + 2] = p[2];
    }
    return out;
  };

  return { count: verts.length, idx, uv, pose, nose: [0, hh, 0] as V3 };
}

/* ── letter texture ────────────────────────────────────────────────────── */

function wrap(c: CanvasRenderingContext2D, text: string, maxW: number) {
  const out = [] as string[];
  for (const para of text.split("\n")) {
    let line = "";
    for (const w of para.split(/\s+/)) {
      const t = line ? line + " " + w : w;
      if (c.measureText(t).width > maxW && line) {
        out.push(line);
        line = w;
      } else line = t;
    }
    out.push(line);
  }
  return out;
}

export interface LetterText {
  to: string;
  date: string;
  dear: string;
  stamp: string;
  subject: string;
  message: string;
  name: string;
  email: string;
  rtl: boolean;
}

/** يرسم الرسالة كما كتبها المستخدم، لتظهر على الورقة وهي تنطوي. */
export function drawLetter(
  cv: HTMLCanvasElement,
  W: number,
  H: number,
  dpr: number,
  t: LetterText,
  accent: string,
): boolean {
  cv.width = Math.round(W * dpr);
  cv.height = Math.round(H * dpr);
  const c = cv.getContext('2d');
  if (!c) return false;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.direction = t.rtl ? 'rtl' : 'ltr';
  c.fillStyle = '#fbf8f2';
  c.fillRect(0, 0, W, H);
  c.strokeStyle = '#e6dfe2';
  c.lineWidth = 1;
  for (let y = 32; y < H; y += 32) {
    c.beginPath();
    c.moveTo(0, y);
    c.lineTo(W, y);
    c.stroke();
  }

  const pad = Math.min(36, W * 0.07);
  const start = t.rtl ? W - pad : pad;
  const end = t.rtl ? pad : W - pad;
  const hand = '"Segoe Script", "Bradley Hand", cursive';
  const sans = 'system-ui, "Segoe UI", sans-serif';

  // الطابع في الطرف المقابل للعنوان.
  const sw = 76;
  const sx = t.rtl ? pad : W - pad - sw;
  c.fillStyle = '#fff';
  c.fillRect(sx - 3, pad - 3, sw + 6, 82);
  c.fillStyle = accent;
  c.fillRect(sx, pad, sw, 76);
  c.fillStyle = '#fff';
  c.textAlign = 'center';
  c.font = `700 11px ${sans}`;
  c.fillText(t.stamp, sx + sw / 2, pad + 62);
  c.beginPath();
  c.moveTo(sx + 22, pad + 30);
  c.lineTo(sx + 54, pad + 16);
  c.lineTo(sx + 36, pad + 44);
  c.closePath();
  c.fill();

  c.textAlign = 'start';
  c.fillStyle = '#7d6f76';
  c.font = `500 13px ${sans}`;
  c.fillText(t.to, start, pad + 12);
  c.fillText(t.date, start, pad + 34);

  c.fillStyle = '#2b1d24';
  c.font = `600 28px ${hand}`;
  c.fillText(t.dear, start, pad + 120);
  c.font = `700 17px ${sans}`;
  c.fillText(t.subject, start, pad + 164);
  c.font = `500 19px ${hand}`;
  const lines = wrap(c, t.message, W - pad * 2);
  const room = Math.max(1, Math.floor((H - pad - 80 - (pad + 196)) / 32));
  lines.slice(0, room).forEach((l, i) => c.fillText(l, start, pad + 196 + i * 32));

  c.textAlign = 'end';
  c.font = `600 22px ${hand}`;
  c.fillText(`— ${t.name}`, end, H - pad - 24);
  c.fillStyle = '#7d6f76';
  c.font = `500 13px ${sans}`;
  c.fillText(t.email, end, H - pad);
  return true;
}

/* ── the flight ────────────────────────────────────────────────────────── */

const VS = `#version 300 es
in vec3 p; in vec2 uv; uniform mat4 mv; uniform mat4 pr; out vec2 vUv; out vec3 vP;
void main(){ vUv = uv; vec4 w = mv * vec4(p,1.); vP = w.xyz; gl_Position = pr * w; }`;
const FS = `#version 300 es
precision highp float; in vec2 vUv; in vec3 vP; uniform sampler2D tx; uniform float fade; out vec4 o;
void main(){
  vec3 n = normalize(cross(dFdx(vP), dFdy(vP)));
  vec3 L = normalize(vec3(-.55,.35,.76));
  float d = abs(dot(n, L));
  float sh = .6 + .44 * d + .06 * pow(d, 30.);
  vec3 c = gl_FrontFacing ? texture(tx, vUv).rgb : vec3(.958,.948,.93);
  o = vec4(c * sh, fade);
}`;

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp01 = (t: number) => Math.max(0, Math.min(1, t));

/** يطوي الورقة طائرةً ويطيّرها. side = -1 يعكس الاتجاه (العربية). يعيد دالة إيقاف. */
export function fly(rect: DOMRect, tex: HTMLCanvasElement, onDone: () => void, side = 1): () => void {
  const vw = window.innerWidth,
    vh = window.innerHeight;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const wrapEl = document.createElement("div");
  wrapEl.style.cssText = "position:fixed;inset:0;z-index:2147483000;pointer-events:none";
  const cv = document.createElement("canvas");
  cv.width = Math.round(vw * dpr);
  cv.height = Math.round(vh * dpr);
  cv.style.cssText = "position:absolute;inset:0;width:100%;height:100%";
  const trail = document.createElement("canvas");
  trail.width = cv.width;
  trail.height = cv.height;
  trail.style.cssText = cv.style.cssText;
  wrapEl.appendChild(trail);
  wrapEl.appendChild(cv);
  document.body.appendChild(wrapEl);

  const gl = cv.getContext("webgl2", { antialias: true, premultipliedAlpha: false, alpha: true });
  if (!gl) {
    wrapEl.remove();
    onDone();
    return () => {};
  }
  const sh = (t: number, s: string) => {
    const x = gl.createShader(t)!;
    gl.shaderSource(x, s);
    gl.compileShader(x);
    return x;
  };
  const pg = gl.createProgram()!;
  gl.attachShader(pg, sh(gl.VERTEX_SHADER, VS));
  gl.attachShader(pg, sh(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(pg);
  gl.useProgram(pg);

  const W = rect.width,
    H = rect.height;
  const P = buildPlane(W, H);
  const pos = new Float32Array(P.count * 3);
  const pb = gl.createBuffer();
  const ub = gl.createBuffer();
  const ib = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, ub);
  gl.bufferData(gl.ARRAY_BUFFER, P.uv, gl.STATIC_DRAW);
  const aUv = gl.getAttribLocation(pg, "uv");
  gl.enableVertexAttribArray(aUv);
  gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, pb);
  gl.bufferData(gl.ARRAY_BUFFER, pos, gl.DYNAMIC_DRAW);
  const aP = gl.getAttribLocation(pg, "p");
  gl.enableVertexAttribArray(aP);
  gl.vertexAttribPointer(aP, 3, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, P.idx, gl.STATIC_DRAW);

  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, tex);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

  const fov = (30 * Math.PI) / 180;
  const D = vh / 2 / Math.tan(fov / 2);
  const pr = persp(fov, vw / vh, 20, D * 6);
  const view = tr(0, 0, -D);
  const uMv = gl.getUniformLocation(pg, "mv");
  const uPr = gl.getUniformLocation(pg, "pr");
  const uFade = gl.getUniformLocation(pg, "fade");
  gl.uniformMatrix4fv(uPr, false, pr);
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  gl.viewport(0, 0, cv.width, cv.height);

  const cx0 = rect.left + W / 2 - vw / 2;
  const cy0 = vh / 2 - (rect.top + H / 2);
  const tc = trail.getContext("2d")!;
  const pts = [] as number[][];

  /* timeline (s) */
  const T = { f1: [0.15, 0.75], f2: [0.8, 1.35], f3: [1.4, 1.9], f4: [1.95, 2.35], tilt: [1.2, 2.3], launch: [2.55, 3.75] };
  const span = (r: number[], s: number) => clamp01((s - r[0]) / (r[1] - r[0]));
  const t0 = performance.now();
  let raf = 0;
  let done = false;
  const frame = (now: number) => {
    const s = (now - t0) / 1000;
    let stage = 0,
      prog = 0;
    if (s >= T.f4[0]) {
      stage = 3;
      prog = ease(span(T.f4, s));
    } else if (s >= T.f3[0]) {
      stage = 2;
      prog = ease(span(T.f3, s));
    } else if (s >= T.f2[0]) {
      stage = 1;
      prog = ease(span(T.f2, s));
    } else {
      stage = 0;
      prog = ease(span(T.f1, s));
    }
    if (prog >= 1 && stage < 3) {
      stage++;
      prog = 0;
    }
    if (stage === 3 && prog >= 1) {
      stage = 4;
      prog = 0;
    }
    P.pose(stage, prog, pos);
    gl.bindBuffer(gl.ARRAY_BUFFER, pb);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, pos);

    /* pose of the whole sheet */
    const tl = ease(span(T.tilt, s));
    const ln = span(T.launch, s);
    const pitch = (-58 * Math.PI) / 180 * tl;
    const yaw = ((-38 * Math.PI) / 180) * tl * side;
    const roll = Math.sin(s * 7) * 0.16 * ln * (1 - ln) * 4 - (6 * Math.PI) / 180 * tl;
    const k = 1 - 0.12 * tl;
    const lift = -H * 0.22 * tl;
    const dist = ln < 0.14 ? -50 * Math.sin((ln / 0.14) * Math.PI * 0.5) : -50 + Math.pow((ln - 0.14) / 0.86, 2.2) * Math.max(vw, vh) * 2.4;
    const rot = mul(rz(yaw), mul(rx(pitch), ry(roll)));
    const dir = xf(rot, [0, 1, 0]);
    const base = tr(cx0 + dir[0] * dist, cy0 + dir[1] * dist, dir[2] * dist);
    const model = mul(base, mul(rot, mul(sc(k), tr(0, lift / k, 0))));
    const mv = mul(view, model);
    gl.uniformMatrix4fv(uMv, false, mv);
    gl.uniform1f(uFade, 1 - clamp01((ln - 0.85) / 0.15));
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.drawElements(gl.TRIANGLES, P.idx.length, gl.UNSIGNED_SHORT, 0);

    /* dotted contrail from the tail */
    if (ln > 0.12) {
      const tail = xf(mul(pr, mv), [0, -H * 0.35, 0]);
      pts.push([(tail[0] * 0.5 + 0.5) * trail.width, (0.5 - tail[1] * 0.5) * trail.height]);
    }
    tc.clearRect(0, 0, trail.width, trail.height);
    /* soft shadow on the page, drifting away as the plane lifts */
    {
      const c = xf(mul(pr, mv), [0, H * 0.05, 0]);
      const px = (c[0] * 0.5 + 0.5) * trail.width;
      const py = (0.5 - c[1] * 0.5) * trail.height;
      const up = tl * 0.6 + ln * 2;
      const r = (W * 0.32 * (1 - 0.35 * tl) + up * 40) * dpr;
      const a = 0.22 * (1 - clamp01(ln * 1.6)) * clamp01(s / 0.3);
      if (a > 0.003) {
        const ox = (18 + up * 60) * dpr,
          oy = (26 + up * 80) * dpr;
        const g = tc.createRadialGradient(px + ox, py + oy, 0, px + ox, py + oy, r);
        g.addColorStop(0, `rgba(40,30,10,${a.toFixed(3)})`);
        g.addColorStop(1, "rgba(40,30,10,0)");
        tc.fillStyle = g;
        tc.beginPath();
        tc.ellipse(px + ox, py + oy, r, r * 0.62, -0.5, 0, Math.PI * 2);
        tc.fill();
      }
    }
    if (pts.length > 1) {
      tc.lineWidth = 2.2 * dpr;
      tc.setLineDash([2 * dpr, 9 * dpr]);
      tc.lineCap = "round";
      tc.strokeStyle = `rgba(110,120,150,${(0.55 * (1 - clamp01((s - T.launch[1] + 0.1) / 0.8))).toFixed(3)})`;
      tc.beginPath();
      tc.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) tc.lineTo(pts[i][0], pts[i][1]);
      tc.stroke();
    }
    if (s > T.launch[0] + 0.9 && !done) {
      done = true;
      onDone();
    }
    if (s < T.launch[1] + 0.9) raf = requestAnimationFrame(frame);
    else wrapEl.remove();
  };
  raf = requestAnimationFrame(frame);
  return () => {
    cancelAnimationFrame(raf);
    wrapEl.remove();
  };
}
