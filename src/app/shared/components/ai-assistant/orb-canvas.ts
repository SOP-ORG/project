/**
 * كرة منقّطة (شبكة فيبوناتشي) تُرسم على canvas. منقولة من نموذج OrbPrompt.
 * الألوان تُقرأ من CSS: ‏color للنقاط، و‏outline-color لموجة الاكتمال.
 */
export interface OrbState {
  /** 0 → 1 تتجمّع النقاط من الأعلى، والعكس تنهار من الأسفل. */
  build: number;
  alpha: number;
  spin: number;
  /** 0 → 1 موجة لون من الأعلى للأسفل. */
  sweep: number;
  swirl: number;
  /** قوة المذنّب المتحرك. */
  gain: number;
}

export const ORB_SIZE = 128;
const RADIUS = 40;
const N = 300;
const GOLDEN = Math.PI * (3 - Math.sqrt(5));
const TAU = Math.PI * 2;
const TILT_C = Math.cos(0.42);
const TILT_S = Math.sin(0.42);

type Rgb = [number, number, number];

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
export const easeInOut = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

function rgb(css: string, fallback: Rgb): Rgb {
  const parts = css.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  return parts ? [+parts[1], +parts[2], +parts[3]] : fallback;
}

/** يعيد null إن لم يتوفر canvas (بيئة الاختبار مثلاً). */
export function createOrb(canvas: HTMLCanvasElement, still: boolean) {
  const ctx = canvas.getContext('2d');
  const view = canvas.ownerDocument.defaultView;
  if (!ctx || !view) return null;

  const dpr = Math.min(2, view.devicePixelRatio || 1);
  canvas.width = canvas.height = Math.round(ORB_SIZE * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const style = view.getComputedStyle(canvas);
  const base = rgb(style.color, [236, 236, 242]);
  const accent = rgb(style.outlineColor, [115, 83, 115]);

  const s: OrbState = { build: 0, alpha: 0, spin: 0, sweep: 0, swirl: 0, gain: 1 };
  let time = still ? 1.2 : 0;
  let rot = 0;
  let raf = 0;
  let last = view.performance.now();
  let dead = false;

  const draw = (dt: number) => {
    ctx.clearRect(0, 0, ORB_SIZE, ORB_SIZE);
    time += dt;
    rot += s.spin * dt;
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    const head = (time * 200) % N;
    const center = ORB_SIZE / 2;

    for (let i = 0; i < N; i++) {
      const y = 1 - (2 * (i + 0.5)) / N;
      const r = Math.sqrt(1 - y * y);
      const x = Math.cos(i * GOLDEN) * r;
      const z = Math.sin(i * GOLDEN) * r;
      const u = (1 - y) / 2;

      // النقاط العليا تظهر أولاً.
      const part = clamp01((s.build - u * 0.42) / 0.58);
      if (part <= 0.001) continue;
      const grown = easeOut(part);

      const x1 = x * cos + z * sin;
      const z1 = -x * sin + z * cos;
      const y2 = y * TILT_C - z1 * TILT_S;
      const z2 = y * TILT_S + z1 * TILT_C;
      const f = 3.4 / (3.4 - z2);
      const depth = (z2 + 1) / 2;
      let ox = x1 * RADIUS * grown * f;
      let oy = -y2 * RADIUS * grown * f;
      if (s.swirl > 0.001) {
        const w = (1 - part) * s.swirl * 1.5;
        [ox, oy] = [ox * Math.cos(w) - oy * Math.sin(w), ox * Math.sin(w) + oy * Math.cos(w)];
      }

      const near = Math.abs(i - head);
      const v = Math.max(0, 1 - Math.min(near, N - near) / 16);
      const lit = v * v * s.gain;
      const g = clamp01((s.sweep * 1.5 - u) / 0.5);
      const alpha =
        Math.min(1, 0.14 + 0.34 * depth * depth + 0.75 * lit * (1 - g) + g * (0.5 + 0.4 * depth)) *
        grown *
        s.alpha;
      if (alpha < 0.01) continue;

      const mix = (c: number) => Math.round(base[c] + (accent[c] - base[c]) * g);
      ctx.fillStyle = `rgba(${mix(0)},${mix(1)},${mix(2)},${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(center + ox, center + oy, (0.8 * (0.45 + 0.75 * depth) * f + 0.7 * lit) * (0.4 + 0.6 * grown), 0, TAU);
      ctx.fill();
    }
  };

  const frame = (now: number) => {
    if (dead) return;
    const dt = still ? 0 : Math.max(0, Math.min(0.05, (now - last) / 1000));
    last = now;
    draw(dt);
    raf = view.requestAnimationFrame(frame);
  };
  raf = view.requestAnimationFrame(frame);

  return {
    /** يحرّك قيم الكرة معاً إلى الهدف. */
    animate(to: Partial<OrbState>, ms: number, ease: (t: number) => number = easeOut) {
      return new Promise<void>((done) => {
        const from = { ...s };
        const keys = Object.keys(to) as (keyof OrbState)[];
        const start = view.performance.now();
        const step = (now: number) => {
          if (dead) return done();
          const p = clamp01((now - start) / Math.max(1, ms));
          for (const k of keys) s[k] = from[k] + ((to[k] as number) - from[k]) * ease(p);
          if (p < 1) view.requestAnimationFrame(step);
          else done();
        };
        view.requestAnimationFrame(step);
      });
    },
    destroy() {
      dead = true;
      view.cancelAnimationFrame(raf);
    },
  };
}
