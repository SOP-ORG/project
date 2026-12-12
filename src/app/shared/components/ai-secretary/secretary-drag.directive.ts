import { DestroyRef, Directive, ElementRef, afterNextRender, inject, effect } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { DockEdge, SecretaryStageService } from './secretary-stage.service';

const KEY = 'ai.secretary.dock';
const THRESHOLD = 5;
const STEP = 24;
/** الجزء المخفي خارج الشاشة من الشخصية (بكسل): يبقى الرأس فقط. */
const HIDDEN = 54;
const CHAR_W = 84;
const CHAR_H = 110;
/** المسافة من الحافة التي يُثبَّت عندها الإفلات. */
const DOCK_ZONE = 30;

export interface DockPos {
  left: number;
  bottom: number;
}
export interface View {
  w: number;
  h: number;
}
export interface Size {
  w: number;
  h: number;
}
export interface Docked {
  edge: DockEdge;
  /** بُعدها على الحافة: left للسفلية، bottom للجانبيتين. */
  along: number;
}

/**
 * يُبقي لوحة السكرتيرة داخل الشاشة. عند الإغلاق يكفي أن تبقى الشخصية نفسها ظاهرة
 * (اللوحة أعرض منها)، وعند فتح الفقاعة أو الشريط يجب أن تظهر كاملة.
 */
export function clampDock(pos: DockPos, view: View, dock: Size, open: boolean, charW = CHAR_W): DockPos {
  const slack = open ? 0 : Math.max(0, (dock.w - charW) / 2 - 4);
  const minLeft = -slack;
  const maxLeft = Math.max(minLeft, view.w - dock.w + slack);
  return {
    left: Math.min(maxLeft, Math.max(minLeft, pos.left)) + 0,
    bottom: Math.min(Math.max(0, view.h - dock.h), Math.max(0, pos.bottom)),
  };
}

/** مكان اللوحة وهي مثبّتة على حافة: الرأس فقط ظاهر، والجسم خارج الشاشة. */
export function dockPlace(d: Docked, view: View, dock: Size): DockPos & { rotate: number } {
  if (d.edge === 'bottom') {
    const p = clampDock({ left: d.along, bottom: 0 }, view, dock, false);
    return { left: p.left, bottom: -HIDDEN, rotate: 0 };
  }
  const bottom = Math.min(Math.max(0, view.h - CHAR_H), Math.max(0, d.along));
  return d.edge === 'right'
    ? { left: view.w - dock.w / 2, bottom, rotate: -90 }
    : { left: -dock.w / 2, bottom, rotate: 90 };
}

/** أي حافة قريبة (أو مضغوطة) عند الإفلات؟ لا تثبيت على الحافة العلوية. */
export function nearestEdge(pos: DockPos, view: View, dock: Size, zone = DOCK_ZONE): Docked | null {
  const slack = Math.max(0, (dock.w - CHAR_W) / 2 - 4);
  const candidates: [DockEdge, number, number][] = [
    ['left', pos.left + slack, pos.bottom],
    ['right', view.w - dock.w + slack - pos.left, pos.bottom],
    ['bottom', pos.bottom, pos.left],
  ];
  const near = candidates.filter(([, d]) => d <= zone).sort((a, b) => a[1] - b[1])[0];
  return near ? { edge: near[0], along: near[2] } : null;
}

/**
 * منحنى ناعم يمر بالنقاط (Catmull-Rom) ويُرسم على شكل مفاتيح كثيفة بتسارع خطي،
 * فلا تتوقف الحركة عند كل نقطة كما يحدث مع تسهيل كل مقطع على حدة.
 */
export function curve(points: [number, number][], samples = 48): { offset: number; v: number }[] {
  const pts = [points[0], ...points, points[points.length - 1]];
  const out: { offset: number; v: number }[] = [];
  for (let i = 0; i <= samples; i++) {
    const f = (i / samples) * (points.length - 1);
    const k = Math.min(points.length - 2, Math.floor(f));
    const u = f - k;
    const [p0, p1, p2, p3] = [pts[k][1], pts[k + 1][1], pts[k + 2][1], pts[k + 3][1]];
    const v = 0.5 * (2 * p1 + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (-p0 + 3 * p1 - 3 * p2 + p3) * u * u * u);
    out.push({ offset: i / samples, v });
  }
  return out;
}

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const easeInOut = (x: number) => 0.5 - 0.5 * Math.cos(Math.PI * x);
const easeOutCubic = (x: number) => 1 - (1 - x) ** 3;
const easeOutBack = (x: number) => 1 + 2.2 * (x - 1) ** 3 + 1.2 * (x - 1) ** 2;
/** نبضة ناعمة مركزها c وعرضها w. */
const bump = (x: number, c: number, w: number) => Math.exp(-(((x - c) / w) ** 2));

/** هل الإحداثي المطلوب يتجاوز حدود الشاشة (الشخصية ضربت الحائط)؟ */
export function overshoot(wanted: DockPos, clamped: DockPos): { x: number; y: number } {
  return { x: Math.sign(wanted.left - clamped.left) * 1, y: Math.sign(wanted.bottom - clamped.bottom) * 1 };
}

/**
 * سلوك السكرتيرة على الشاشة:
 * - تُسحب من شخصيتها (ماوس/لمس/أسهم) ولا يُحسب السحب نقرة.
 * - عند دخول الصفحة تطلّ برأسها من الحافة وتسلّم.
 * - تتوجّع إن اصطدمت بالحدود بسرعة.
 * - تُخبَّأ جزئياً بتركها على الحافة، فتعود وتتمسّك بالحافة كأنها ترفض الاختفاء.
 */
@Directive({
  selector: '[appSecretaryDrag]',
  host: {
    '[style.cursor]': "'grab'",
    '[style.touch-action]': "'none'",
    '(pointerdown)': 'down($event)',
    '(pointermove)': 'move($event)',
    '(pointerup)': 'up($event)',
    '(pointercancel)': 'up($event)',
    '(keydown)': 'key($event)',
  },
})
export class SecretaryDragDirective {
  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly stage = inject(SecretaryStageService);
  private readonly router = inject(Router);

  private start: { x: number; y: number; pos: DockPos; id: number } | null = null;
  private dragging = false;
  private swallow = false;
  private docked: Docked | null = null;
  private glideId = 0;
  private lastAct = '';
  private fun?: ReturnType<typeof setTimeout>;
  private cool = 0;
  private bob: Animation | null = null;
  private angle = 0;
  private wall = false;
  private hurtAt = 0;
  private last = { x: 0, y: 0, t: 0, speed: 0 };
  private idle?: ReturnType<typeof setTimeout>;
  private running: Animation | null = null;
  private readonly still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

  constructor() {
    effect((cleanup) => {
      const center = this.stage.centerRequest();
      const hide = this.stage.hideRequest();
      if (!center && !hide) return;
      // Allow the greeting bubble to render before measuring the whole dock.
      const frame = requestAnimationFrame(() => {
        if (hide) {
          this.stage.hideRequest.set(0);
          if (!this.panelOpen()) this.dock(this.homeDock(), !this.still);
          return;
        }
        this.stage.centerRequest.set(0);
        const view = this.view();
        const size = this.size();
        this.free(this.clampedFor({ left: (view.w-size.w)/2, bottom: (view.h-size.h)/2 }), !this.still);
      });
      cleanup(() => cancelAnimationFrame(frame));
    });
    // في طور الالتقاط حتى يسبق معالج (click) الخاص بفتح السكرتيرة.
    const click = (e: Event) => {
      if (this.swallow) {
        this.swallow = false;
        e.stopImmediatePropagation();
        e.preventDefault();
      } else if (this.docked) {
        this.popOut();
      }
    };
    this.el.addEventListener('click', click, true);
    // مرحة: تلوّح أو تقفز فرحاً عندما يمرّ المؤشر عليها
    const hover = () => {
      const now = performance.now();
      if (this.dragging || this.still || now - this.cool < 7000 || this.panelOpen()) return;
      this.cool = now;
      if (this.docked) {
        this.shift([0, -18, -26, -18, 0], 1400, [5, 1.5]);
        this.stage.play('hello', 1600);
      } else {
        this.hop([0, -12, 0, -6, 0], 900);
        this.stage.play(Math.random() < 0.5 ? 'hello' : 'giggle', 1700);
      }
    };
    this.el.addEventListener('pointerenter', hover);
    const refit = () => this.refit();
    window.addEventListener('resize', refit);
    const host = this.host();
    const observer = typeof ResizeObserver === 'undefined' || !host ? null : new ResizeObserver(refit);
    if (host) observer?.observe(host);
    const nav = this.router.events.subscribe((e) => {
      if (e instanceof NavigationEnd && this.docked && !this.dragging && !this.panelOpen()) this.greet();
    });
    inject(DestroyRef).onDestroy(() => {
      this.el.removeEventListener('click', click, true);
      window.removeEventListener('resize', refit);
      observer?.disconnect();
      nav.unsubscribe();
      clearTimeout(this.idle);
      clearTimeout(this.fun);
      this.el.removeEventListener('pointerenter', hover);
      this.stage.edge.set(null);
    });
    afterNextRender(() => {
      this.enter();
      this.frolic();
    });
  }

  private host(): HTMLElement | null {
    return this.el.closest('app-ai-secretary');
  }

  private panelOpen(): boolean {
    return !!this.host()?.querySelector('.bubble, .bar, .ask');
  }

  private view(): View {
    return { w: window.innerWidth, h: window.innerHeight };
  }

  private size(): Size {
    const h = this.host();
    return { w: h?.offsetWidth || 300, h: h?.offsetHeight || CHAR_H };
  }

  private current(): DockPos {
    const r = this.host()?.getBoundingClientRect();
    return r ? { left: r.left, bottom: window.innerHeight - r.bottom } : { left: 0, bottom: 0 };
  }

  private put(pos: DockPos): void {
    this.stopGlide();
    this.place(pos);
  }

  private place(pos: DockPos): void {
    const host = this.host();
    if (!host) return;
    host.style.transition = 'none';
    host.style.left = `${pos.left}px`;
    host.style.bottom = `${pos.bottom}px`;
    host.style.right = 'auto';
    host.style.top = 'auto';
  }

  /** تنفّس دائم خفيف على الحافة: الجسم يرتفع وينخفض بضعة بكسلات على محور الحافة. */
  private breathe(on: boolean): void {
    this.bob?.cancel();
    this.bob = null;
    const host = this.host();
    if (!on || this.still || !host || typeof host.animate !== 'function') return;
    const [ox, oy] = this.outward();
    this.bob = host.animate(
      [
        { translate: '0 0' },
        { translate: `${ox * 4}px ${oy * 4}px` },
        { translate: '0 0' },
      ],
      { duration: 3200, iterations: Infinity, easing: 'ease-in-out' },
    );
  }

  private turn(deg: number): void {
    this.angle = deg;
    this.el.style.rotate = `${deg}deg`;
  }

  private stopGlide(): void {
    cancelAnimationFrame(this.glideId);
  }

  /**
   * انزلاق فيزيائي إلى الهدف: نابضان (للموضع وللدوران) يبدآن من سرعة اليد عند الإفلات،
   * فتتابع الشخصية حركتها ثم تتباطأ وتتجاوز مكانها قليلاً وتستقر، بدل قفزة CSS ثابتة المدة.
   */
  private glide(pos: DockPos, deg: number, done?: () => void, v0?: { x: number; y: number }): void {
    this.stopGlide();
    if (this.still || !this.host()) {
      this.place(pos);
      this.turn(deg);
      done?.();
      return;
    }
    const from = this.current();
    const dist0 = Math.hypot(pos.left - from.left, pos.bottom - from.bottom) + 1;
    const s = { x: from.left, y: from.bottom, a: this.angle, vx: (v0?.x ?? 0) * 1000, vy: -(v0?.y ?? 0) * 1000, va: 0 };
    let last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(0.032, Math.max(0.001, (now - last) / 1000));
      last = now;
      const h = dt / 4;
      for (let i = 0; i < 4; i++) {
        s.vx += (110 * (pos.left - s.x) - 15 * s.vx) * h;
        s.vy += (110 * (pos.bottom - s.y) - 15 * s.vy) * h;
        s.va += (70 * (deg - s.a) - 12 * s.va) * h;
        s.x += s.vx * h;
        s.y += s.vy * h;
        s.a += s.va * h;
      }
      const rest = Math.abs(pos.left - s.x) < 0.4 && Math.abs(pos.bottom - s.y) < 0.4 && Math.abs(deg - s.a) < 0.4 && Math.hypot(s.vx, s.vy) < 6 && Math.abs(s.va) < 3;
      if (rest) {
        this.place(pos);
        this.turn(deg);
        this.el.style.scale = '1';
        done?.();
        return;
      }
      this.place({ left: s.x, bottom: s.y });
      // قفزة: تكبر قليلاً في منتصف الطريق (قرب من الكاميرا) وتميل مع اتجاه السرعة
      const progress = Math.min(1, Math.max(0, 1 - Math.hypot(pos.left - s.x, pos.bottom - s.y) / dist0));
      this.el.style.scale = `${1 + Math.min(0.16, dist0 / 1500) * Math.sin(Math.PI * progress)}`;
      this.turn(s.a + Math.max(-14, Math.min(14, s.vx * 0.012)));
      this.glideId = requestAnimationFrame(step);
    };
    this.glideId = requestAnimationFrame(step);
  }

  private clamped(pos: DockPos): DockPos {
    return clampDock(pos, this.view(), this.size(), this.panelOpen());
  }

  // ===== التثبيت على الحافة =====

  private homeDock(): Docked {
    return this.load() ?? { edge: 'bottom', along: window.innerWidth - 240 };
  }

  private enter(): void {
    this.dock(this.homeDock(), false);
    this.reveal('enter');
  }

  private dock(d: Docked, smooth: boolean): void {
    this.docked = d;
    const p = dockPlace(d, this.view(), this.size());
    this.stage.edge.set(d.edge);
    this.breathe(true);
    if (smooth) {
      const v = this.stage.drag;
      this.stage.play('fly', 1400);
      this.glide(p, p.rotate, () => this.docked === d && this.land(), performance.now() - v.at < 150 ? { x: v.vx, y: v.vy } : undefined, );
    } else {
      this.put(p);
      this.turn(p.rotate);
    }
    this.schedule();
    try {
      localStorage.setItem(KEY, JSON.stringify(d));
    } catch {
      /* التخزين ممنوع */
    }
  }

  private load(): Docked | null {
    try {
      const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Docked> | null;
      return v && ['bottom', 'left', 'right'].includes(v.edge as string) && Number.isFinite(v.along) ? (v as Docked) : null;
    } catch {
      return null;
    }
  }

  /** تخرج من الحافة إلى مكان ظاهر بالكامل بجانبها. */
  private popOut(): void {
    const d = this.docked;
    if (!d) return;
    const dock = this.size();
    const margin = 16;
    const pos =
      d.edge === 'bottom'
        ? { left: this.current().left, bottom: margin }
        : d.edge === 'right'
          ? { left: window.innerWidth - margin - CHAR_W - (dock.w - CHAR_W) / 2, bottom: d.along }
          : { left: margin - (dock.w - CHAR_W) / 2, bottom: d.along };
    this.free(this.clampedFor(pos), true);
  }

  private clampedFor(pos: DockPos): DockPos {
    return clampDock(pos, this.view(), this.size(), true);
  }

  private free(pos: DockPos, smooth: boolean): void {
    this.docked = null;
    clearTimeout(this.idle);
    this.running?.cancel();
    this.stage.edge.set(null);
    this.breathe(false);
    if (smooth) this.glide(pos, 0);
    else {
      this.put(pos);
      this.turn(0);
    }
  }

  // ===== الحركات =====

  private outward(): [number, number] {
    const e = this.docked?.edge ?? this.stage.edge();
    return e === 'left' ? [-1, 0] : e === 'right' ? [1, 0] : [0, 1];
  }

  /** المحور الموازي للحافة باتجاه منتصف الشاشة: يجعل الخروج قطرياً نحو الداخل. */
  private lateral(): [number, number] {
    const r = this.host()?.getBoundingClientRect();
    const cx = r ? r.left + r.width / 2 : window.innerWidth / 2;
    const cy = r ? r.top + r.height / 2 : window.innerHeight / 2;
    const e = this.docked?.edge ?? this.stage.edge();
    return e === 'bottom' || e === null ? [cx < window.innerWidth / 2 ? 1 : -1, 0] : [0, cy < window.innerHeight / 2 ? 1 : -1];
  }

  /** نقاط (زمن 0..1، إزاحة بالبكسل نحو خارج الحافة) تُمرَّر عبر منحنى ناعم. */
  private slide(steps: [number, number][], ms: number): void {
    if (this.still || typeof this.el.animate !== 'function') return;
    const [ox, oy] = this.outward();
    this.running?.cancel();
    // نوزّع النقاط بالتساوي: الزمن الفعلي يأتي من كثافة النقاط لا من offsets يدوية
    const frames = curve(steps.map(([, px]) => [0, px] as [number, number]), 60);
    this.running = this.el.animate(
      frames.map((f) => ({ offset: f.offset, translate: `${ox * f.v}px ${oy * f.v}px`, easing: 'linear' })),
      { duration: ms },
    );
  }

  /** يطلّ برأسه ويسلّم. */
  private reveal(kind: 'enter' | 'greet'): void {
    if (kind === 'enter') {
      this.peekIn();
    } else {
      this.slide([[0, 0], [0.2, 40], [0.45, -6], [0.6, 0], [1, 0]], 1800);
      this.stage.play('hello', 2600);
    }
  }

  /**
   * دخول متردد: تطلّ قليلاً، تتراجع بخجل، تعود وتتلفت يميناً ويساراً بميلان خفيف،
   * ثم تقفز للأعلى بتجاوز بسيط وتستقر وتسلّم. كل ذلك بمنحنيات ناعمة مع تمدد وانضغاط خفيفين.
   */
  private peekIn(): void {
    const ms = 4300;
    setTimeout(() => this.docked && this.stage.play('peek', 2300), 1300);
    setTimeout(() => this.docked && this.stage.play('hello', 2400), 3500);
    if (this.still || typeof this.el.animate !== 'function') return;
    const [ox, oy] = this.outward();
    const [lx, ly] = this.lateral();
    this.running?.cancel();
    // مقاطع متصلة (من، إلى): كل مقطع يبدأ بسرعة صفر تقريباً فلا توجد قفزات
    const segs: { t0: number; t1: number; to: number; ease: (x: number) => number }[] = [
      { t0: 0.0, t1: 0.1, to: 92, ease: easeInOut },
      { t0: 0.1, t1: 0.3, to: 58, ease: easeOutCubic },
      { t0: 0.3, t1: 0.4, to: 64, ease: easeInOut },
      { t0: 0.4, t1: 0.54, to: 36, ease: easeInOut },
      { t0: 0.54, t1: 0.74, to: 34, ease: easeInOut },
      { t0: 0.74, t1: 0.94, to: 0, ease: easeOutBack },
      { t0: 0.94, t1: 1.0, to: 0, ease: easeInOut },
    ];
    const offsetAt = (u: number) => {
      let from = 92;
      for (const g of segs) {
        if (u <= g.t1) return from + (g.to - from) * g.ease(Math.min(1, Math.max(0, (u - g.t0) / (g.t1 - g.t0))));
        from = g.to;
      }
      return 0;
    };
    const frames = Array.from({ length: 121 }, (_, i) => {
      const u = i / 120;
      const px = offsetAt(u) + (u > 0.4 && u < 0.74 ? Math.sin((u - 0.4) * 22) * 1.6 : 0);
      // مسار قطري: كلما ارتفعت انزاحت نحو الداخل، مع تمايل جانبي أثناء التلفت وبعده
      const away = (92 - px) / 92;
      const hold = smoothstep(0.38, 0.48, u) * (1 - smoothstep(0.7, 0.78, u));
      const side = 54 * away + Math.sin((u - 0.4) * 17) * 9 * hold;
      // ميلان ناعم أثناء التلفت ثم يعتدل
      const env = smoothstep(0.4, 0.5, u) * (1 - smoothstep(0.66, 0.76, u));
      const tilt = Math.sin((u - 0.4) * 19) * 6 * env;
      // تمدد خفيف أثناء الصعود الأخير وانضغاط حين تستقر
      const stretch = 1 + 0.05 * bump(u, 0.8, 0.05) - 0.04 * bump(u, 0.9, 0.04);
      return {
        offset: u,
        opacity: Math.min(1, u / 0.05),
        translate: `${ox * px + lx * side}px ${oy * px + ly * side}px`,
        transform: `rotate(${tilt + (lx || ly) * 7 * away * (1 - smoothstep(0.7, 0.95, u))}deg) scale(${1 / Math.sqrt(stretch)}, ${stretch})`,
        easing: 'linear',
      };
    });
    this.running = this.el.animate(frames, { duration: ms });
  }

  private greet(): void {
    this.reveal('greet');
    this.schedule();
  }

  /** بعد أن تُخبَّأ: تغطس، ثم تحاول الخروج متمسّكة بالحافة وتغلب في النهاية. */
  /** هبوط: انضغاط ثم تمدد وارتداد بسيط، تسلّم، ثم تحاول التمسّك بالحافة. */
  private land(): void {
    this.stage.play('hello', 1500);
    if (!this.still && typeof this.el.animate === 'function') {
      const frames = Array.from({ length: 41 }, (_, i) => {
        const u = i / 40;
        const k = Math.exp(-4.5 * u) * Math.cos(u * 13);
        // انضغاط عمودي أولاً ثم يتأرجح حول الحجم الطبيعي
        return { offset: u, transform: `scale(${1 + 0.12 * k}, ${1 - 0.2 * k})`, easing: 'linear' };
      });
      this.el.animate(frames, { duration: 700 });
    }
    setTimeout(() => this.docked && !this.dragging && this.regrip(), 1500);
  }

  private regrip(): void {
    this.slide(
      [
        [0, 0],
        [0.12, 46],
        [0.3, 46],
        [0.44, 22],
        [0.52, 34],
        [0.66, 8],
        [0.74, 22],
        [0.88, -4],
        [1, 0],
      ],
      2800,
    );
    this.stage.play('grip', 2800);
  }

  /** كل بضع ثوانٍ تطلّ أكثر أو تسلّم لتلفت الانتباه، ما دامت على الحافة ولا أحد يلمسها. */
  private schedule(): void {
    clearTimeout(this.idle);
    if (!this.docked || this.still) return;
    this.idle = setTimeout(() => {
      if (!this.docked || this.dragging || this.panelOpen()) return this.schedule();
      this.act();
      this.schedule();
    }, 3200 + Math.random() * 3600);
  }

  /** حركة ملتوية على الحافة: نقاط إزاحة + ميلان اختياري (درجات، عدد الذبذبات). */
  private shift(pts: number[], ms: number, tilt?: [number, number]): void {
    if (this.still || typeof this.el.animate !== 'function') return;
    const [ox, oy] = this.outward();
    const [lx, ly] = this.lateral();
    this.running?.cancel();
    const frames = curve(pts.map((v) => [0, v] as [number, number]), 80).map((f) => ({
      offset: f.offset,
      translate: `${ox * f.v + lx * f.v * 0.7}px ${oy * f.v + ly * f.v * 0.7}px`,
      transform: tilt ? `rotate(${tilt[0] * Math.sin(f.offset * Math.PI * 2 * tilt[1]) * Math.sin(f.offset * Math.PI)}deg)` : 'none',
      easing: 'linear',
    }));
    this.running = this.el.animate(frames, { duration: ms });
  }

  /** قفزة عمودية بسيطة في المكان (للشخصية المفتوحة خارج الحافة). */
  private hop(pts: number[], ms: number): void {
    if (this.still || typeof this.el.animate !== 'function') return;
    const frames = curve(pts.map((v) => [0, v] as [number, number]), 60).map((f) => ({
      offset: f.offset,
      translate: `0px ${f.v}px`,
      easing: 'linear',
    }));
    this.running = this.el.animate(frames, { duration: ms });
  }

  /** وهي ظاهرة بالكامل تلعب من وقت لآخر: تضحك، تدور حول نفسها، أو تقفز فرحاً. */
  private frolic(): void {
    clearTimeout(this.fun);
    if (this.still) return;
    this.fun = setTimeout(() => {
      const cue = this.stage.cue();
      const busy = !!cue && performance.now() - cue.at < cue.ms;
      if (!this.docked && !this.dragging && !this.panelOpen() && !busy) {
        const kind = (['giggle', 'spin', 'hello'] as const)[Math.floor(Math.random() * 3)];
        this.stage.play(kind, kind === 'spin' ? 1500 : 1800);
        this.hop(kind === 'spin' ? [0, -16, -4, 0] : [0, -10, 0, -7, 0], kind === 'spin' ? 1500 : 1100);
      }
      this.frolic();
    }, 6500 + Math.random() * 6500);
  }

  /** تختار حركة مختلفة في كل مرة (لا تكرر الأخيرة) حتى لا تبدو آلية. */
  private act(): void {
    const moves: [string, () => void][] = [
      ['lookout', () => { this.shift([0, 8, 30, 30, 30, 30, 12, 0], 3000, [6, 2]); this.stage.play('peek', 2800); }],
      ['wave', () => this.reveal('greet')],
      ['duck', () => { this.shift([0, 6, 40, 52, 52, 40, 10, -10, 0], 2600); this.stage.play('peek', 2400); }],
      ['curious', () => { this.shift([0, 10, 18, 18, 18, 10, 0], 2600, [11, 1.5]); this.stage.play('peek', 2400); }],
      ['bounce', () => { this.shift([0, -14, 0, -9, 0, -4, 0], 1300); this.stage.play('hello', 1500); }],
      ['grip', () => this.regrip()],
      ['sneak', () => { this.shift([0, 22, 22, 4, 4, -6, 0], 3200, [4, 1]); this.stage.play('peek', 2600); }],
    ];
    const pool = moves.filter(([name]) => name !== this.lastAct);
    const [name, run] = pool[Math.floor(Math.random() * pool.length)];
    this.lastAct = name;
    run();
  }

  private hurt(nx: number, ny: number): void {
    const now = performance.now();
    if (now - this.hurtAt < 1400) return;
    this.hurtAt = now;
    this.stage.play('hurt', 1200);
    if (this.still || typeof this.el.animate !== 'function') return;
    // اهتزاز يخبو على محور الاصطدام (يدفعها الحائط للخلف)
    const frames = Array.from({ length: 41 }, (_, i) => {
      const u = i / 40;
      const a = -16 * Math.exp(-5 * u) * Math.cos(u * 18);
      return { offset: u, translate: `${nx * a}px ${-ny * a}px`, easing: 'linear' };
    });
    this.el.animate(frames, { duration: 650 });
  }

  private refit(): void {
    if (this.docked) {
      if (this.panelOpen()) return this.popOut();
      const p = dockPlace(this.docked, this.view(), this.size());
      this.put(p);
      return;
    }
    this.put(this.clamped(this.current()));
  }

  // ===== السحب =====

  protected down(e: PointerEvent): void {
    if (e.button !== 0) return;
    this.stopGlide();
    this.swallow = false;
    this.dragging = false;
    this.wall = false;
    this.start = { x: e.clientX, y: e.clientY, pos: this.current(), id: e.pointerId };
    this.last = { x: e.clientX, y: e.clientY, t: performance.now(), speed: 0 };
  }

  protected move(e: PointerEvent): void {
    const s = this.start;
    if (!s || e.pointerId !== s.id) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (!this.dragging) {
      if (Math.hypot(dx, dy) < THRESHOLD) return;
      this.dragging = true;
      this.el.setPointerCapture?.(e.pointerId);
      this.el.style.cursor = 'grabbing';
      this.running?.cancel();
      if (this.docked) {
        // تُسحب من الحافة: تتمركز الشخصية تحت المؤشر
        const dock = this.size();
        const pos = { left: e.clientX - dock.w / 2, bottom: window.innerHeight - e.clientY - CHAR_H / 2 };
        this.free(this.clamped(pos), false);
        s.pos = this.current();
        s.x = e.clientX;
        s.y = e.clientY;
        this.last = { x: e.clientX, y: e.clientY, t: performance.now(), speed: 0 };
        return;
      }
    }
    // سرعة المؤشر بين حدثين (بكسل/ملّي ثانية)
    const now = performance.now();
    const dt = Math.max(1, now - this.last.t);
    const speed = Math.hypot(e.clientX - this.last.x, e.clientY - this.last.y) / dt;
    const px = this.last.x;
    const py = this.last.y;
    this.last = { x: e.clientX, y: e.clientY, t: now, speed: Math.max(speed, this.last.speed * 0.6) };
    this.stage.drag.vx = (e.clientX - px) / dt;
    this.stage.drag.vy = (e.clientY - py) / dt;
    this.stage.drag.at = now;

    const wanted = { left: s.pos.left + dx, bottom: s.pos.bottom - dy };
    const next = this.clamped(wanted);
    const hit = Math.abs(wanted.left - next.left) > 2 || Math.abs(wanted.bottom - next.bottom) > 2;
    if (hit && !this.wall && this.last.speed > 0.4) {
      const o = overshoot(wanted, next);
      this.hurt(o.x, o.y);
    }
    this.wall = hit;
    this.put(next);
  }

  protected up(e: PointerEvent): void {
    const s = this.start;
    if (!s || e.pointerId !== s.id) return;
    this.start = null;
    if (!this.dragging) return;
    this.dragging = false;
    this.swallow = true;
    this.el.style.cursor = 'grab';
    if (this.el.hasPointerCapture?.(e.pointerId)) this.el.releasePointerCapture(e.pointerId);
    setTimeout(() => (this.swallow = false), 0);
    // تُركت عند الحافة وهي مغلقة: تُخبَّأ جزئياً ثم تحاول العودة
    const near = this.panelOpen() ? null : nearestEdge(this.current(), this.view(), this.size());
    if (near) {
      this.dock(near, true);
    }
  }

  protected key(e: KeyboardEvent): void {
    const d: Record<string, [number, number]> = {
      ArrowLeft: [-STEP, 0],
      ArrowRight: [STEP, 0],
      ArrowUp: [0, STEP],
      ArrowDown: [0, -STEP],
    };
    const move = d[e.key];
    if (!move) return;
    e.preventDefault();
    if (this.docked) this.popOut();
    const c = this.current();
    this.put(this.clamped({ left: c.left + move[0], bottom: c.bottom + move[1] }));
  }
}
