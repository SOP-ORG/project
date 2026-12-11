import { Directionality } from '@angular/cdk/bidi';
import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';

export interface VideoMasonryItem {
  id: string;
  /** صورة الغلاف: تظهر قبل التشغيل وعند غياب الفيديو. */
  poster: string;
  /** مسار الفيديو (MP4). اختياري: بدونه أو إن فشل تحميله تُعرض الصورة فقط. */
  video?: string;
  /** أبعاد الفيديو/الصورة الأصلية لحساب الارتفاع قبل التحميل. */
  width: number;
  height: number;
  title?: string;
  description?: string;
  /** رابط اختياري يظهر زراً داخل العارض. */
  link?: string;
}

interface Tile {
  item: VideoMasonryItem;
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * شبكة Masonry لفيديوهات قصيرة: كل بطاقة تُشغَّل صامتة تلقائياً ما دامت ظاهرة (وتتوقف عند خروجها)،
 * وبالنقر يفتح عارض بحجم كامل مع أسهم و Esc. مقتبسة فكرةً من React Bits Masonry.
 * بلا سحب لإعادة الترتيب. تحترم «تقليل الحركة»: لا تشغيل تلقائي ولا انتقالات.
 */
@Component({
  selector: 'app-video-masonry',
  imports: [MatIconModule, RouterLink, TranslatePipe],
  host: { '(document:keydown)': 'onKey($event)' },
  template: `
    <div
      #root
      class="vm"
      role="list"
      [style.height.px]="layout().height"
      [style.--vm-radius.px]="radius()"
    >
      @for (t of layout().tiles; track t.item.id; let i = $index) {
        <div
          class="tile"
          role="listitem"
          [attr.data-id]="t.item.id"
          [style.width.px]="t.w"
          [style.height.px]="t.h"
          [style.transform]="move(t)"
        >
          <button
            type="button"
            class="card"
            [class.in]="shown().has(t.item.id)"
            [style.--d]="(i % 8) * 70 + 'ms'"
            [attr.aria-label]="t.item.title || ('home.videos.open' | translate)"
            (click)="open(i)"
          >
            @if (t.item.video && !failed().has(t.item.id)) {
              <video
                class="media"
                [src]="t.item.video"
                [poster]="t.item.poster"
                muted
                loop
                playsinline
                preload="none"
                (error)="fail(t.item.id)"
              ></video>
            } @else {
              <img
                class="media"
                [src]="t.item.poster"
                alt=""
                loading="lazy"
                decoding="async"
                draggable="false"
              />
            }
            @if (t.item.title || t.item.description) {
              <span class="cap">
                @if (t.item.title) {
                  <b>{{ t.item.title }}</b>
                }
                @if (t.item.description) {
                  <small>{{ t.item.description }}</small>
                }
              </span>
            }
          </button>
        </div>
      }
    </div>

    @if (current(); as cur) {
      <div class="box" role="dialog" aria-modal="true" [attr.aria-label]="cur.title || ''">
        <div class="backdrop" (click)="close()"></div>
        <figure class="stage" [style.aspect-ratio]="cur.width + ' / ' + cur.height">
          @if (cur.video && !failed().has(cur.id)) {
            <video
              [src]="cur.video"
              [poster]="cur.poster"
              controls
              autoplay
              loop
              playsinline
              (error)="fail(cur.id)"
            ></video>
          } @else {
            <img [src]="cur.poster" [alt]="cur.title || ''" />
          }
          @if (cur.title || cur.description || cur.link) {
            <figcaption>
              <span>
                @if (cur.title) {
                  <b>{{ cur.title }}</b>
                }
                @if (cur.description) {
                  <small>{{ cur.description }}</small>
                }
              </span>
              @if (cur.link) {
                <a [routerLink]="cur.link" (click)="close()">
                  {{ 'home.videos.visit' | translate }}
                  <mat-icon aria-hidden="true">arrow_outward</mat-icon>
                </a>
              }
            </figcaption>
          }
        </figure>
        <button
          #closeBtn
          type="button"
          class="nav close"
          [attr.aria-label]="'home.videos.close' | translate"
          (click)="close()"
        >
          <mat-icon aria-hidden="true">close</mat-icon>
        </button>
        @if (items().length > 1) {
          <button
            type="button"
            class="nav prev"
            [attr.aria-label]="'home.videos.prev' | translate"
            (click)="step(-1)"
          >
            <mat-icon aria-hidden="true">chevron_left</mat-icon>
          </button>
          <button
            type="button"
            class="nav next"
            [attr.aria-label]="'home.videos.next' | translate"
            (click)="step(1)"
          >
            <mat-icon aria-hidden="true">chevron_right</mat-icon>
          </button>
        }
      </div>
    }
  `,
  styles: `
    :host {
      display: block;
    }
    .vm {
      position: relative;
      width: 100%;
    }
    .tile {
      position: absolute;
      top: 0;
      inset-inline-start: 0;
      will-change: transform;
    }
    .card {
      position: relative;
      display: block;
      width: 100%;
      height: 100%;
      padding: 0;
      overflow: hidden;
      border: 1px solid var(--border);
      border-radius: var(--vm-radius, 18px);
      background: var(--surface);
      color: #fff;
      font: inherit;
      text-align: start;
      cursor: pointer;
      isolation: isolate;
      opacity: 0;
      filter: blur(10px);
      transform: translateY(40px) scale(0.97);
      transition:
        opacity 0.6s ease var(--d, 0ms),
        filter 0.6s ease var(--d, 0ms),
        transform 0.7s cubic-bezier(0.2, 0.9, 0.2, 1) var(--d, 0ms),
        box-shadow 0.4s ease;
    }
    .card.in {
      opacity: 1;
      filter: none;
      transform: none;
    }
    .card.in:hover,
    .card.in:focus-visible {
      transform: translateY(-4px);
      box-shadow: var(--shadow-lg);
      transition-delay: 0ms;
    }
    .card:focus-visible {
      outline: 2px solid var(--primary);
      outline-offset: 3px;
    }
    .media {
      display: block;
      width: 100%;
      height: 100%;
      object-fit: cover;
      transition: transform 0.9s cubic-bezier(0.2, 0.8, 0.2, 1);
    }
    .card:hover .media {
      transform: scale(1.06);
    }
    .cap {
      position: absolute;
      inset: auto 0 0;
      display: grid;
      gap: 2px;
      padding: 44px 16px 14px;
      background: linear-gradient(180deg, transparent, rgb(20 8 14 / 0.72));
      opacity: 0;
      transform: translateY(6px);
      transition:
        opacity 0.35s ease,
        transform 0.5s cubic-bezier(0.2, 0.8, 0.2, 1);
    }
    .card:hover .cap,
    .card:focus-visible .cap {
      opacity: 1;
      transform: none;
    }
    @media (hover: none) {
      .cap {
        opacity: 1;
        transform: none;
      }
    }
    .cap b {
      font-size: 0.95rem;
    }
    .cap small {
      font-size: 0.8rem;
      opacity: 0.85;
    }

    .box {
      position: fixed;
      inset: 0;
      z-index: 1000;
      display: grid;
      place-items: center;
      padding: 56px 72px;
      animation: vm-fade 0.25s ease;
    }
    .backdrop {
      position: absolute;
      inset: 0;
      background: rgb(14 6 10 / 0.92);
    }
    .stage {
      position: relative;
      display: grid;
      margin: 0;
      max-width: min(100%, 1100px);
      max-height: 100%;
      border-radius: 14px;
      animation: vm-pop 0.4s cubic-bezier(0.2, 0.9, 0.2, 1);
    }
    .stage video,
    .stage img {
      display: block;
      width: 100%;
      height: 100%;
      max-height: calc(100vh - 170px);
      border-radius: 14px;
      object-fit: contain;
      background: #000;
    }
    figcaption {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      padding: 14px 4px 0;
      color: #fff;
    }
    figcaption span {
      display: grid;
      gap: 2px;
    }
    figcaption small {
      opacity: 0.7;
    }
    figcaption a {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      color: #fff;
      font-weight: 600;
      white-space: nowrap;
      text-decoration: none;
      opacity: 0.85;
    }
    figcaption a:hover {
      opacity: 1;
    }
    figcaption mat-icon {
      width: 18px;
      height: 18px;
      font-size: 18px;
    }
    .nav {
      position: absolute;
      display: grid;
      place-items: center;
      width: 44px;
      height: 44px;
      padding: 0;
      border: 0;
      border-radius: 999px;
      background: rgb(255 255 255 / 0.1);
      box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.14);
      color: #fff;
      cursor: pointer;
    }
    .nav:hover {
      background: rgb(255 255 255 / 0.2);
    }
    .nav:focus-visible {
      outline: 2px solid #fff;
      outline-offset: 2px;
    }
    .close {
      inset-block-start: 16px;
      inset-inline-end: 16px;
    }
    .prev,
    .next {
      inset-block-start: calc(50% - 22px);
    }
    .prev {
      left: 16px;
    }
    .next {
      right: 16px;
    }
    @media (max-width: 640px) {
      .box {
        padding: 64px 12px;
      }
    }
    @keyframes vm-fade {
      from {
        opacity: 0;
      }
    }
    @keyframes vm-pop {
      from {
        opacity: 0;
        transform: scale(0.94);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .card,
      .media,
      .cap {
        transition: none;
      }
      .card {
        opacity: 1;
        filter: none;
        transform: none;
      }
      .box,
      .stage {
        animation: none;
      }
    }
  `,
})
export class VideoMasonryComponent {
  readonly items = input.required<VideoMasonryItem[]>();
  readonly columnWidth = input(250);
  readonly gap = input(14);
  readonly radius = input(18);
  /** يُرسل عند فتح عنصر في العارض. */
  readonly opened = output<VideoMasonryItem>();

  private readonly root = viewChild.required<ElementRef<HTMLElement>>('root');
  private readonly dir = inject(Directionality);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  private readonly width = signal(0);
  protected readonly shown = signal<ReadonlySet<string>>(new Set());
  protected readonly failed = signal<ReadonlySet<string>>(new Set());
  private readonly openIndex = signal<number | null>(null);
  private observer?: IntersectionObserver;
  private restoreFocus: HTMLElement | null = null;

  protected readonly current = computed(() => {
    const i = this.openIndex();
    return i === null ? null : (this.items()[i] ?? null);
  });

  protected readonly layout = computed(() => {
    const width = this.width();
    const gap = this.gap();
    if (!width) return { tiles: [] as Tile[], height: 0 };
    // على الشاشات الضيقة عمودان دائماً بدل عمود واحد طويل
    const count =
      width < 560
        ? 2
        : Math.max(1, Math.floor((width + gap) / (Math.max(120, this.columnWidth()) + gap)));
    const size = (width - gap * (count - 1)) / count;
    const heights: number[] = new Array(count).fill(0);
    const tiles = this.items().map((item) => {
      let col = 0;
      for (let c = 1; c < count; c++) if (heights[c] < heights[col] - 0.5) col = c;
      const h = Math.max(1, size * (item.height / item.width));
      const tile = {
        item,
        x: Math.round(col * (size + gap)),
        y: Math.round(heights[col]),
        w: size,
        h,
      };
      heights[col] += h + gap;
      return tile;
    });
    return { tiles, height: Math.max(0, Math.max(...heights) - gap) };
  });

  private readonly reduced =
    typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  constructor() {
    const destroyRef = inject(DestroyRef);

    afterNextRender(() => {
      const el = this.root().nativeElement;
      const ro = new ResizeObserver(([e]) => this.width.set(Math.round(e.contentRect.width)));
      ro.observe(el);
      this.width.set(Math.round(el.getBoundingClientRect().width));
      this.observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            const id = (entry.target as HTMLElement).dataset['id'];
            if (!id) continue;
            if (entry.isIntersecting && !this.shown().has(id)) {
              this.shown.update((s) => new Set(s).add(id));
            }
            // تشغيل تلقائي صامت ما دامت البطاقة ظاهرة بوضوح، وإيقاف عند الخروج لتوفير المعالج والبيانات
            if (!this.reduced)
              this.play(id, entry.isIntersecting && entry.intersectionRatio >= 0.5);
          }
        },
        { threshold: [0, 0.5], rootMargin: '0px 0px -6% 0px' },
      );
      destroyRef.onDestroy(() => {
        ro.disconnect();
        this.observer?.disconnect();
        document.documentElement.style.removeProperty('overflow');
      });
    });

    // بعد كل إعادة حساب للتخطيط نراقب البطاقات الجديدة
    effect(() => {
      this.layout();
      afterNextRender(
        () => {
          const obs = this.observer;
          if (!obs) return;
          this.root()
            .nativeElement.querySelectorAll<HTMLElement>('.tile')
            .forEach((n) => obs.observe(n));
        },
        { injector: this.injector },
      );
    });

    effect(() => {
      const open = this.current() !== null;
      document.documentElement.style.overflow = open ? 'hidden' : '';
    });
  }

  protected move(t: Tile): string {
    const x = this.dir.valueSignal() === 'rtl' ? -t.x : t.x;
    return `translate3d(${x}px, ${t.y}px, 0)`;
  }

  private videoOf(id: string): HTMLVideoElement | null {
    return this.root().nativeElement.querySelector<HTMLVideoElement>(
      `.tile[data-id="${CSS.escape(id)}"] video`,
    );
  }

  private play(id: string, on: boolean): void {
    const v = this.videoOf(id);
    if (!v) return;
    if (on) v.play().catch(() => undefined);
    else v.pause();
  }

  protected fail(id: string): void {
    this.failed.update((s) => new Set(s).add(id));
  }

  protected open(index: number): void {
    this.restoreFocus = document.activeElement as HTMLElement | null;
    this.openIndex.set(index);
    const item = this.items()[index];
    if (item) this.opened.emit(item);
    queueMicrotask(() =>
      this.host.nativeElement
        .querySelector<HTMLElement>('.nav.close')
        ?.focus({ preventScroll: true }),
    );
  }

  protected close(): void {
    this.openIndex.set(null);
    this.restoreFocus?.focus({ preventScroll: true });
    this.restoreFocus = null;
  }

  protected step(direction: number): void {
    const i = this.openIndex();
    const n = this.items().length;
    if (i === null || n < 2) return;
    this.openIndex.set((i + direction + n) % n);
  }

  protected onKey(event: KeyboardEvent): void {
    if (this.openIndex() === null) return;
    if (event.key === 'Escape') this.close();
    else if (event.key === 'ArrowRight') this.step(this.dir.valueSignal() === 'rtl' ? -1 : 1);
    else if (event.key === 'ArrowLeft') this.step(this.dir.valueSignal() === 'rtl' ? 1 : -1);
  }
}
