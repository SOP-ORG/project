import { afterNextRender, Component, DestroyRef, effect, ElementRef, inject, input, signal, viewChild } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { AVATAR_FRAGMENT, AVATAR_VERTEX } from './secretary-avatar.shader';
import { SecretaryStageService } from './secretary-stage.service';

const clamp = (v: number, max: number) => Math.max(-max, Math.min(max, v));

/** نابض خفيف: تتجاوز القيمة هدفها قليلاً ثم تستقر، فتبدو الحركة حيّة لا ميكانيكية. */
interface Spring {
  x: number;
  v: number;
}
const spring = (x = 0): Spring => ({ x, v: 0 });
/** ضجيج ناعم غير دوري (مجموع موجات غير متناسبة) بدل موجة واحدة تتكرر بشكل آلي. */
const drift = (t: number, seed = 0) => (Math.sin(t * 0.83 + seed) + Math.sin(t * 1.37 + seed * 2.1) * 0.6 + Math.sin(t * 2.11 + seed * 0.7) * 0.3) / 1.9;
function follow(s: Spring, target: number, dt: number, k = 150, c = 15): void {
  const steps = Math.max(1, Math.ceil(dt / 0.008));
  const h = dt / steps;
  for (let i = 0; i < steps; i++) {
    s.v += (k * (target - s.x) - c * s.v) * h;
    s.x += s.v * h;
  }
}

/**
 * شخصية السكرتيرة 3D على WebGL. تلتفت نحو المؤشر، ترمش، تحرك فمها ويديها أثناء الكلام،
 * وترفع يدها لأذنها وهي تستمع. إن لم يتوفر WebGL يبقى الرسم المسطح (الأب يخفيه فقط عند ready).
 */
@Component({
  selector: 'app-secretary-avatar',
  imports: [TranslatePipe],
  template: `
    <canvas #canvas aria-hidden="true"></canvas>
    @if (ouch()) {
      <span class="ouch" aria-hidden="true">{{ 'secretary.ouch' | translate }}</span>
    }
    <!-- رسم مسطح احتياطي لأجهزة بلا WebGL -->
    @if (!ready()) {
      <span class="fig" aria-hidden="true">
        <span class="arm l"></span>
        <span class="arm r"></span>
        <span class="leg l"></span>
        <span class="leg r"></span>
        <span class="torso"></span>
        <span class="blob">
          <span class="eyes"><i></i><i></i></span>
          <span class="mouth"></span>
          <span class="cheek l"></span>
          <span class="cheek r"></span>
          <span class="shine"></span>
        </span>
        <span class="headset">
          <i class="ear l"></i>
          <i class="ear r"></i>
          <i class="boom"></i>
        </span>
      </span>
    }
  `,
  host: {
    '[class.ready]': 'ready()',
    '[class.talking]': 'talking()',
    '[class.listening]': 'listening()',
  },
  styles: `
    :host {
      position: absolute;
      inset: 0;
      pointer-events: none;
    }
    .ouch {
      position: absolute;
      top: -16px;
      left: 50%;
      translate: -50% 0;
      padding: 1px 10px;
      border: 2px solid var(--brand-wine, #4c2030);
      border-radius: 99px;
      background: #fff;
      color: var(--brand-wine, #4c2030);
      font-size: 13px;
      font-weight: 800;
      white-space: nowrap;
      z-index: 5;
      animation: ouch 1s ease-out both;
    }
    @keyframes ouch {
      0% {
        opacity: 0;
        transform: scale(0.4);
      }
      15% {
        opacity: 1;
        transform: scale(1.15) rotate(-6deg);
      }
      80% {
        opacity: 1;
      }
      100% {
        opacity: 0;
        transform: translateY(-8px);
      }
    }
    canvas {
      position: absolute;
      top: -8px;
      left: -8px;
      width: 100px;
      height: 124px;
      visibility: hidden;
    }
    :host(.ready) canvas {
      visibility: visible;
    }
    .fig {
      position: absolute;
      inset: 0;
    }
    .blob {
      position: absolute;
      inset-block-start: 0;
      inset-inline-start: 9px;
      inline-size: 66px;
      block-size: 60px;
      z-index: 3;
      display: block;
      border-radius: 58% 42% 54% 46% / 52% 58% 42% 48%;
      background:
        radial-gradient(circle at 24% 22%, color-mix(in srgb, var(--brand-rose, #735373) 55%, #ffd5ea) 0, transparent 48%),
        radial-gradient(circle at 80% 30%, var(--brand-silver, #c5c9ce) 0, transparent 50%),
        linear-gradient(160deg, color-mix(in srgb, var(--brand-rose, #735373) 78%, #fff), var(--brand-rose, #735373) 55%, var(--brand-wine, #4c2030));
      box-shadow:
        inset 9px 9px 18px rgba(255, 255, 255, 0.55),
        inset -12px -14px 24px color-mix(in srgb, var(--brand-wine, #4c2030) 60%, transparent),
        0 14px 18px -6px rgba(38, 35, 43, 0.4);
      animation: morph 7s ease-in-out infinite;
    }
    .eyes {
      position: absolute;
      inset-block-start: 46%;
      inset-inline: 0;
      display: flex;
      justify-content: center;
      gap: 20px;
      animation: blink 5s infinite;
    }
    .eyes i {
      inline-size: 4px;
      block-size: 11px;
      border-radius: 4px;
      box-shadow: 0 0 6px rgba(255, 255, 255, 0.6);
      background: #fff;
    }
    .mouth {
      position: absolute;
      inset-block-start: 66%;
      inset-inline-start: calc(50% - 8px);
      inline-size: 16px;
      block-size: 7px;
      border-block-end: 3px solid #fff;
      border-radius: 0 0 14px 14px;
      transition: all 0.15s;
    }
    /* الجسم: صدر وذراعان ورجلان بتدرّج ألوان الموقع */
    .torso {
      position: absolute;
      inset-block-start: 52px;
      inset-inline-start: 23px;
      inline-size: 38px;
      block-size: 36px;
      z-index: 2;
      border-radius: 42% 42% 38% 38% / 34% 34% 50% 50%;
      background: linear-gradient(170deg, color-mix(in srgb, var(--brand-rose, #735373) 80%, #fff), var(--brand-rose, #735373) 45%, var(--brand-wine, #4c2030));
      box-shadow:
        inset 5px 5px 10px rgba(255, 255, 255, 0.35),
        inset -6px -8px 12px color-mix(in srgb, var(--brand-wine, #4c2030) 55%, transparent);
    }
    .arm {
      position: absolute;
      inset-block-start: 58px;
      inline-size: 11px;
      block-size: 30px;
      z-index: 1;
      border-radius: 11px;
      background: linear-gradient(90deg, color-mix(in srgb, var(--brand-rose, #735373) 85%, #fff), var(--brand-rose, #735373));
      transform-origin: 50% 10%;
    }
    .arm.l {
      inset-inline-start: 14px;
      transform: rotate(14deg);
      animation: sway 4s ease-in-out infinite;
    }
    .arm.r {
      inset-inline-start: 59px;
      transform: rotate(-14deg);
      animation: sway 4s ease-in-out infinite reverse;
    }
    .leg {
      position: absolute;
      inset-block-start: 82px;
      inline-size: 13px;
      block-size: 22px;
      z-index: 1;
      border-radius: 6px 6px 8px 8px;
      background: linear-gradient(90deg, var(--brand-rose, #735373), var(--brand-wine, #4c2030));
    }
    .leg::after {
      content: '';
      position: absolute;
      inset-block-end: -3px;
      inline-size: 19px;
      block-size: 9px;
      border-radius: 50%;
      background: var(--brand-wine, #4c2030);
    }
    .leg.l {
      inset-inline-start: 27px;
    }
    .leg.l::after {
      inset-inline-start: -5px;
    }
    .leg.r {
      inset-inline-start: 44px;
    }
    .leg.r::after {
      inset-inline-start: -1px;
    }
    :host(.talking) .arm.l {
      animation: gesture 0.7s ease-in-out infinite;
    }
    :host(.talking) .arm.r {
      animation: gesture 0.7s ease-in-out infinite reverse;
    }
    :host(.talking) .leg.l {
      animation: step 0.7s ease-in-out infinite;
    }
    :host(.talking) .leg.r {
      animation: step 0.7s ease-in-out infinite reverse;
    }
    :host(.listening) .arm.r {
      animation: none;
      transform: rotate(150deg);
    }
    /* لمسات مهنية: سماعة، لمعان، وجنتان، ياقة وبطاقة اسم، ظل أرضي */
    .shine {
      position: absolute;
      inset-block-start: 7px;
      inset-inline-start: 11px;
      inline-size: 20px;
      block-size: 10px;
      border-radius: 50%;
      background: rgba(255, 255, 255, 0.5);
      filter: blur(3px);
      transform: rotate(-24deg);
    }
    .cheek {
      position: absolute;
      inset-block-start: 62%;
      inline-size: 11px;
      block-size: 7px;
      border-radius: 50%;
      background: color-mix(in srgb, #ff9db5 70%, var(--brand-rose, #735373));
      opacity: 0.55;
      filter: blur(1.5px);
    }
    .cheek.l {
      inset-inline-start: 9px;
    }
    .cheek.r {
      inset-inline-end: 9px;
    }
    .headset {
      position: absolute;
      inset-block-start: -3px;
      inset-inline-start: 7px;
      inline-size: 70px;
      block-size: 44px;
      z-index: 4;
      pointer-events: none;
      border: 3px solid var(--brand-ink, #26232b);
      border-bottom: 0;
      border-radius: 40px 40px 0 0;
    }
    .ear {
      position: absolute;
      inset-block-start: 27px;
      inline-size: 9px;
      block-size: 18px;
      border-radius: 6px;
      background: linear-gradient(90deg, var(--brand-ink, #26232b), color-mix(in srgb, var(--brand-ink, #26232b) 70%, var(--brand-rose, #735373)));
      box-shadow: 0 0 0 2px color-mix(in srgb, var(--brand-silver, #c5c9ce) 70%, transparent);
    }
    .ear.l {
      inset-inline-start: -8px;
    }
    .ear.r {
      inset-inline-end: -8px;
    }
    .boom {
      position: absolute;
      inset-block-start: 40px;
      inset-inline-start: -5px;
      inline-size: 16px;
      block-size: 14px;
      border-inline-start: 3px solid var(--brand-ink, #26232b);
      border-block-end: 3px solid var(--brand-ink, #26232b);
      border-end-start-radius: 14px;
    }
    .boom::after {
      content: '';
      position: absolute;
      inset-block-end: -5px;
      inset-inline-end: -4px;
      inline-size: 7px;
      block-size: 7px;
      border-radius: 50%;
      background: var(--brand-silver, #c5c9ce);
      box-shadow: 0 0 0 2px var(--brand-ink, #26232b);
    }
    .torso::before {
      content: '';
      position: absolute;
      inset-block-start: 0;
      inset-inline-start: 11px;
      inline-size: 16px;
      block-size: 15px;
      background: var(--brand-marble, #fcfcfd);
      clip-path: polygon(0 0, 100% 0, 50% 100%);
    }
    .torso::after {
      content: '';
      position: absolute;
      inset-block-start: 20px;
      inset-inline-start: 6px;
      inline-size: 11px;
      block-size: 7px;
      border-radius: 2px;
      background: var(--brand-silver, #c5c9ce);
      box-shadow: inset 0 -2px 0 rgba(76, 32, 48, 0.35);
    }
    .arm::after {
      content: '';
      position: absolute;
      inset-block-end: -4px;
      inset-inline-start: -1px;
      inline-size: 13px;
      block-size: 13px;
      border-radius: 50%;
      background: radial-gradient(circle at 35% 30%, #fff, var(--brand-silver, #c5c9ce));
    }
    .fig::after {
      content: '';
      position: absolute;
      inset-block-end: -4px;
      inset-inline-start: 12px;
      inline-size: 60px;
      block-size: 9px;
      border-radius: 50%;
      background: radial-gradient(ellipse, rgba(38, 35, 43, 0.45), transparent 70%);
      z-index: 0;
    }
    :host-context(.char:hover) .blob {
      filter: brightness(1.05);
    }
    :host(.talking) .blob {
      animation: morph 2.2s ease-in-out infinite, talk-squish 0.5s ease-in-out infinite;
    }
    :host(.talking) .mouth {
      animation: mouth 0.32s ease-in-out infinite;
    }
    :host(.listening) .eyes i {
      block-size: 13px;
    }
    :host(.listening) .blob {
      animation: morph 2.6s ease-in-out infinite, talk-squish 1.2s ease-in-out infinite;
    }
    @keyframes sway {
      50% {
        transform: rotate(5deg);
      }
    }
    @keyframes gesture {
      0%,
      100% {
        transform: rotate(14deg);
      }
      50% {
        transform: rotate(48deg);
      }
    }
    @keyframes step {
      50% {
        transform: translateY(-3px);
      }
    }
    @keyframes morph {
      0%,
      100% {
        border-radius: 58% 42% 54% 46% / 52% 58% 42% 48%;
      }
      33% {
        border-radius: 46% 54% 44% 56% / 58% 46% 54% 42%;
      }
      66% {
        border-radius: 52% 48% 60% 40% / 44% 56% 44% 56%;
      }
    }
    @keyframes talk-squish {
      50% {
        transform: scale(1.04, 0.95);
      }
    }
    @keyframes blink {
      0%,
      94%,
      100% {
        transform: scaleY(1);
      }
      97% {
        transform: scaleY(0.12);
      }
    }
    @keyframes mouth {
      50% {
        block-size: 10px;
        inline-size: 12px;
        inset-inline-start: calc(50% - 6px);
        border-radius: 50%;
        border: 0;
        background: #fff;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .blob,
      .arm,
      .leg,
      .eyes,
      :host(.talking) .arm,
      :host(.talking) .leg,
      :host(.talking) .blob,
      :host(.talking) .mouth,
      :host(.listening) .blob {
        animation: none;
      }
    }
  `,
})
export class SecretaryAvatarComponent {
  readonly talking = input(false);
  readonly listening = input(false);
  readonly thinking = input(false);
  /** تنبيه ينتظر المستخدم: تلوّح بيدها كل بضع ثوانٍ. */
  readonly calling = input(false);

  private readonly stage = inject(SecretaryStageService);
  protected readonly ready = signal(false);
  protected readonly ouch = signal(false);
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');

  private draw?: (now: number) => void;
  private frame = 0;
  private last = 0;
  private still = false;
  private pointer = { x: 0, y: 0, at: -1e9, near: 0 };
  private prev = 0;
  /** القيم الحالية: كل واحدة نابض يقترب من هدف الحالة. */
  private pose = {
    yaw: spring(),
    pitch: spring(),
    roll: spring(),
    lean: spring(),
    talk: spring(),
    listen: spring(),
    smile: spring(0.3),
    mouth: spring(),
    hurt: spring(),
    blink: spring(1),
    spin: spring(),
    lookX: spring(),
    lookY: spring(),
    lx: spring(-0.46),
    ly: spring(-0.55),
    lz: spring(0.05),
    rx: spring(0.46),
    ry: spring(-0.55),
    rz: spring(0.05),
  };

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => this.start(destroyRef));
    // فقاعة «آخ!» مع كل ألم
    effect((onCleanup) => {
      if (this.stage.cue()?.kind !== 'hurt') return;
      this.ouch.set(true);
      const id = setTimeout(() => this.ouch.set(false), 1000);
      onCleanup(() => clearTimeout(id));
    });
    // مع «تقليل الحركة» لا توجد حلقة رسم: نعيد الرسم عند تغيّر الحالة فقط.
    effect(() => {
      this.talking();
      this.listening();
      this.thinking();
      this.calling();
      if (this.still && this.ready()) this.draw?.(0);
    });
  }

  private start(destroyRef: DestroyRef): void {
    if (typeof WebGLRenderingContext === 'undefined') return;
    const canvas = this.canvas().nativeElement;
    const gl = canvas.getContext('webgl', { premultipliedAlpha: true, antialias: false });
    if (!gl) return;

    const program = gl.createProgram()!;
    for (const [type, source] of [
      [gl.VERTEX_SHADER, AVATAR_VERTEX],
      [gl.FRAGMENT_SHADER, AVATAR_FRAGMENT],
    ] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
    gl.useProgram(program);

    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, 'p');
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

    // دقة عالية (2x على الأقل) حتى تخرج الحواف ناعمة بلا تسنن
    const scale = Math.min(Math.max(window.devicePixelRatio || 1, 2), 2.5);
    canvas.width = Math.round(100 * scale);
    canvas.height = Math.round(124 * scale);
    gl.viewport(0, 0, canvas.width, canvas.height);

    const u = (name: string) => gl.getUniformLocation(program, name);
    gl.uniform2f(u('uRes'), canvas.width, canvas.height);
    for (const [name, variable, fallback] of [
      ['uRose', '--brand-rose', '#735373'],
      ['uWine', '--brand-wine', '#4c2030'],
      ['uSilver', '--brand-silver', '#c5c9ce'],
      ['uInk', '--brand-ink', '#26232b'],
      ['uMarble', '--brand-marble', '#fcfcfd'],
    ]) {
      gl.uniform3fv(u(name), this.color(variable, fallback));
    }

    const loc = {
      yaw: u('uYaw'),
      pitch: u('uPitch'),
      roll: u('uRoll'),
      lean: u('uLean'),
      breath: u('uBreath'),
      smile: u('uSmile'),
      look: u('uLook'),
      hurt: u('uHurt'),
      body: u('uBody'),
      blink: u('uBlink'),
      mouth: u('uMouth'),
      talk: u('uTalk'),
      listen: u('uListen'),
      handL: u('uHandL'),
      handR: u('uHandR'),
    };

    this.still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

    this.draw = (now: number) => {
      const t = now / 1000;
      const dt = this.still ? 1 : Math.min(0.1, Math.max(0.001, (now - this.prev) / 1000));
      this.prev = now;
      const talking = this.talking();
      const listening = this.listening();
      const thinking = this.thinking();
      const p = this.pose;
      const live = !this.still;
      const move = (s: Spring, target: number, k?: number, c?: number) => {
        if (live) follow(s, target, dt, k, c);
        else s.x = target;
      };

      const cue = this.stage.cue();
      const age = cue ? now - cue.at : 0;
      const cueOn = !!cue && age < cue.ms;
      const hurting = cueOn && cue.kind === 'hurt';
      const gripping = cueOn && cue.kind === 'grip';
      const hello = cueOn && cue.kind === 'hello';
      const peek = cueOn && cue.kind === 'peek';
      const fly = cueOn && cue.kind === 'fly';
      const giggle = cueOn && cue.kind === 'giggle';
      const spin = cueOn && cue.kind === 'spin';
      const gu = giggle || spin ? age / cue.ms : 0;
      const pu = peek ? age / cue.ms : 0;
      // تتلفت يساراً ثم يميناً ثم تنظر إليك
      const scan = peek ? (pu < 0.16 ? 0 : pu < 0.5 ? -1 : pu < 0.78 ? 1 : 0) : 0;
      const peeking = this.stage.edge() !== null;
      const decay = live ? Math.max(0, 1 - age / (cue?.ms ?? 1)) : 1;
      const tracking = live && now - this.pointer.at < 9000 && !hurting && !gripping && !peek && !fly && !giggle && !spin;
      // اقتراب المؤشر: تنتبه وتبتسم وتمدّ يدها نحوه
      const close = tracking ? this.pointer.near : 0;
      // قصور ذاتي من السحب: الجسم يميل عكس الحركة والذراعان تتأخران
      const dragged = now - this.stage.drag.at < 120;
      const inertiaX = live && dragged ? clamp(this.stage.drag.vx * 0.12, 0.35) : 0;
      const inertiaY = live && dragged ? clamp(this.stage.drag.vy * 0.12, 0.35) : 0;
      const waving = live && !listening && !talking && !hurting && !gripping && (hello || (peek && pu > 0.8) || (this.calling() && t % 10 < 2.6));
      const reach = live && close > 0.5 && !talking && !listening && !thinking && !waving;
      const talk = talking ? 1 : hurting ? 1 : gripping ? 0.55 : fly ? 0.5 : giggle ? 0.7 : spin ? 0.4 : 0;
      const wob = live ? Math.sin(t * 3.1) : 0;
      const shake = live ? (hurting ? Math.sin(age * 0.03) * 0.24 * decay : gripping ? Math.sin(age * 0.02) * 0.07 : 0) : 0;

      // الرأس يتأخر عن الجسم قليلاً (نوابض أنعم) فتبدو الحركة متتابعة لا آلية
      move(p.yaw, thinking ? 0.3 : peek ? scan * 0.45 : tracking ? this.pointer.x * 0.8 : live ? drift(t, 1) * 0.3 : 0, 42, 9.5);
      move(p.pitch, (thinking ? -0.18 : tracking ? this.pointer.y * 0.38 : live ? drift(t, 4) * 0.05 : 0) + talk * (live ? Math.sin(t * 5) * 0.035 : 0) - inertiaY * 0.3, 55, 10);
      move(p.roll, talk * wob * 0.06 * (hurting || gripping ? 0 : 1) + (tracking ? -this.pointer.x * 0.1 : 0) + (waving ? 0.08 : 0) + shake + (giggle ? Math.sin(age * 0.032) * 0.13 : 0) - inertiaX * 0.5, 80, 10);
      move(p.lean, talk * (live && !hurting && !gripping ? Math.sin(t * 3.1 + 1) * 0.025 : 0) + (waving ? -0.03 : 0) + (hurting ? -shake * 0.3 : 0) + (giggle ? Math.sin(age * 0.032 + 1) * 0.05 : 0) - inertiaX * 0.4 + (tracking ? this.pointer.x * 0.05 : 0), 38, 8);
      move(p.talk, talk, 120, 15);
      move(p.listen, listening ? 1 : peek ? 0.7 : close * 0.7, 120, 16);
      move(p.smile, hurting || gripping ? 0 : fly || giggle || spin ? 1 : peek ? 0.5 : waving || close > 0.6 ? 1 : listening ? 0.7 : 0.3, 70, 12);
      move(p.lookX, peek ? scan * 1.1 : thinking ? 0.6 : tracking ? this.pointer.x * 1.3 : live ? drift(t, 7) * (peeking ? 1.1 : 0.45) : 0, 90, 14);
      move(p.lookY, thinking ? 0.9 : tracking ? -this.pointer.y * 1.2 : live ? drift(t, 9) * 0.15 : 0, 90, 14);

      const breath = live ? Math.sin(t * 2.1) * 0.8 + Math.sin(t * 0.9) * 0.2 : 0;
      const gesture = live ? Math.sin(t * 7) : 0;
      const sway = live ? drift(t, 2) * 0.03 + inertiaX * 0.2 : 0;
      // يمين المشاهد: تلوّح عند التنبيه، وترتفع للأذن عند الاستماع. يساره: تلمس الذقن عند التفكير.
      const pulling = cueOn && cue.kind === 'pull' && age > 240 && age < 890;
      const right = pulling
        ? [0.72, 0.57 - 0.48 * Math.min(1, Math.max(0, (age - 490) / 220)), 0.32]
        : giggle
        ? [0.42, 0.18, 0.34]
        : spin
          ? [0.74, -0.08, 0.1]
          : fly
        ? [0.66, 0.34 + Math.sin(t * 9) * 0.05, 0.2]
        : hurting
        ? [0.5, 0.52, 0.3]
        : gripping
          ? [0.6, 0.0, 0.36]
          : waving
        ? [0.68, 0.5 + Math.sin(t * 11) * 0.1, 0.25]
        : reach
          ? [0.56 + this.pointer.x * 0.16, 0.05 - this.pointer.y * 0.3, 0.32]
        : listening
          ? [0.73, 0.34, 0.3]
          : talking
            ? [0.62, -0.25 + gesture * 0.14, 0.3]
            : [0.47 + sway, -0.55 + breath * 0.012, 0.06];
      const left = giggle
        ? [-0.42, 0.18, 0.34]
        : spin
          ? [-0.74, -0.08, 0.1]
          : fly
        ? [-0.66, 0.34 + Math.sin(t * 9 + 1) * 0.05, 0.2]
        : hurting
        ? [-0.5, 0.52, 0.3]
        : gripping
          ? [-0.6, 0.0, 0.36]
          : thinking
        ? [-0.2, -0.05, 0.52]
        : talking
          ? [-0.62, -0.25 - gesture * 0.14, 0.3]
          : [-0.47 - sway, -0.55 + breath * 0.012, 0.06];
      move(p.spin, spin ? Math.PI * 2 * (gu < 0.15 ? 0 : gu > 0.85 ? 1 : (gu - 0.15) / 0.7) : p.spin.x > 3 ? Math.PI * 2 : 0, spin ? 60 : 200, spin ? 11 : 30);
      if (!spin && p.spin.x > 6) p.spin.x -= Math.PI * 2;
      const stiff = pulling ? 440 : waving ? 260 : 95;
      const damp = pulling ? 32 : waving ? 17 : 11.5;
      move(p.rx, right[0], stiff, damp);
      move(p.ry, right[1] + (live ? inertiaY * 0.4 : 0), stiff, damp);
      move(p.rz, right[2], stiff, damp);
      move(p.lx, left[0], 95, 11.5);
      move(p.ly, left[1] + (live ? inertiaY * 0.4 : 0), 95, 11.5);
      move(p.lz, left[2], 95, 11.5);

      // رمشة واحدة كل 4.6 ثانية، ومرة من كل ثلاث رمشتان متتاليتان
      const cycle = Math.floor(t / 4.6);
      const phase = t % 4.6;
      const near = (c: number) => (Math.abs(phase - c) < 0.08 ? Math.abs(phase - c) / 0.08 : 1);
      const blinkTarget = giggle ? 0.28 : live ? Math.min(near(0.08), cycle % 3 === 0 ? near(0.38) : 1) : 1;
      move(p.blink, blinkTarget, 900, 55);

      gl.uniform1f(loc.yaw, p.yaw.x);
      gl.uniform1f(loc.pitch, p.pitch.x);
      gl.uniform1f(loc.roll, p.roll.x);
      gl.uniform1f(loc.lean, p.lean.x);
      gl.uniform1f(loc.body, p.yaw.x * 0.35 + p.spin.x);
      gl.uniform1f(loc.breath, breath);
      gl.uniform1f(loc.smile, p.smile.x);
      gl.uniform2f(loc.look, p.lookX.x, p.lookY.x);
      gl.uniform1f(loc.blink, Math.min(1, Math.max(0, p.blink.x)));
      const mouthTarget = giggle ? 0.55 + Math.sin(age * 0.03) * 0.25 : spin ? 0.5 : fly ? 0.5 : hurting ? 0.75 + (live ? Math.sin(age * 0.05) * 0.25 : 0) : gripping ? 0.22 : talking ? (live ? Math.abs(Math.sin(t * 9) * Math.sin(t * 4.3)) : 0.5) : 0;
      move(p.mouth, mouthTarget, 260, 24);
      move(p.hurt, hurting && age < (cue?.ms ?? 1) * 0.85 ? 1 : 0, 260, 26);
      gl.uniform1f(loc.mouth, Math.max(0, p.mouth.x));
      gl.uniform1f(loc.hurt, Math.min(1, Math.max(0, p.hurt.x)));
      gl.uniform1f(loc.talk, p.talk.x);
      gl.uniform1f(loc.listen, p.listen.x);
      gl.uniform3f(loc.handL, p.lx.x, p.ly.x, p.lz.x);
      gl.uniform3f(loc.handR, p.rx.x, p.ry.x, p.rz.x);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    const loop = (now: number) => {
      this.frame = requestAnimationFrame(loop);
      // معدل عرض الشاشة (≈60) أثناء التفاعل، و30 وقت السكون؛ ولا رسم والتبويب مخفي.
      if (document.hidden) return;
      const active = this.talking() || this.listening() || this.thinking() || this.calling() || (this.stage.cue() !== null && now - this.stage.cue()!.at < this.stage.cue()!.ms) || now - this.pointer.at < 9000;
      if (now - this.last < (active ? 0 : 30)) return;
      this.last = now;
      this.draw!(now);
    };
    const move = (e: PointerEvent) => {
      const box = canvas.getBoundingClientRect();
      const cx = e.clientX - box.left - box.width / 2;
      const cy = e.clientY - box.top - box.height / 3;
      const dx = clamp(cx / 240, 1);
      const dy = clamp(cy / 240, 1);
      // الشخصية المثبّتة على حافة جانبية مقلوبة: نعيد المؤشر إلى إحداثياتها
      const a = this.stage.angle();
      this.pointer = {
        x: dx * Math.cos(a) + dy * Math.sin(a),
        y: -dx * Math.sin(a) + dy * Math.cos(a),
        at: performance.now(),
        near: Math.max(0, 1 - Math.hypot(cx, cy) / 260),
      };
    };
    const lost = () => {
      cancelAnimationFrame(this.frame);
      this.ready.set(false);
    };
    canvas.addEventListener('webglcontextlost', lost);

    this.draw(performance.now());
    this.ready.set(true);
    if (!this.still) {
      window.addEventListener('pointermove', move, { passive: true });
      this.frame = requestAnimationFrame(loop);
    }

    destroyRef.onDestroy(() => {
      cancelAnimationFrame(this.frame);
      window.removeEventListener('pointermove', move);
      canvas.removeEventListener('webglcontextlost', lost);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    });
  }

  /** لون من متغيرات المشروع كمكوّنات 0..1. */
  private color(variable: string, fallback: string): number[] {
    const probe = document.createElement('canvas').getContext('2d');
    if (!probe) return [0.5, 0.35, 0.45];
    probe.fillStyle = fallback;
    probe.fillStyle = getComputedStyle(document.documentElement).getPropertyValue(variable).trim() || fallback;
    probe.fillRect(0, 0, 1, 1);
    return Array.from(probe.getImageData(0, 0, 1, 1).data.slice(0, 3), (v) => v / 255);
  }
}
