import {
  afterNextRender,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { createOrb, easeInOut } from './orb-canvas';

const STAGES = ['reading', 'searching', 'reasoning', 'drafting'] as const;

/**
 * مؤشر التفكير: كرة صغيرة تنطلق من جهة حقل الإدخال وتتحول لنقاط تدور.
 * عند `done` تمر موجة لون ثم تنهار الكرة ويُطلق `finished`.
 */
@Component({
  selector: 'app-thinking-orb',
  imports: [TranslatePipe],
  template: `
    <div class="stage" aria-hidden="true">
      <span class="ball"></span>
      <canvas #canvas></canvas>
    </div>
    <p class="label" role="status" [class.ready]="finishing()">
      {{ 'ai.assistant.stages.' + stage() | translate }}
    </p>
    <!-- انتظار طويل: كم مضى، وأن الإلغاء ممكن، بدل نص يتكرر بلا معنى. -->
    @if (!finishing() && elapsed() >= 8) {
      <p class="label slow">{{ 'ai.assistant.stillWorking' | translate: { s: elapsed() } }}</p>
    }
  `,
  styles: `
    :host {
      display: grid;
      justify-items: center;
    }
    .slow {
      font-size: var(--fs-xs, 0.75rem);
      opacity: 0.8;
    }
    .stage {
      position: relative;
      width: 128px;
      height: 128px;
    }
    canvas {
      width: 128px;
      height: 128px;
      color: var(--text);
      outline: 0 solid var(--chart-1);
    }
    .ball {
      position: absolute;
      inset: 40px;
      border-radius: 50%;
      background: var(--primary);
      box-shadow: 0 0 28px var(--primary);
      animation: launch 0.8s cubic-bezier(0.32, 0, 0.18, 1) both;
    }
    @keyframes launch {
      0% {
        opacity: 0;
        translate: 0 90px;
        scale: 0.35;
      }
      45% {
        opacity: 0.9;
        translate: 26px 30px;
      }
      75% {
        opacity: 0.8;
        translate: 0 0;
        scale: 1;
      }
      100% {
        opacity: 0;
        scale: 1.3;
      }
    }
    .label {
      margin: 0;
      font-size: 0.85rem;
      color: var(--muted);
    }
    .label.ready {
      color: var(--primary);
      font-weight: 700;
    }
    @media (prefers-reduced-motion: reduce) {
      .ball {
        display: none;
      }
    }
  `,
})
export class ThinkingOrbComponent {
  readonly done = input(false);
  readonly finished = output<void>();

  protected readonly stage = signal<string>(STAGES[0]);
  protected readonly finishing = signal(false);
  /** ثوانٍ منذ بدء الانتظار. */
  protected readonly elapsed = signal(0);

  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private orb: ReturnType<typeof createOrb> = null;
  private formed: Promise<void> = Promise.resolve();
  private readonly ready = signal(false);
  private still = false;
  private destroyed = false;

  constructor() {
    let timer: ReturnType<typeof setInterval> | undefined;
    afterNextRender(() => {
      const canvas = this.canvas().nativeElement;
      const view = canvas.ownerDocument.defaultView;
      this.still = !!view?.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      this.orb = createOrb(canvas, this.still);
      this.formed =
        this.orb?.animate({ build: 1, alpha: 1, spin: 0.9 }, this.still ? 1 : 900) ??
        Promise.resolve();
      let i = 0;
      const startedAt = Date.now();
      timer = setInterval(() => {
        if (!this.finishing()) this.stage.set(STAGES[(i = (i + 1) % STAGES.length)]);
        this.elapsed.set(Math.floor((Date.now() - startedAt) / 1000));
      }, 1250);
      this.ready.set(true);
    });
    effect(() => {
      if (this.ready() && this.done() && !this.finishing()) void this.finish();
    });
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      clearInterval(timer);
      this.orb?.destroy();
    });
  }

  private async finish(): Promise<void> {
    this.finishing.set(true);
    const orb = this.orb;
    if (orb && !this.still) {
      await this.formed;
      this.stage.set('ready');
      await orb.animate({ sweep: 1, spin: 0.3, gain: 0 }, 700, easeInOut);
      await orb.animate({ build: 0, swirl: 1.8, alpha: 0 }, 450, (t) => t * t);
    }
    if (!this.destroyed) this.finished.emit();
  }
}
