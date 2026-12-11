import { DOCUMENT } from '@angular/common';
import {
  afterNextRender,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  NgZone,
  signal,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import type { EventHallScene } from './event-hall.scene';

@Component({
  selector: 'app-event-build-hero',
  imports: [RouterLink, MatIconModule, TranslatePipe],
  templateUrl: './event-build-hero.component.html',
  styleUrl: './event-build-hero.component.scss',
})
export class EventBuildHeroComponent {
  protected readonly phase = signal(0);
  protected readonly status = signal<'loading' | 'ready' | 'fallback'>('loading');
  protected readonly steps = ['place', 'equipment', 'services', 'complete'];
  protected readonly links = [
    [
      { key: 'venues', path: '/venues' },
      { key: 'companies', path: '/businesses' },
    ],
    [
      { key: 'rent', path: '/products', query: { offer: 'rent' } },
      { key: 'buy', path: '/products', query: { offer: 'sale' } },
    ],
    [
      { key: 'services', path: '/services' },
      { key: 'catering', path: '/catering' },
    ],
    [
      { key: 'packages', path: '/packages' },
      { key: 'quote', path: '/me/rfqs/new' },
    ],
  ];
  private readonly doc = inject(DOCUMENT);
  private readonly zone = inject(NgZone);
  private readonly router = inject(Router);
  private readonly destroy = inject(DestroyRef);
  private readonly story = viewChild<unknown, ElementRef<HTMLElement>>('story', {
    read: ElementRef,
  });
  private readonly viewport = viewChild<unknown, ElementRef<HTMLElement>>('viewport', {
    read: ElementRef,
  });
  private scene?: EventHallScene;
  private frame = 0;
  private progress = 0;
  private target = 0;
  private last = 0;
  private dirty = true;
  private visible = true;
  private disposed = false;
  private schedule = () => {};

  constructor() {
    afterNextRender(() => {
      const win = this.doc.defaultView,
        host = this.viewport()?.nativeElement,
        story = this.story()?.nativeElement;
      if (!win || !host || !story) return;
      const media = win.matchMedia('(prefers-reduced-motion: reduce)');
      const tick = (now: number) => {
        this.frame = 0;
        if (this.disposed || this.doc.hidden) return;
        if (this.dirty) {
          const r = story.getBoundingClientRect();
          const height = host.clientHeight;
          this.visible = r.bottom > 0 && r.top < win.innerHeight;
          this.target = Math.max(0, Math.min(1, (72 - r.top) / Math.max(1, r.height - height)));
          this.dirty = false;
        }
        const dt = Math.min(64, Math.max(1, now - this.last));
        this.last = now;
        this.progress =
          media.matches || !this.visible
            ? this.target
            : this.progress + (this.target - this.progress) * (1 - Math.exp(-dt / 85));
        const moving = Math.abs(this.progress - this.target) > 0.0002;
        if (!moving) this.progress = this.target;
        const next = Math.min(3, Math.floor(this.progress * 4));
        if (next !== this.phase()) this.zone.run(() => this.phase.set(next));
        const local = this.progress * 4 - next;
        const smooth = (v: number) => {
          const x = Math.max(0, Math.min(1, v));
          return x * x * (3 - 2 * x);
        };
        const alpha = media.matches
          ? 1
          : Math.min(
              next === 0 ? 1 : smooth(local / 0.14),
              next === 3 ? 1 : smooth((1 - local) / 0.12),
            );
        const style = host.parentElement?.style;
        style?.setProperty('--copy-opacity', String(alpha));
        style?.setProperty('--copy-offset', `${(1 - alpha) * 10}px`);
        style?.setProperty('--copy-blur', `${(1 - alpha) * 3}px`);
        const outro = media.matches ? 0 : smooth((this.progress - 0.88) / 0.12);
        style?.setProperty('--cinema-inset', `${outro * (win.innerWidth < 760 ? 10 : 28)}px`);
        style?.setProperty('--cinema-radius', `${outro * 20}px`);
        host.style.setProperty('--build-progress', String(this.progress));
        if (this.visible) this.scene?.progress(this.progress);
        if (moving && this.visible) this.frame = win.requestAnimationFrame(tick);
      };
      this.schedule = () => {
        this.dirty = true;
        if (this.frame || this.doc.hidden || this.disposed) return;
        this.last = win.performance.now();
        this.frame = win.requestAnimationFrame(tick);
      };
      const resize = () => {
        this.scene?.resize();
        this.schedule();
      };
      const motion = () => {
        win.cancelAnimationFrame(this.frame);
        this.frame = 0;
        this.schedule();
      };
      const visibility = () => {
        if (this.doc.hidden) {
          win.cancelAnimationFrame(this.frame);
          this.frame = 0;
        } else this.schedule();
      };
      const observer =
        typeof win.ResizeObserver === 'function' ? new win.ResizeObserver(resize) : null;
      this.zone.runOutsideAngular(() => {
        observer?.observe(host);
        win.addEventListener('scroll', this.schedule, { passive: true });
        win.addEventListener('resize', resize, { passive: true });
        media.addEventListener('change', motion);
        this.doc.addEventListener('visibilitychange', visibility);
        this.schedule();
        void this.mount();
      });
      this.destroy.onDestroy(() => {
        this.disposed = true;
        win.cancelAnimationFrame(this.frame);
        observer?.disconnect();
        win.removeEventListener('scroll', this.schedule);
        win.removeEventListener('resize', resize);
        media.removeEventListener('change', motion);
        this.doc.removeEventListener('visibilitychange', visibility);
        this.scene?.dispose();
      });
    });
  }

  private async mount(): Promise<void> {
    const host = this.viewport()?.nativeElement;
    if (!host) return;
    try {
      const module = await import('./event-hall.scene');
      if (this.disposed) return;
      this.scene = module.mountEventHall(
        host,
        (route) => this.zone.run(() => void this.router.navigateByUrl(route)),
        () => {
          this.scene?.dispose();
          this.scene = undefined;
          this.zone.run(() => this.status.set('fallback'));
        },
      );
      this.scene.progress(this.progress);
      this.zone.run(() => this.status.set('ready'));
      this.schedule();
    } catch {
      if (!this.disposed) {
        this.scene?.dispose();
        this.scene = undefined;
        this.zone.run(() => this.status.set('fallback'));
      }
    }
  }

  protected go(index: number): void {
    const win = this.doc.defaultView,
      story = this.story()?.nativeElement,
      host = this.viewport()?.nativeElement;
    if (!win || !story || !host) return;
    const r = story.getBoundingClientRect();
    const distance = r.height - host.clientHeight;
    win.scrollTo({
      top: win.scrollY + r.top - 72 + distance * ((index + 0.25) / 4),
      behavior: win.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  }
}
