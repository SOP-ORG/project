import { DOCUMENT } from '@angular/common';
import {
  afterNextRender,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  NgZone,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import { attachOccasionScroll } from './occasion-scroll';

export type Occasion = 'wedding' | 'conference' | 'graduation';
const services = {
  wedding: [
    { key: 'venues', route: '/venues' },
    { key: 'flowers', route: '/services' },
    { key: 'catering', route: '/catering' },
  ],
  conference: [
    { key: 'venues', route: '/venues' },
    { key: 'equipment', route: '/products' },
    { key: 'catering', route: '/catering' },
  ],
  graduation: [
    { key: 'venues', route: '/venues' },
    { key: 'photography', route: '/services' },
    { key: 'packages', route: '/packages' },
  ],
};

/** Preview only: photographic cut-outs, not a WebGL scene or live catalog suggestions. */
@Component({
  selector: 'app-occasion-scene',
  imports: [RouterLink, TranslatePipe, MatIconModule],
  templateUrl: './occasion-scene.component.html',
  styleUrl: './occasion-scene.component.scss',
})
export class OccasionSceneComponent {
  readonly occasionChange = output<Occasion>();
  protected readonly occasions: Occasion[] = ['wedding', 'conference', 'graduation'];
  protected readonly selected = signal<Occasion>('wedding');
  protected readonly previous = signal<Occasion | null>(null);
  protected readonly ready = signal(false);
  protected readonly loading = signal(false);
  protected readonly failed = signal(false);
  protected readonly revealed = signal(false);
  protected readonly services = services;
  protected readonly settings = [
    { x: 5, y: 22, angle: 115, delay: 0 },
    { x: 27, y: -3, angle: 170, delay: 75 },
    { x: 91, y: 14, angle: 215, delay: 150 },
    { x: 99, y: 74, angle: 280, delay: 225 },
    { x: 74, y: 103, angle: 5, delay: 300 },
    { x: 4, y: 86, angle: 40, delay: 375 },
  ];
  private readonly doc = inject(DOCUMENT);
  private readonly zone = inject(NgZone);
  private readonly destroyRef = inject(DestroyRef);
  private readonly stage = viewChild<unknown, ElementRef<HTMLElement>>('stage', {
    read: ElementRef,
  });
  private readonly table = viewChild<unknown, ElementRef<HTMLElement>>('table', {
    read: ElementRef,
  });
  private readonly scrollPlane = viewChild<unknown, ElementRef<HTMLElement>>('scrollPlane', {
    read: ElementRef,
  });
  private generation = 0;
  private disposed = false;
  private visible = false;
  private timer?: number;
  private rotation?: Animation;
  private scrollOccasion: Occasion = 'wedding';
  private readonly loaded = new Map<string, Promise<boolean>>();

  constructor() {
    afterNextRender(() => {
      const win = this.doc.defaultView,
        stage = this.stage()?.nativeElement;
      if (!win || !stage) return;
      const plane = this.scrollPlane()?.nativeElement;
      const detachScroll = plane
        ? this.zone.runOutsideAngular(() =>
            attachOccasionScroll(stage, plane, win, this.doc, (progress) => {
              const occasion = this.occasions[Math.min(2, Math.floor(progress * 3))];
              if (occasion !== this.scrollOccasion) {
                this.scrollOccasion = occasion;
                this.zone.run(() => {
                  void this.choose(occasion);
                });
              }
            }),
          )
        : () => {};
      const observer =
        typeof win.IntersectionObserver === 'function'
          ? new win.IntersectionObserver(
              (entries) => {
                this.visible = entries.some((entry) => entry.isIntersecting);
                if (this.visible && this.ready()) this.revealed.set(true);
              },
              { threshold: 0.18 },
            )
          : null;
      observer?.observe(stage);
      if (!observer) this.visible = true;
      void this.initialize();
      this.destroyRef.onDestroy(() => {
        this.disposed = true;
        this.generation++;
        observer?.disconnect();
        win.clearTimeout(this.timer);
        this.rotation?.cancel();
        detachScroll();
      });
    });
  }

  private image(name: string): Promise<boolean> {
    const existing = this.loaded.get(name);
    if (existing) return existing;
    const win = this.doc.defaultView;
    if (!win) return Promise.resolve(false);
    const result = new Promise<boolean>((resolve) => {
      const image = new win.Image();
      image.src = `images/occasions/${name}.webp`;
      image
        .decode()
        .then(() => resolve(true))
        .catch(() => {
          this.loaded.delete(name);
          resolve(false);
        });
    });
    this.loaded.set(name, result);
    return result;
  }

  protected async initialize(): Promise<void> {
    this.loading.set(true);
    this.failed.set(false);
    const result = await Promise.all([this.image('setting'), this.image(this.selected())]);
    if (this.disposed) return;
    this.loading.set(false);
    this.failed.set(result.some((ok) => !ok));
    this.ready.set(result.every(Boolean));
    // An absolute full-hero scene can settle after the observer's first layout pass.
    const bounds = this.stage()?.nativeElement.getBoundingClientRect();
    const win = this.doc.defaultView;
    if (
      bounds &&
      win &&
      bounds.width > 0 &&
      bounds.height > 0 &&
      bounds.bottom > 0 &&
      bounds.top < win.innerHeight
    )
      this.visible = true;
    if (this.visible && this.ready()) this.revealed.set(true);
    if (this.ready()) {
      void this.image('conference');
      void this.image('graduation');
      if (this.scrollOccasion !== this.selected()) void this.choose(this.scrollOccasion);
    }
  }

  protected selectOccasion(occasion: Occasion): void {
    const win = this.doc.defaultView,
      stage = this.stage()?.nativeElement;
    const story = stage?.closest<HTMLElement>('.hero-story');
    if (!win || !stage || !story) {
      void this.choose(occasion);
      return;
    }
    const bounds = story.getBoundingClientRect();
    const distance = Math.max(0, bounds.height - stage.getBoundingClientRect().height);
    const index = this.occasions.indexOf(occasion);
    win.scrollTo({
      top: win.scrollY + bounds.top + distance * ((index + 0.35) / 3),
      behavior: win.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  }

  protected async choose(occasion: Occasion): Promise<void> {
    if (!this.ready()) return;
    const generation = ++this.generation;
    this.failed.set(false);
    if (occasion === this.selected()) {
      this.loading.set(false);
      return;
    }
    this.loading.set(true);
    const ok = await this.image(occasion);
    if (this.disposed || generation !== this.generation) return;
    this.loading.set(false);
    if (!ok) {
      this.failed.set(true);
      return;
    }
    this.doc.defaultView?.clearTimeout(this.timer);
    this.previous.set(this.selected());
    this.selected.set(occasion);
    this.occasionChange.emit(occasion);
    const win = this.doc.defaultView,
      table = this.table()?.nativeElement;
    const reduced = win?.matchMedia('(prefers-reduced-motion: reduce)').matches ?? true;
    if (!reduced && table && typeof table.animate === 'function') {
      const from = win!.getComputedStyle(table).transform;
      this.rotation?.cancel();
      this.zone.runOutsideAngular(() => {
        this.rotation = table.animate(
          [
            { transform: from },
            { transform: 'rotate(1deg) scale(1.025)', offset: 0.45 },
            { transform: 'rotate(0deg)' },
          ],
          { duration: 850, easing: 'cubic-bezier(.16,1,.3,1)' },
        );
      });
    }
    this.timer = win?.setTimeout(() => this.previous.set(null), reduced ? 0 : 750);
  }
}
