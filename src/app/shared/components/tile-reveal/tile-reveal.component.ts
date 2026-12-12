import {
  afterNextRender,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  inject,
  input,
  signal,
  viewChild,
  viewChildren,
} from '@angular/core';
import { RouterLink } from '@angular/router';

export interface TileRevealItem {
  id: string;
  /** صورة تظهر قبل التشغيل وعند غياب الفيديو. */
  poster: string;
  /** مسار فيديو MP4 اختياري؛ إن لم يوجد ملفه تُعرض الصورة. */
  video?: string;
}

interface Slot {
  /** مواضع كنسبة مئوية من مساحة المشهد. */
  x: number;
  y: number;
  w: number;
  h: number;
}

/** مواضع المربعات حول العنوان في المنتصف. */
const WIDE: Slot[] = [
  { x: 3, y: 13, w: 20, h: 34 },
  { x: 26, y: 12, w: 16, h: 22 },
  { x: 60, y: 12, w: 17, h: 24 },
  { x: 79, y: 14, w: 18, h: 34 },
  { x: 4, y: 56, w: 17, h: 36 },
  { x: 24, y: 68, w: 18, h: 26 },
  { x: 58, y: 66, w: 20, h: 28 },
  { x: 80, y: 54, w: 16, h: 38 },
];
const NARROW: Slot[] = [
  { x: 5, y: 12, w: 28, h: 20 },
  { x: 36, y: 11, w: 26, h: 15 },
  { x: 66, y: 13, w: 29, h: 21 },
  { x: 5, y: 68, w: 29, h: 26 },
  { x: 37, y: 74, w: 26, h: 20 },
  { x: 67, y: 66, w: 28, h: 28 },
];

const clamp = (v: number, min = 0, max = 1) => Math.min(max, Math.max(min, v));
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

/**
 * مشهد مثبّت يتحرك بالتمرير: مربعات الفيديو تطير من أطراف الشاشة إلى أماكنها حول العنوان
 * ثم يظهر العنوان في المنتصف. الفيديو يعمل صامتاً ما دام المربع ظاهراً. مع «تقليل الحركة»
 * يُعرض المشهد مكتملاً بدون حركة ولا تشغيل تلقائي. فكرته مقتبسة من Tile Reveal (React Bits).
 */
@Component({
  selector: 'app-tile-reveal',
  imports: [RouterLink],
  template: `
    <section #scene class="scene" [attr.aria-label]="title()">
      <div #pin class="pin">
        @for (t of tiles(); track t.item.id) {
          <div
            #tile
            class="tile"
            aria-hidden="true"
            [style.left.%]="t.slot.x"
            [style.top.%]="t.slot.y"
            [style.width.%]="t.slot.w"
            [style.height.%]="t.slot.h"
          >
            @if (t.item.video && !failed().has(t.item.id)) {
              <video
                [src]="t.item.video"
                [poster]="t.item.poster"
                muted
                loop
                playsinline
                preload="none"
                (error)="fail(t.item.id)"
              ></video>
            } @else {
              <img [src]="t.item.poster" alt="" decoding="async" draggable="false" />
            }
          </div>
        }
        <div #copy class="copy">
          <h2>{{ title() }}</h2>
          @if (text()) {
            <p>{{ text() }}</p>
          }
          @if (ctaLabel() && ctaLink()) {
            <a class="cta" [routerLink]="ctaLink()">{{ ctaLabel() }}</a>
          }
        </div>
      </div>
    </section>
  `,
  styles: `
    :host {
      display: block;
    }
    .scene {
      position: relative;
      height: 320vh;
    }
    .pin {
      position: sticky;
      top: 0;
      height: 100vh;
      height: 100svh;
      overflow: hidden;
      background: radial-gradient(
        ellipse at 50% 50%,
        color-mix(in srgb, var(--brand-wine, #4c2030) 14%, var(--bg)),
        var(--bg) 70%
      );
    }
    .tile {
      position: absolute;
      overflow: hidden;
      border-radius: 20px;
      background: var(--surface);
      box-shadow: var(--shadow-lg);
      opacity: 0;
      will-change: transform, opacity;
    }
    .tile video,
    .tile img {
      display: block;
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    .copy {
      position: absolute;
      inset: 0;
      z-index: 2;
      display: grid;
      align-content: center;
      justify-items: center;
      gap: 14px;
      padding: 0 24px;
      text-align: center;
      opacity: 0;
      will-change: transform, opacity, filter;
      pointer-events: none;
    }
    .copy h2 {
      max-width: 14ch;
      margin: 0;
      font-size: clamp(2.2rem, 6vw, 4.6rem);
      line-height: 1.05;
      letter-spacing: -0.02em;
    }
    .copy p {
      max-width: 38ch;
      margin: 0;
      color: var(--muted);
      font-size: clamp(0.95rem, 1.6vw, 1.1rem);
    }
    .cta {
      margin-top: 6px;
      padding: 12px 26px;
      border-radius: 999px;
      background: var(--primary);
      color: var(--on-primary, #fff);
      font-weight: 600;
      text-decoration: none;
      pointer-events: auto;
    }
    .cta:focus-visible {
      outline: 2px solid var(--primary);
      outline-offset: 3px;
    }
    @media (max-width: 700px) {
      .scene {
        height: 260vh;
      }
      .tile {
        border-radius: 14px;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .scene {
        height: auto;
      }
      .pin {
        position: relative;
        height: min(100svh, 760px);
      }
    }
  `,
})
export class TileRevealComponent {
  readonly items = input.required<TileRevealItem[]>();
  readonly title = input.required<string>();
  readonly text = input('');
  readonly ctaLabel = input('');
  readonly ctaLink = input('');

  private readonly scene = viewChild.required<ElementRef<HTMLElement>>('scene');
  private readonly pin = viewChild.required<ElementRef<HTMLElement>>('pin');
  private readonly copy = viewChild.required<ElementRef<HTMLElement>>('copy');
  private readonly tileEls = viewChildren<ElementRef<HTMLElement>>('tile');

  private readonly narrow = signal(false);
  protected readonly failed = signal<ReadonlySet<string>>(new Set());

  protected readonly tiles = computed(() => {
    const slots = this.narrow() ? NARROW : WIDE;
    return this.items()
      .slice(0, slots.length)
      .map((item, i) => ({ item, slot: slots[i] }));
  });

  private readonly reduced =
    typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  private playing = new Map<number, boolean>();
  private raf = 0;
  private pinSize = { w: 1, h: 1 };

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const measure = () => {
        const r = this.pin().nativeElement.getBoundingClientRect();
        this.pinSize = { w: r.width || 1, h: r.height || 1 };
        this.narrow.set(r.width < 700);
        this.schedule();
      };
      const ro = new ResizeObserver(measure);
      ro.observe(this.pin().nativeElement);
      measure();
      const onScroll = () => this.schedule();
      window.addEventListener('scroll', onScroll, { passive: true });
      destroyRef.onDestroy(() => {
        ro.disconnect();
        window.removeEventListener('scroll', onScroll);
        cancelAnimationFrame(this.raf);
      });
    });
  }

  private schedule(): void {
    if (this.raf) return;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      this.update();
    });
  }

  protected fail(id: string): void {
    this.failed.update((s) => new Set(s).add(id));
  }

  private update(): void {
    const rect = this.scene().nativeElement.getBoundingClientRect();
    const vh = window.innerHeight;
    // يبدأ التقدّم قبل التثبيت بقليل وينتهي عند آخر المشهد
    const span = Math.max(1, rect.height - vh * 0.5);
    const p = this.reduced ? 1 : clamp((vh * 0.5 - rect.top) / span);
    const inView = rect.bottom > 0 && rect.top < vh;
    const { w, h } = this.pinSize;
    const slots = this.narrow() ? NARROW : WIDE;
    const els = this.tileEls();

    els.forEach((ref, i) => {
      const slot = slots[i];
      if (!slot) return;
      const start = i * 0.055;
      const t = this.reduced ? 1 : clamp((p - start) / 0.4);
      const e = easeOut(t);
      // الاتجاه من مركز المشهد إلى المربع، فيطير من الخارج في نفس الاتجاه
      const cx = (slot.x + slot.w / 2) / 100 - 0.5;
      const cy = (slot.y + slot.h / 2) / 100 - 0.5;
      const dx = cx * w * 2.2 * (1 - e);
      const dy = cy * h * 2.2 * (1 - e);
      const rot = (i % 2 ? 1 : -1) * 10 * (1 - e);
      const el = ref.nativeElement;
      el.style.opacity = String(clamp(e * 1.8));
      el.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) rotate(${rot.toFixed(2)}deg) scale(${(0.8 + 0.2 * e).toFixed(3)})`;

      const video = el.querySelector('video');
      if (video) {
        const want = !this.reduced && inView && t > 0.6;
        if (this.playing.get(i) !== want) {
          this.playing.set(i, want);
          if (want) video.play().catch(() => undefined);
          else video.pause();
        }
      }
    });

    const c = clamp((p - 0.5) / 0.3);
    const ce = easeOut(c);
    const copy = this.copy().nativeElement;
    copy.style.opacity = String(ce);
    copy.style.filter = ce < 1 ? `blur(${((1 - ce) * 14).toFixed(1)}px)` : '';
    copy.style.transform = `translate3d(0, ${((1 - ce) * 28).toFixed(1)}px, 0) scale(${(0.94 + 0.06 * ce).toFixed(3)})`;
  }
}
