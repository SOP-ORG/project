import { DOCUMENT } from '@angular/common';
import {
  afterNextRender,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  NgZone,
  signal,
  viewChild,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import { ThemeService } from '../../../core/services/theme.service';
import { JORDAN_MAP_LOADER } from './jordan-map.loader';
import { JORDAN_CITIES } from './jordan-geography';
import type { JordanMapScene, MapColors } from './jordan-map.scene';

@Component({
  selector: 'app-jordan-map',
  imports: [TranslatePipe, MatIconModule],
  templateUrl: './jordan-map.component.html',
  styleUrl: './jordan-map.component.scss',
  host: { '[class.on-wine]': "tone() === 'wine'" },
})
export class JordanMapComponent {
  readonly tone = input<'paper' | 'wine'>('paper');
  private readonly loadScene = inject(JORDAN_MAP_LOADER);
  private readonly doc = inject(DOCUMENT);
  private readonly theme = inject(ThemeService);
  private readonly zone = inject(NgZone);
  private readonly destroyRef = inject(DestroyRef);
  private readonly viewport = viewChild<unknown, ElementRef<HTMLElement>>('viewport', {
    read: ElementRef,
  });
  protected readonly state = signal<'loading' | 'ready' | 'fallback'>('loading');
  protected readonly cities = JORDAN_CITIES;
  private scene?: JordanMapScene;
  private started = false;
  private destroyed = false;
  private visible = false;
  private generation = 0;

  constructor() {
    effect(() => {
      this.theme.theme();
      this.tone();
      this.scene?.recolor(this.colors());
    });
    afterNextRender(() => {
      const win = this.doc.defaultView,
        el = this.viewport()?.nativeElement;
      if (!win || !el) return;
      const reveal = () => {
        this.scene?.setActive(this.visible && !this.doc.hidden);
        if (this.visible)
          this.scene?.reveal(win.matchMedia('(prefers-reduced-motion: reduce)').matches);
      };
      const observer =
        typeof win.IntersectionObserver === 'function'
          ? new win.IntersectionObserver(
              (entries) => {
                if (entries.some((entry) => entry.isIntersecting) && !this.started)
                  void this.initialize();
              },
              { rootMargin: '180px' },
            )
          : null;
      const actualView =
        typeof win.IntersectionObserver === 'function'
          ? new win.IntersectionObserver(
              (entries) => {
                this.visible = entries.some((entry) => entry.isIntersecting);
                reveal();
              },
              { threshold: 0.2 },
            )
          : null;
      observer?.observe(el);
      actualView?.observe(el);
      if (!observer) {
        this.visible = true;
        void this.initialize();
      }
      const resize =
        typeof win.ResizeObserver === 'function'
          ? new win.ResizeObserver(() => this.scene?.resize())
          : null;
      resize?.observe(el);
      const visibility = () => this.scene?.setActive(this.visible && !this.doc.hidden);
      this.doc.addEventListener('visibilitychange', visibility);
      this.destroyRef.onDestroy(() => {
        this.destroyed = true;
        this.generation++;
        observer?.disconnect();
        actualView?.disconnect();
        resize?.disconnect();
        this.doc.removeEventListener('visibilitychange', visibility);
        this.scene?.dispose();
      });
    });
  }

  private colors(): MapColors {
    const root = this.doc.documentElement,
      win = this.doc.defaultView;
    const style = win?.getComputedStyle(root);
    const read = (token: string, fallback: string) =>
      style?.getPropertyValue(token).trim() || fallback;
    const dark = root.classList.contains('dark');
    if (this.tone() === 'wine')
      return {
        face: read('--brand-silver', '#c5c9ce'),
        side: read('--brand-rose', '#735373'),
        edge: read('--brand-white', '#ffffff'),
        marker: read('--brand-wine', '#4c2030'),
      };
    return {
      face: read('--primary', '#4c2030'),
      side: read(dark ? '--brand-wine' : '--brand-silver', '#c5c9ce'),
      edge: read('--brand-silver-hover', '#d6d9de'),
      marker: read(dark ? '--brand-wine' : '--brand-silver', '#c5c9ce'),
    };
  }

  private async initialize(): Promise<void> {
    this.started = true;
    this.state.set('loading');
    const generation = ++this.generation;
    try {
      const module = await this.loadScene();
      if (this.destroyed || generation !== this.generation) return;
      const el = this.viewport()?.nativeElement;
      if (!el) return;
      const scene = this.zone.runOutsideAngular(() =>
        module.mountJordanMap(
          el,
          this.colors(),
          Array.from(el.querySelectorAll<HTMLElement>('[data-city]')),
          () => {
            if (!this.destroyed) this.zone.run(() => this.state.set('fallback'));
          },
        ),
      );
      this.scene = scene;
      await scene.ready;
      if (this.destroyed || generation !== this.generation) return;
      scene.setActive(this.visible && !this.doc.hidden);
      if (this.visible)
        scene.reveal(
          this.doc.defaultView?.matchMedia('(prefers-reduced-motion: reduce)').matches ?? true,
        );
      this.state.set('ready');
    } catch {
      if (this.destroyed || generation !== this.generation) return;
      this.scene?.dispose();
      this.scene = undefined;
      this.state.set('fallback');
    }
  }

  protected retry(): void {
    this.scene?.dispose();
    this.scene = undefined;
    void this.initialize();
  }
  protected rotate(direction: number): void {
    this.scene?.rotate(direction * 0.18);
  }
  protected zoom(factor: number): void {
    this.scene?.zoom(factor);
  }
  protected reset(): void {
    this.scene?.reset();
  }
  protected onKey(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey || this.state() !== 'ready') return;
    const actions: Record<string, () => void> = {
      ArrowLeft: () => this.rotate(-1),
      ArrowRight: () => this.rotate(1),
      ArrowUp: () => this.scene?.rotate(0, -0.1),
      ArrowDown: () => this.scene?.rotate(0, 0.1),
      '+': () => this.zoom(0.88),
      '=': () => this.zoom(0.88),
      '-': () => this.zoom(1.12),
      Home: () => this.reset(),
      '0': () => this.reset(),
    };
    if (actions[event.key]) {
      event.preventDefault();
      actions[event.key]();
    }
  }
}
