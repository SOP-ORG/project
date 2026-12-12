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

type PaperTone = 'page' | 'soft' | 'wine';
type TransitionStyle =
  'fold' | 'thread' | 'arches' | 'paper' | 'signal' | 'curtain' | 'steps' | 'seal';

@Component({
  selector: 'app-section-transition',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    'aria-hidden': 'true',
    '[attr.data-style]': 'motion()',
    '[style.--transition-from]': 'tone(from())',
    '[style.--transition-to]': 'tone(to())',
  },
  template: `
    <div class="transition-stage">
      <svg
        class="transition-art"
        viewBox="0 0 1440 110"
        preserveAspectRatio="none"
        focusable="false"
      >
        @switch (motion()) {
          @case ('fold') {
            <path class="silver" d="M0 16L966 81L1440 16L1440 29L966 94Z" />
            <path class="ink" d="M0 16L926 52L1440 16L966 85Z" />
            <path class="wine" d="M966 85L926 52L1440 16Z" />
            <path class="trace fine" pathLength="1" d="M0 6L930 38L1440 6" />
          }
          @case ('thread') {
            <path
              class="trace"
              pathLength="1"
              d="M0 46C260 46 490 96 665 63C777 42 740 2 720 38C700 2 663 42 775 63C950 96 1180 46 1440 46"
            />
            <path
              class="trace fine"
              pathLength="1"
              d="M0 56Q250 58 500 81T940 81Q1190 58 1440 56"
            />
          }
          @case ('arches') {
            <path class="ink" d="M0 0H1440V92Q1210 5 980 78Q720 -34 460 78Q230 5 0 92Z" />
            <path class="face" d="M0 0V86Q230 5 460 63Q720 -36 980 63Q1210 5 1440 86V0Z" />
            <path
              class="trace fine"
              pathLength="1"
              d="M0 104Q230 17 460 90Q720 -22 980 90Q1210 17 1440 104"
            />
          }
          @case ('paper') {
            <path class="ink" [attr.d]="shape()" transform="translate(0 10)" />
            <path class="silver" [attr.d]="shape()" transform="translate(0 3)" />
            <path class="face" [attr.d]="shape()" />
            <path class="paper-fibres" [attr.d]="fibres()" />
          }
          @case ('signal') {
            <path class="face" d="M0 0H1440V74H980L890 28H550L460 74H0Z" />
            <path class="trace" pathLength="1" d="M0 86H470L562 40H878L970 86H1440" />
            <path class="trace fine" pathLength="1" d="M0 58H450L540 12H900L990 58H1440" />
          }
          @case ('curtain') {
            <path class="silver" d="M0 0H1440V98Q1160 108 720 14Q280 108 0 98Z" />
            <path class="face" d="M0 0H1440V85Q1160 98 720 10Q280 98 0 85Z" />
          }
          @case ('steps') {
            <path class="face" d="M0 0H1440V20H1080V40H720V60H360V80H0Z" />
            <path
              class="trace"
              pathLength="1"
              d="M0 80H340Q350 80 360 70T380 60H700Q710 60 720 50T740 40H1060Q1070 40 1080 30T1100 20H1440"
            />
          }
          @case ('seal') {
            <path class="face" d="M0 0H1440V55H0Z" />
            <path class="trace fine" pathLength="1" d="M0 55H1440" />
          }
        }
      </svg>
      @if (motion() === 'seal' || motion() === 'signal') {
        <svg class="emblem" viewBox="0 0 64 64" focusable="false">
          @if (motion() === 'signal') {
            <path
              fill="currentColor"
              d="M30 6Q32 30 55 33Q32 36 30 60Q27 36 4 33Q27 30 30 6M51 2Q52 12 62 13Q52 14 51 24Q50 14 40 13Q50 12 51 2"
            />
          } @else {
            <g stroke="currentColor" stroke-width="1.6" fill="none">
              <circle cx="32" cy="32" r="30" />
              <path d="M11 32L25 18L39 32L25 46ZM25 32L39 18L53 32L39 46Z" />
            </g>
          }
        </svg>
      }
    </div>
  `,
  styleUrl: './section-transition.scss',
})
export class SectionTransitionComponent {
  readonly target = input.required<string>();
  readonly motion = input<TransitionStyle>('fold');
  readonly from = input<PaperTone>('page');
  readonly to = input<PaperTone>('page');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly zone = inject(NgZone);
  private readonly destroy = inject(DestroyRef);
  private readonly ridge = computed(() => {
    const seed = [...this.target()].reduce((sum, char) => sum + char.charCodeAt(0), 0);
    return Array.from({ length: 181 }, (_, i) => {
      const rough = Math.sin(i * 2.7 + seed) * 1.2 + Math.sin(i * 1.13) * 1.8;
      return {
        x: i * 8,
        y: 48 + Math.sin((i / 180) * Math.PI) * 17 + Math.sin(i * 0.065 + seed) * 6 + rough,
      };
    });
  });
  protected readonly shape = computed(
    () =>
      'M' +
      this.ridge()
        .map((p) => p.x + ',' + p.y.toFixed(2))
        .join('L') +
      ' L1440,-15 L0,-15 Z',
  );
  protected readonly fibres = computed(() =>
    this.ridge()
      .filter((_, i) => i % 3 === 0)
      .map((p, i) => {
        const y = p.y;
        return 'M' + p.x + ',' + y.toFixed(2) + ' l' + (i % 2 ? 2 : -2) + ',' + (3 + (i % 5));
      })
      .join(' '),
  );
  protected tone(tone: PaperTone): string {
    return tone === 'wine'
      ? 'var(--brand-wine)'
      : tone === 'soft'
        ? 'var(--neutral-soft)'
        : 'var(--bg)';
  }
  constructor() {
    afterNextRender(() =>
      this.zone.runOutsideAngular(() => {
        if (typeof IntersectionObserver === 'undefined') return;
        const observer = new IntersectionObserver(
          (entries) => {
            if (!entries.some((entry) => entry.isIntersecting)) return;
            this.host.classList.add('entered');
            observer.disconnect();
          },
          { threshold: 0.4 },
        );
        observer.observe(this.host);
        this.destroy.onDestroy(() => observer.disconnect());
      }),
    );
  }
}
