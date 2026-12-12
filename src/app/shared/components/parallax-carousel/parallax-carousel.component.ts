import { Directionality } from '@angular/cdk/bidi';
import {
  afterNextRender,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
  viewChildren,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';

export interface ParallaxCarouselItem {
  id: string;
  image: string;
  icon: string;
  link: string;
  /** مفاتيح ترجمة العنوان والوصف. */
  titleKey: string;
  textKey: string;
}

const GAP = 18;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/**
 * شريط شرائح عمودية قابل للسحب: الشريحة الوسطى كبيرة والمجاورة أصغر وأخفت، وصورة كل شريحة
 * تنزاح عكس الحركة (بارالاكس). يدعم السحب بالفأرة واللمس مع قصور ذاتي، والأسهم، ولوحة المفاتيح.
 * مقتبس فكرةً من Parallax Carousel (React Bits). مع «تقليل الحركة» ينتقل بدون حركة انسيابية.
 */
@Component({
  selector: 'app-parallax-carousel',
  imports: [MatIconModule, RouterLink, TranslatePipe],
  template: `
    <div
      class="pc"
      role="region"
      aria-roledescription="carousel"
      [attr.aria-label]="label()"
      tabindex="0"
      (keydown)="onKey($event)"
    >
      <div
        #viewport
        class="viewport"
        (pointerdown)="down($event)"
        (pointermove)="move($event)"
        (pointerup)="up($event)"
        (pointercancel)="up($event)"
      >
        <div #track class="track">
          @for (it of items(); track it.id; let i = $index) {
            <a
              #slide
              class="slide"
              role="group"
              aria-roledescription="slide"
              [routerLink]="it.link"
              [attr.aria-label]="i + 1 + ' / ' + items().length"
              [attr.tabindex]="i === active() ? 0 : -1"
              draggable="false"
              (click)="clicked($event)"
              (focus)="goTo(i)"
            >
              <span class="photo"
                ><img [src]="it.image" alt="" draggable="false" decoding="async"
              /></span>
              <span class="shade"></span>
              <span class="top">
                <span class="num">{{ i < 9 ? '0' + (i + 1) : i + 1 }}</span>
                <span class="ico"
                  ><mat-icon aria-hidden="true">{{ it.icon }}</mat-icon></span
                >
              </span>
              <span class="bottom">
                <b>{{ it.titleKey | translate }}</b>
                <small>{{ it.textKey | translate }}</small>
                <span class="go" aria-hidden="true"><mat-icon>arrow_forward</mat-icon></span>
              </span>
            </a>
          }
        </div>
      </div>

      <div class="bar">
        <button
          type="button"
          class="arrow"
          [attr.aria-label]="'home.carousel.prev' | translate"
          [disabled]="active() === 0"
          (click)="goTo(active() - 1)"
        >
          <mat-icon aria-hidden="true">{{ rtl() ? 'chevron_right' : 'chevron_left' }}</mat-icon>
        </button>
        <span class="dots">
          @for (it of items(); track it.id; let i = $index) {
            <button
              type="button"
              class="dot"
              [class.on]="i === active()"
              [attr.aria-label]="i + 1 + ' / ' + items().length"
              [attr.aria-current]="i === active() ? 'true' : null"
              (click)="goTo(i)"
            ></button>
          }
        </span>
        <button
          type="button"
          class="arrow"
          [attr.aria-label]="'home.carousel.next' | translate"
          [disabled]="active() === items().length - 1"
          (click)="goTo(active() + 1)"
        >
          <mat-icon aria-hidden="true">{{ rtl() ? 'chevron_left' : 'chevron_right' }}</mat-icon>
        </button>
      </div>
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .pc {
      outline: none;
    }
    .pc:focus-visible .viewport {
      outline: 2px solid var(--primary);
      outline-offset: 6px;
      border-radius: 24px;
    }
    .viewport {
      position: relative;
      overflow: hidden;
      padding-block: 14px;
      cursor: grab;
      touch-action: pan-y;
      user-select: none;
      -webkit-user-select: none;
    }
    .viewport.drag {
      cursor: grabbing;
    }
    .track {
      display: flex;
      gap: ${GAP}px;
      width: max-content;
      will-change: transform;
    }
    .slide {
      position: relative;
      flex: none;
      width: var(--pc-w, 320px);
      aspect-ratio: 3 / 4;
      overflow: hidden;
      border-radius: 26px;
      color: #fff;
      text-decoration: none;
      background: var(--surface);
      box-shadow: var(--shadow-lg);
      transform-origin: center;
      will-change: transform, filter;
    }
    .slide:focus-visible {
      outline: 2px solid var(--primary);
      outline-offset: 4px;
    }
    .photo {
      position: absolute;
      inset: 0;
      overflow: hidden;
    }
    .photo img {
      position: absolute;
      inset-block: 0;
      inset-inline-start: -10%;
      width: 120%;
      height: 100%;
      object-fit: cover;
      pointer-events: none;
      will-change: transform;
    }
    .shade {
      position: absolute;
      inset: 0;
      background:
        linear-gradient(180deg, rgb(20 8 14 / 0.35), transparent 30%),
        linear-gradient(0deg, rgb(20 8 14 / 0.88), rgb(20 8 14 / 0.25) 48%, transparent 70%);
    }
    .top {
      position: absolute;
      inset: 18px 18px auto;
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    .num {
      font-family: 'Libre Baskerville', Georgia, serif;
      font-size: 0.95rem;
      opacity: 0.85;
    }
    .ico {
      display: grid;
      place-items: center;
      width: 44px;
      height: 44px;
      border-radius: 14px;
      background: rgb(255 255 255 / 0.16);
      backdrop-filter: blur(8px);
    }
    .bottom {
      position: absolute;
      inset: auto 20px 20px;
      display: grid;
      gap: 6px;
      padding-inline-end: 54px;
    }
    .bottom b {
      font-size: 1.35rem;
      line-height: 1.2;
    }
    .bottom small {
      font-size: 0.9rem;
      line-height: 1.5;
      opacity: 0.85;
    }
    .go {
      position: absolute;
      inset-inline-end: 0;
      inset-block-end: 0;
      display: grid;
      place-items: center;
      width: 42px;
      height: 42px;
      border-radius: 999px;
      background: #fff;
      color: var(--brand-wine, #4c2030);
    }
    :host-context([dir='rtl']) .go mat-icon {
      transform: scaleX(-1);
    }
    .bar {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 18px;
      margin-top: 10px;
    }
    .arrow {
      display: grid;
      place-items: center;
      width: 44px;
      height: 44px;
      padding: 0;
      border: 1px solid var(--border);
      border-radius: 999px;
      background: var(--surface);
      color: var(--primary);
      cursor: pointer;
      transition:
        background 0.2s ease,
        opacity 0.2s ease;
    }
    .arrow:hover:not(:disabled) {
      background: var(--primary-soft);
    }
    .arrow:disabled {
      opacity: 0.35;
      cursor: default;
    }
    .arrow:focus-visible,
    .dot:focus-visible {
      outline: 2px solid var(--primary);
      outline-offset: 2px;
    }
    .dots {
      display: flex;
      gap: 8px;
    }
    .dot {
      width: 8px;
      height: 8px;
      padding: 0;
      border: 0;
      border-radius: 999px;
      background: var(--border);
      cursor: pointer;
      transition:
        width 0.3s ease,
        background 0.3s ease;
    }
    .dot.on {
      width: 26px;
      background: var(--primary);
    }
    @media (max-width: 640px) {
      .slide {
        border-radius: 22px;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .dot {
        transition: none;
      }
    }
  `,
})
export class ParallaxCarouselComponent {
  readonly items = input.required<ParallaxCarouselItem[]>();
  readonly label = input('');

  private readonly viewport = viewChild.required<ElementRef<HTMLElement>>('viewport');
  private readonly track = viewChild.required<ElementRef<HTMLElement>>('track');
  private readonly slides = viewChildren<ElementRef<HTMLElement>>('slide');
  private readonly dir = inject(Directionality);

  protected readonly active = signal(0);
  protected rtl = () => this.dir.valueSignal() === 'rtl';

  private pos = 0; // موضع عشري بوحدة الشرائح
  private target = 0;
  private vw = 0; // عرض نافذة العرض
  private sw = 320; // عرض الشريحة
  private raf = 0;
  private lastT = 0;
  private reduced =
    typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  // سحب
  private dragging = false;
  private moved = false;
  private startX = 0;
  private lastX = 0;
  private lastMoveT = 0;
  private velocity = 0; // شريحة/ثانية
  private pointerId = -1;

  // حركة انجراف بطيئة تلقائية: المحتوى يتحرك من اليسار إلى اليمين ثم يرتد بهدوء
  private driftRaf = 0;
  private driftDir = -1; // -1: المحتوى يتجه نحو اليمين (في الاتجاه المعتاد)
  private hovering = false;
  private inView = false;
  private resumeAt = 0;

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const vp = this.viewport().nativeElement;
      const ro = new ResizeObserver(() => this.measure());
      ro.observe(vp);
      // نبدأ من النهاية حتى يتحرك المحتوى نحو اليمين فور التشغيل
      if (!this.reduced) {
        this.pos = this.target = this.sign > 0 ? this.max() : 0;
        this.driftDir = -this.sign;
      }
      this.measure();
      const io = new IntersectionObserver(([en]) => (this.inView = en.isIntersecting), {
        threshold: 0.2,
      });
      io.observe(vp);
      const host = vp.parentElement ?? vp;
      const enter = () => (this.hovering = true);
      const leave = () => (this.hovering = false);
      host.addEventListener('pointerenter', enter);
      host.addEventListener('pointerleave', leave);
      host.addEventListener('focusin', enter);
      host.addEventListener('focusout', leave);
      this.startDrift();
      destroyRef.onDestroy(() => {
        ro.disconnect();
        io.disconnect();
        host.removeEventListener('pointerenter', enter);
        host.removeEventListener('pointerleave', leave);
        host.removeEventListener('focusin', enter);
        host.removeEventListener('focusout', leave);
        cancelAnimationFrame(this.raf);
        cancelAnimationFrame(this.driftRaf);
      });
    });
  }

  private get sign(): number {
    return this.rtl() ? -1 : 1;
  }

  private get step(): number {
    return this.sw + GAP;
  }

  /** كم بكسل يتحرك المسار لكل خطوة (شريحة) في الترتيب. */
  private get stepPx(): number {
    const n = this.items().length;
    const travel = Math.max(0, n * this.sw + Math.max(0, n - 1) * GAP - this.vw);
    return n > 1 && travel > 0 ? travel / (n - 1) : this.step;
  }

  private max(): number {
    return Math.max(0, this.items().length - 1);
  }

  private measure(): void {
    const vp = this.viewport().nativeElement;
    this.vw = vp.clientWidth;
    // الشريحة أكبر على الشاشات العريضة، بحيث يزيد عرض المسار دائماً عن النافذة ويبقى ما يُسحب
    const n = Math.max(1, this.items().length);
    const fill = (this.vw * 1.12 - (n - 1) * GAP) / n;
    this.sw = clamp(
      Math.round(Math.max(this.vw * 0.3, fill, this.vw < 700 ? this.vw * 0.62 : 0)),
      230,
      520,
    );
    vp.style.setProperty('--pc-w', `${this.sw}px`);
    this.render();
  }

  private render(): void {
    const s = this.sign;
    const n = this.items().length;
    const trackW = n * this.sw + Math.max(0, n - 1) * GAP;
    // من أول الشريط (الشريحة الأولى ملاصقة للحافة) إلى آخره بخطوات متساوية، فلا فراغ على الأطراف
    const travel = Math.max(0, trackW - this.vw);
    const tx = travel === 0 ? (this.vw - trackW) / 2 : -(this.pos / Math.max(1, n - 1)) * travel;
    this.track().nativeElement.style.transform = `translate3d(${(s * tx).toFixed(2)}px, 0, 0)`;
    this.slides().forEach((ref, i) => {
      // البعد الفعلي عن منتصف النافذة بوحدة الشرائح (يشمل أثر القصّ عند الأطراف)
      const d = (i * this.step + this.sw / 2 + tx - this.vw / 2) / this.step;
      const a = Math.min(Math.abs(d), 1);
      const el = ref.nativeElement;
      el.style.transform = `scale(${(1 - 0.12 * a).toFixed(3)})`;
      el.style.filter = `brightness(${(1 - 0.38 * a).toFixed(3)}) saturate(${(1 - 0.25 * a).toFixed(3)})`;
      const img = el.querySelector('img');
      if (img) img.style.transform = `translate3d(${(s * -d * this.sw * 0.08).toFixed(1)}px, 0, 0)`;
    });
    const near = clamp(Math.round(this.pos), 0, this.max());
    if (near !== this.active()) this.active.set(near);
  }

  private animate(): void {
    if (this.raf) return;
    this.lastT = performance.now();
    const tick = (now: number) => {
      this.raf = 0;
      const dt = Math.min(0.05, (now - this.lastT) / 1000);
      this.lastT = now;
      if (this.reduced) {
        this.pos = this.target;
      } else {
        // اقتراب أُسّي من الهدف
        this.pos += (this.target - this.pos) * (1 - Math.exp(-dt * 11));
        if (Math.abs(this.target - this.pos) < 0.002) this.pos = this.target;
      }
      this.render();
      if (this.pos !== this.target) this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  private startDrift(): void {
    if (this.reduced) return;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const idle =
        this.inView &&
        !this.hovering &&
        !this.dragging &&
        !this.raf &&
        now >= this.resumeAt &&
        !document.hidden &&
        this.max() > 0;
      if (idle) {
        const speed = 0.16; // شريحة في الثانية تقريباً
        let next = this.pos + this.driftDir * speed * dt;
        if (next <= 0) {
          next = 0;
          this.driftDir = 1;
        } else if (next >= this.max()) {
          next = this.max();
          this.driftDir = -1;
        }
        this.pos = this.target = next;
        this.render();
      }
      this.driftRaf = requestAnimationFrame(tick);
    };
    this.driftRaf = requestAnimationFrame(tick);
  }

  private pauseDrift(): void {
    this.resumeAt = performance.now() + 4000;
  }

  protected goTo(i: number): void {
    this.pauseDrift();
    this.target = clamp(i, 0, this.max());
    this.animate();
  }

  protected down(e: PointerEvent): void {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    this.dragging = true;
    this.pauseDrift();
    this.moved = false;
    this.startX = this.lastX = e.clientX;
    this.lastMoveT = performance.now();
    this.velocity = 0;
    this.pointerId = e.pointerId;
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.target = this.pos;
  }

  protected move(e: PointerEvent): void {
    if (!this.dragging || e.pointerId !== this.pointerId) return;
    if (!this.moved) {
      if (Math.abs(e.clientX - this.startX) < 6) return;
      this.moved = true;
      this.viewport().nativeElement.classList.add('drag');
      this.viewport().nativeElement.setPointerCapture(e.pointerId);
    }
    const dx = e.clientX - this.lastX;
    const now = performance.now();
    const dt = Math.max(1, now - this.lastMoveT) / 1000;
    this.lastX = e.clientX;
    this.lastMoveT = now;
    const dPos = (-this.sign * dx) / this.stepPx;
    // مقاومة عند الأطراف
    const over = this.pos < 0 || this.pos > this.max();
    this.pos = clamp(this.pos + dPos * (over ? 0.4 : 1), -0.4, this.max() + 0.4);
    this.velocity = this.velocity * 0.6 + (dPos / dt) * 0.4;
    this.target = this.pos;
    this.render();
  }

  protected up(e: PointerEvent): void {
    if (!this.dragging || e.pointerId !== this.pointerId) return;
    this.dragging = false;
    const vp = this.viewport().nativeElement;
    vp.classList.remove('drag');
    if (vp.hasPointerCapture(e.pointerId)) vp.releasePointerCapture(e.pointerId);
    this.pauseDrift();
    if (!this.moved) return;
    // اقذف حسب السرعة ثم الصق بأقرب شريحة
    const projected = this.pos + clamp(this.velocity * 0.12, -1, 1);
    this.target = clamp(Math.round(projected), 0, this.max());
    this.animate();
  }

  protected clicked(e: MouseEvent): void {
    // لا نفتح الرابط بعد سحب
    if (this.moved) {
      e.preventDefault();
      e.stopPropagation();
      this.moved = false;
    }
  }

  protected onKey(e: KeyboardEvent): void {
    const s = this.sign;
    if (e.key === 'ArrowRight') this.goTo(this.active() + s);
    else if (e.key === 'ArrowLeft') this.goTo(this.active() - s);
    else return;
    e.preventDefault();
  }
}
