import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  NgZone,
} from '@angular/core';
import {
  flapOpen,
  flapPoly,
  introYs,
  makeTear,
  polyD,
  rng,
  XS,
} from '../../../shared/components/footer/footer-tear.utils';

type PaperTone = 'page' | 'soft' | 'wine';
const WIDTH = 1200;
const HEIGHT = 180;

/** Subpixel fibres over a smooth, densely sampled ridge, rather than visible polygon corners. */
function sheetD(ys: number[], width: number, height: number, offsets?: number[]): string {
  const random = rng(641);
  const points: string[] = [];
  for (let i = 0; i < ys.length - 1; i++) {
    const a = ys[Math.max(0, i - 1)];
    const b = ys[i];
    const c = ys[i + 1];
    const d = ys[Math.min(ys.length - 1, i + 2)];
    for (let k = 0; k < 6; k++) {
      const t = k / 6;
      const y =
        0.5 *
        (2 * b +
          (-a + c) * t +
          (2 * a - 5 * b + 4 * c - d) * t * t +
          (-a + 3 * b - 3 * c + d) * t * t * t);
      const x = (XS[i] + (XS[i + 1] - XS[i]) * t) * width;
      const rim = offsets ? offsets[i] + (offsets[i + 1] - offsets[i]) * t : 0;
      points.push(`${x.toFixed(1)} ${(y * height - rim + (random() - 0.5) * 1.1).toFixed(1)}`);
    }
  }
  points.push(
    `${(XS[ys.length - 1] * width).toFixed(1)} ${(ys[ys.length - 1] * height - (offsets?.[ys.length - 1] ?? 0)).toFixed(1)}`,
  );
  return `M-20 -20L${width + 20} -20L${points.reverse().join('L')}Z`;
}

/** The footer's paper material, re-torn at each chapter; content never waits behind an overlay. */
@Component({
  selector: 'app-section-transition',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    'aria-hidden': 'true',
    '[style.--paper-from]': 'tone(from())',
    '[style.--paper-to]': 'tone(to())',
  },
  template: `
    @if (motion() === 'paper') {
      <div class="paper-scene">
        <svg
          #paper
          class="paper"
          viewBox="0 0 1200 180"
          preserveAspectRatio="none"
          focusable="false"
        >
          <defs>
            <linearGradient [attr.id]="id + '-curl'" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" class="curl-shade" />
              <stop offset=".38" class="curl-light" />
              <stop offset="1" class="curl-tip" />
            </linearGradient>
          </defs>
          <rect width="1200" height="180" class="lower-page" />
          <g class="paper-edge">
            <path data-backing class="paper-backing" [attr.d]="backing()" />
            <path data-rim class="paper-rim" [attr.d]="rim()" />
            <path data-sheet class="paper-sheet" [attr.d]="sheet()" />
            @for (path of flaps(); track $index) {
              <path
                data-flap
                class="paper-curl"
                [attr.d]="path"
                [attr.fill]="'url(#' + id + '-curl)'"
              />
            }
            <path data-fibres class="paper-fibres" [attr.d]="fibres()" />
          </g>
        </svg>
      </div>
    }
  `,
  styleUrl: './section-transition.scss',
})
export class SectionTransitionComponent {
  readonly target = input.required<string>();
  readonly motion = input<'paper' | 'cascade' | 'image' | 'lift' | 'steps'>('cascade');
  readonly from = input<PaperTone>('page');
  readonly to = input<PaperTone>('page');
  private static count = 0;
  protected readonly id = `home-paper-${SectionTransitionComponent.count++}`;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly zone = inject(NgZone);
  protected readonly tear = computed(() => {
    const seed = [...this.target()].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 29);
    const tear = makeTear(seed);
    const random = rng(seed + 11);
    return {
      ...tear,
      // A broad, irregular rip rather than the footer's taller central mountain.
      ys: tear.ys.map(
        (y, i) => 0.34 + y * 0.36 + Math.sin(i * 1.7) * 0.012 + (random() - 0.5) * 0.02,
      ),
      flaps: tear.flaps.map((flap) => ({ ...flap, len: flap.len * 0.5 })),
    };
  });
  protected readonly sheet = computed(() => sheetD(this.tear().ys, WIDTH, HEIGHT, this.tear().rim));
  protected readonly rim = computed(() => sheetD(this.tear().ys, WIDTH, HEIGHT));
  protected readonly backing = computed(() =>
    sheetD(
      this.tear().ys.map((y, i) => y + 0.03 + Math.sin(i * 0.13) * 0.01),
      WIDTH,
      HEIGHT,
    ),
  );
  protected readonly flaps = computed(() =>
    this.tear().flaps.map((flap) => polyD(flapPoly(this.tear().ys, flap, WIDTH, HEIGHT, 1))),
  );
  protected readonly fibres = computed(() => this.fibrePath(this.tear().ys));

  protected tone(value: PaperTone): string {
    return value === 'wine'
      ? 'var(--brand-wine)'
      : value === 'soft'
        ? 'var(--neutral-soft)'
        : 'var(--bg)';
  }

  private fibrePath(ys: number[]): string {
    return ys
      .flatMap((y, i) =>
        i % 3
          ? []
          : [
              `M${(XS[i] * WIDTH).toFixed(1)} ${(y * HEIGHT - 2).toFixed(1)}l${i % 2 ? 2 : -2} ${4 + (i % 7)}`,
            ],
      )
      .join('');
  }

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() =>
      this.zone.runOutsideAngular(() => {
        const svg = this.host.querySelector('svg');
        const section = document.getElementById(this.target());
        if (!section) return;
        const media = window.matchMedia('(prefers-reduced-motion: reduce)');
        let frame = 0;
        const animations: Animation[] = [];
        let observer: IntersectionObserver | null = null;
        let mutations: MutationObserver | null = null;
        const tear = this.tear();
        const paint = (progress: number) => {
          if (!svg) return;
          const ys = introYs(tear, progress);
          svg.querySelector('[data-sheet]')?.setAttribute('d', sheetD(ys, WIDTH, HEIGHT, tear.rim));
          svg.querySelector('[data-rim]')?.setAttribute('d', sheetD(ys, WIDTH, HEIGHT));
          svg.querySelector('[data-backing]')?.setAttribute(
            'd',
            sheetD(
              ys.map((y, i) => y + 0.03 + Math.sin(i * 0.13) * 0.01),
              WIDTH,
              HEIGHT,
            ),
          );
          svg
            .querySelectorAll('[data-flap]')
            .forEach((path, i) =>
              path.setAttribute(
                'd',
                polyD(
                  flapPoly(
                    ys,
                    tear.flaps[i],
                    WIDTH,
                    HEIGHT,
                    flapOpen(tear, tear.flaps[i], progress),
                  ),
                ),
              ),
            );
          svg.querySelector('[data-fibres]')?.setAttribute('d', this.fibrePath(ys));
        };
        const settle = () => {
          cancelAnimationFrame(frame);
          frame = 0;
          paint(1);
          animations.forEach((animation) => animation.cancel());
        };
        const rip = () => {
          this.host.dataset['paperRevealed'] = 'true';
          if (media.matches || document.hidden) return;
          const start = performance.now();
          const tick = (now: number) => {
            const progress = Math.min(1, (now - start) / 1050);
            if (media.matches || document.hidden) {
              settle();
              return;
            }
            paint(progress);
            frame = progress < 1 ? requestAnimationFrame(tick) : 0;
          };
          frame = requestAnimationFrame(tick);
        };
        const animate = (element: Element, frames: Keyframe[], delay = 0, duration = 700) => {
          animations.push(
            element.animate(frames, {
              duration,
              delay,
              easing: 'cubic-bezier(.16,1,.3,1)',
              // No backwards fill: cards remain usable before their turn.
            }),
          );
        };
        const rtl = document.documentElement.dir === 'rtl';
        const mode = this.motion();
        const selector =
          mode === 'image'
            ? '.service-mood, .inspiration-shot'
            : mode === 'steps'
              ? '.steps > li'
              : mode === 'cascade'
                ? '.market-grid > :not(.card-skeleton), .package-grid > *, .jordan-card'
                : mode === 'lift'
                  ? '.popular-list > li, .company-grid > *, .jordan-card'
                  : '.planning-copy, .planning-tools > li';
        const seen = new WeakSet<Element>();
        const refresh = () => {
          if (media.matches) return;
          section.querySelectorAll(selector).forEach((element) => {
            if (seen.has(element)) return;
            seen.add(element);
            observer?.observe(element);
          });
        };
        if (!media.matches && typeof IntersectionObserver !== 'undefined') {
          observer = new IntersectionObserver(
            (entries) => {
              for (const entry of entries) {
                if (!entry.isIntersecting || media.matches) continue;
                observer?.unobserve(entry.target);
                if (entry.target === this.host) {
                  rip();
                  continue;
                }
                const element = entry.target;
                const index = Array.from(section.querySelectorAll(selector)).indexOf(element);
                const delay = Math.min(Math.max(index, 0) * 75, 225);
                if (mode === 'image') {
                  const gallery = element.classList.contains('inspiration-shot');
                  animate(
                    element,
                    [
                      {
                        clipPath: gallery
                          ? 'inset(0 0 85% 0 round 12px)'
                          : rtl
                            ? 'inset(0 0 0 90% round 12px)'
                            : 'inset(0 90% 0 0 round 12px)',
                      },
                      { clipPath: 'inset(0 0 0 0 round 12px)' },
                    ],
                    delay,
                    950,
                  );
                  element
                    .querySelectorAll('img')
                    .forEach((image) =>
                      animate(
                        image,
                        [{ transform: 'scale(1.07)' }, { transform: 'scale(1)' }],
                        delay,
                        1100,
                      ),
                    );
                } else if (mode === 'steps') {
                  animate(
                    element,
                    [
                      { transform: `translateX(${rtl ? 24 : -24}px)`, opacity: 0.35 },
                      { transform: 'translateX(0)', opacity: 1 },
                    ],
                    delay,
                    600,
                  );
                } else if (mode === 'lift') {
                  animate(
                    element,
                    [
                      {
                        transform: 'perspective(1000px) rotateX(5deg) translateY(22px)',
                        transformOrigin: '50% 100%',
                        opacity: 0.55,
                      },
                      {
                        transform: 'perspective(1000px) rotateX(0deg) translateY(0)',
                        transformOrigin: '50% 100%',
                        opacity: 1,
                      },
                    ],
                    delay,
                    750,
                  );
                } else {
                  animate(
                    element,
                    [
                      { transform: 'translateY(30px)', opacity: 0.4 },
                      { transform: 'translateY(0)', opacity: 1 },
                    ],
                    delay,
                  );
                }
              }
            },
            { threshold: 0.12, rootMargin: '0px 0px -5% 0px' },
          );
          if (svg) observer.observe(this.host);
          refresh();
          // API-loaded cards and gallery pages can arrive after first render.
          mutations = new MutationObserver(refresh);
          mutations.observe(section, { childList: true, subtree: true });
        }
        const onFocus = () => {
          observer?.disconnect();
          mutations?.disconnect();
          settle();
        };
        const onMotionChange = () => {
          if (media.matches) {
            observer?.disconnect();
            mutations?.disconnect();
            settle();
          }
        };
        section?.addEventListener('focusin', onFocus);
        media.addEventListener('change', onMotionChange);
        destroyRef.onDestroy(() => {
          observer?.disconnect();
          mutations?.disconnect();
          cancelAnimationFrame(frame);
          animations.forEach((animation) => animation.cancel());
          section?.removeEventListener('focusin', onFocus);
          media.removeEventListener('change', onMotionChange);
        });
      }),
    );
  }
}
