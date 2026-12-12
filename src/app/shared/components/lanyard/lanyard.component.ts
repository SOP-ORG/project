import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
} from '@angular/core';
import {
  Anchor,
  DEFAULT_SETTINGS,
  Finish,
  ImageFit,
  LanyardHandle,
  LanyardSettings,
  Metal,
  mountLanyard,
  Orientation,
} from './lanyard.engine';

/**
 * 3D badge hanging from a band (Angular port of the React Bits Lanyard).
 * The canvas is decorative (aria-hidden): give the host an accessible name/text next to it.
 * Fills its parent, so the parent must have a height.
 */
@Component({
  selector: 'app-lanyard',
  template: '',
  styleUrl: './lanyard.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LanyardComponent {
  readonly frontImage = input<string>();
  readonly backImage = input<string>();
  readonly imageFit = input<ImageFit>('cover');
  readonly cardColor = input('#ffffff');
  readonly orientation = input<Orientation>('portrait');
  readonly finish = input<Finish>('glossy');
  readonly cornerRadius = input(0.3);
  readonly size = input(0.6);
  readonly anchor = input<Anchor>('center');
  readonly strapLength = input(0.5);
  readonly strapImage = input<string>();
  readonly strapColor = input('#111111');
  readonly strapWidth = input(0.65);
  readonly metal = input<Metal>('silver');
  readonly gravity = input(1);
  readonly damping = input(0.5);
  readonly elasticity = input(0.5);
  readonly breeze = input(0.5);
  readonly interactive = input(true);
  readonly intro = input(true);

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly settings: { current: LanyardSettings } = {
    current: { ...DEFAULT_SETTINGS },
  };
  private handle: LanyardHandle | null = null;

  constructor() {
    afterNextRender(() => {
      this.sync();
      this.handle = mountLanyard(this.host.nativeElement, this.settings);
    });
    effect(() => {
      this.sync();
      this.handle?.apply();
    });
    inject(DestroyRef).onDestroy(() => {
      this.handle?.destroy();
      this.handle = null;
    });
  }

  private sync(): void {
    this.settings.current = {
      frontImage: this.frontImage(),
      backImage: this.backImage(),
      imageFit: this.imageFit() === 'contain' ? 'contain' : 'cover',
      cardColor: this.cardColor(),
      orientation: this.orientation() === 'landscape' ? 'landscape' : 'portrait',
      finish: this.finish(),
      cornerRadius: this.cornerRadius(),
      size: this.size(),
      anchor: this.anchor(),
      strapLength: this.strapLength(),
      strapImage: this.strapImage(),
      strapColor: this.strapColor(),
      strapWidth: this.strapWidth(),
      metal: this.metal(),
      gravity: this.gravity(),
      damping: this.damping(),
      elasticity: this.elasticity(),
      breeze: this.breeze(),
      interactive: this.interactive(),
      intro: this.intro(),
    };
  }
}
