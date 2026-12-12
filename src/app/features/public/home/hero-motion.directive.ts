import { DOCUMENT } from '@angular/common';
import {
  afterNextRender,
  DestroyRef,
  Directive,
  effect,
  ElementRef,
  inject,
  input,
  NgZone,
} from '@angular/core';
import type { Occasion } from './occasion-scene.component';

/** One choreography for the whole hero; cancels into its current presentation on rapid changes. */
@Directive({ selector: '[appHeroMotion]' })
export class HeroMotionDirective {
  readonly occasion = input<Occasion>('wedding', { alias: 'appHeroMotion' });
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly doc = inject(DOCUMENT);
  private readonly zone = inject(NgZone);
  private readonly destroyRef = inject(DestroyRef);
  private animations: Animation[] = [];
  private frame = 0;
  private entered = false;
  private disposed = false;

  constructor() {
    effect(() => {
      this.occasion();
      if (this.entered) this.schedule(false);
    });
    afterNextRender(() => {
      const win = this.doc.defaultView;
      if (!win) return;
      const media = win.matchMedia('(prefers-reduced-motion: reduce)');
      const stop = () => {
        this.animations.forEach((animation) => animation.cancel());
        this.animations = [];
      };
      const motion = () => {
        if (media.matches) {
          win.cancelAnimationFrame(this.frame);
          stop();
        }
      };
      const visibility = () => {
        if (this.doc.hidden) stop();
      };
      const observer =
        typeof win.IntersectionObserver === 'function'
          ? new win.IntersectionObserver(
              (entries) => {
                if (entries.some((entry) => entry.isIntersecting) && !this.entered) {
                  this.entered = true;
                  this.schedule(true);
                  observer?.disconnect();
                }
              },
              { threshold: 0.08 },
            )
          : null;
      this.zone.runOutsideAngular(() => {
        observer?.observe(this.host);
        media.addEventListener('change', motion);
        this.doc.addEventListener('visibilitychange', visibility);
        if (!observer) {
          this.entered = true;
          this.schedule(true);
        }
      });
      this.destroyRef.onDestroy(() => {
        this.disposed = true;
        observer?.disconnect();
        win.cancelAnimationFrame(this.frame);
        stop();
        media.removeEventListener('change', motion);
        this.doc.removeEventListener('visibilitychange', visibility);
      });
    });
  }

  private schedule(intro: boolean): void {
    const win = this.doc.defaultView;
    if (!win || this.disposed) return;
    win.cancelAnimationFrame(this.frame);
    this.zone.runOutsideAngular(() => {
      this.frame = win.requestAnimationFrame(() => {
        if (this.doc.hidden || win.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const parts = Array.from(this.host.querySelectorAll<HTMLElement>('[data-hero-motion]'));
        // Read before cancellation, so a new choice inherits the visible in-flight pose.
        const poses = parts.map((el) => ({
          transform: win.getComputedStyle(el).transform,
          opacity: win.getComputedStyle(el).opacity,
          moving: el.getAnimations().some((animation) => animation.playState === 'running'),
        }));
        this.animations.forEach((animation) => animation.cancel());
        this.animations = [];
        const rtl = win.getComputedStyle(this.host).direction === 'rtl';
        parts.forEach((el, index) => {
          if (typeof el.animate !== 'function') return;
          const pose = poses[index];
          const backdrop = el.classList.contains('hero-atmosphere');
          const scene = el.tagName.toLowerCase() === 'app-occasion-scene';
          const start = pose.moving
            ? { transform: pose.transform, opacity: pose.opacity }
            : {
                transform: backdrop
                  ? 'scale(1.04) translateX(-14px)'
                  : scene
                    ? `translateX(${rtl ? -18 : 18}px) scale(.985)`
                    : `translateY(${intro ? 18 : 7}px)`,
                opacity: backdrop ? 0.4 : intro ? 0.2 : 0.65,
              };
          this.animations.push(
            el.animate([start, { transform: 'none', opacity: 1 }], {
              duration: intro ? 1050 : 720,
              delay: Math.min(index * (intro ? 55 : 22), intro ? 220 : 88),
              easing: 'cubic-bezier(.16,1,.3,1)',
              fill: 'backwards',
            }),
          );
        });
      });
    });
  }
}
