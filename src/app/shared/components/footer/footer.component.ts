import { DOCUMENT } from '@angular/common';
import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  NgZone,
  signal,
  viewChild,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { AuthService, homeRouteFor } from '../../../core/services/auth.service';
import { JordanMapComponent } from '../jordan-map/jordan-map.component';
import { PUBLIC_NAV_LINKS } from '../navbar/navbar.component';
import { flapPoly, makeTear, morphYs, polyD, sheetD, Tear } from './footer-tear.utils';

@Component({
  selector: 'app-footer',
  imports: [RouterLink, TranslatePipe, MatIconModule, JordanMapComponent],
  templateUrl: './footer.component.html',
  styleUrl: './footer.component.scss',
})
export class FooterComponent {
  private readonly auth = inject(AuthService);
  private readonly doc = inject(DOCUMENT);
  private readonly zone = inject(NgZone);
  private readonly destroyRef = inject(DestroyRef);
  private readonly seam = viewChild<unknown, ElementRef<SVGSVGElement>>('seam', {
    read: ElementRef,
  });
  private readonly pinVisual = viewChild<unknown, ElementRef<SVGSVGElement>>('pinVisual', {
    read: ElementRef,
  });
  private readonly pinShadow = viewChild<unknown, ElementRef<HTMLElement>>('pinShadow', {
    read: ElementRef,
  });
  private pinAnimations: Animation[] = [];
  private readonly pinTilt = viewChild<unknown, ElementRef<HTMLElement>>('pinTilt', {
    read: ElementRef,
  });
  private tiltFrame = 0;
  private tilt = { x: 0, y: 0, vx: 0, vy: 0, targetX: 0, targetY: 0 };
  private static nextId = 0;
  protected readonly pinId = `footer-pin-${FooterComponent.nextId++}`;
  protected readonly links = PUBLIC_NAV_LINKS;
  protected readonly year = new Date().getFullYear();
  protected readonly ripping = signal(false);
  protected readonly home = computed(() => {
    const role = this.auth.role();
    return role && role !== 'Customer' ? homeRouteFor(role) : null;
  });
  protected readonly isGuest = computed(() => !this.auth.role());
  protected readonly cta = computed(() => {
    const home = this.home();
    if (home) return { link: home, label: 'nav.dashboard' };
    return { link: '/events/new', label: 'footer.planCta.start' };
  });

  private seed = 12;
  private tear: Tear = makeTear(this.seed);
  private currentYs = [...this.tear.ys];
  protected readonly initialSheet = sheetD(this.tear.ys, 1200, 160, this.tear.rim);
  protected readonly initialRim = sheetD(this.tear.ys, 1200, 160);
  protected readonly initialFlaps = this.tear.flaps.map((flap) =>
    polyD(flapPoly(this.tear.ys, flap, 1200, 160, 1)),
  );
  private frame = 0;
  private reducedMotion = false;

  constructor() {
    afterNextRender(() => {
      const win = this.doc.defaultView;
      const svg = this.seam()?.nativeElement;
      if (!win || !svg) return;
      const media = win.matchMedia('(prefers-reduced-motion: reduce)');
      this.reducedMotion = media.matches;
      const syncMotion = () => {
        this.reducedMotion = media.matches;
        if (media.matches) {
          this.finish();
          this.resetTilt();
        }
      };
      const onVisibility = () => {
        if (this.doc.hidden) {
          this.finish();
          this.resetTilt();
        }
      };
      media.addEventListener('change', syncMotion);
      this.doc.addEventListener('visibilitychange', onVisibility);
      let appeared = false;
      const observer =
        typeof win.IntersectionObserver === 'function'
          ? new win.IntersectionObserver(
              (entries) => {
                for (const entry of entries) {
                  if (entry.isIntersecting && !appeared) {
                    appeared = true;
                    if (!this.reducedMotion) this.animate(true);
                  } else if (!entry.isIntersecting) {
                    this.finish();
                    this.resetTilt();
                  }
                }
              },
              { threshold: 0.2 },
            )
          : null;
      observer?.observe(svg);
      const button = this.pinTilt()?.nativeElement.parentElement;
      const move = (event: PointerEvent) => {
        if (event.pointerType !== 'mouse' && event.pointerType !== 'pen') return;
        if (!button || this.reducedMotion) return;
        const bounds = button.getBoundingClientRect();
        const clamp = (value: number) => Math.max(-1, Math.min(1, value));
        this.setTilt(
          clamp(((event.clientX - bounds.left) / bounds.width - 0.5) * 2),
          clamp(((event.clientY - bounds.top) / bounds.height - 0.5) * 2),
        );
      };
      const leave = () => this.setTilt(0, 0);
      this.zone.runOutsideAngular(() => {
        button?.addEventListener('pointermove', move);
        button?.addEventListener('pointerleave', leave);
        button?.addEventListener('pointercancel', leave);
      });
      this.destroyRef.onDestroy(() => {
        win.cancelAnimationFrame(this.frame);
        this.stopPin();
        this.resetTilt();
        button?.removeEventListener('pointermove', move);
        button?.removeEventListener('pointerleave', leave);
        button?.removeEventListener('pointercancel', leave);
        observer?.disconnect();
        media.removeEventListener('change', syncMotion);
        this.doc.removeEventListener('visibilitychange', onVisibility);
      });
    });
  }

  protected retear(): void {
    this.tear = makeTear(++this.seed);
    this.animate(false);
  }

  private paint(ys: number[]): void {
    this.currentYs = ys;
    const svg = this.seam()?.nativeElement;
    svg?.querySelector('[data-sheet]')?.setAttribute('d', sheetD(ys, 1200, 160, this.tear.rim));
    svg?.querySelector('[data-rim]')?.setAttribute('d', sheetD(ys, 1200, 160));
    svg?.querySelectorAll('[data-flap]').forEach((path, i) => {
      path.setAttribute('d', polyD(flapPoly(ys, this.tear.flaps[i], 1200, 160, 1)));
    });
  }

  private resetTilt(): void {
    this.doc.defaultView?.cancelAnimationFrame(this.tiltFrame);
    this.tiltFrame = 0;
    this.tilt = { x: 0, y: 0, vx: 0, vy: 0, targetX: 0, targetY: 0 };
    const el = this.pinTilt()?.nativeElement;
    el?.style.removeProperty('transform');
    el?.parentElement?.style.removeProperty('--pin-shadow-x');
  }

  private setTilt(x: number, y: number): void {
    const win = this.doc.defaultView,
      el = this.pinTilt()?.nativeElement;
    if (!win || !el || this.reducedMotion || this.doc.hidden) return;
    this.tilt.targetX = x;
    this.tilt.targetY = y;
    if (this.tiltFrame) return;
    let last = win.performance.now();
    this.zone.runOutsideAngular(() => {
      const tick = (now: number) => {
        const dt = Math.min(0.032, Math.max(0.001, (now - last) / 1000));
        last = now;
        const t = this.tilt;
        t.vx += ((t.targetX - t.x) * 180 - t.vx * 26) * dt;
        t.vy += ((t.targetY - t.y) * 180 - t.vy * 26) * dt;
        t.x += t.vx * dt;
        t.y += t.vy * dt;
        const moving =
          Math.abs(t.targetX - t.x) + Math.abs(t.targetY - t.y) + Math.abs(t.vx) + Math.abs(t.vy) >
          0.003;
        if (!moving) {
          t.x = t.targetX;
          t.y = t.targetY;
        }
        el.style.transform = `perspective(400px) rotateX(${-t.y * 6}deg) rotateY(${t.x * 7}deg) rotateZ(${t.x * 3}deg)`;
        el.parentElement?.style.setProperty('--pin-shadow-x', `${t.x * -3}px`);
        this.tiltFrame = moving ? win.requestAnimationFrame(tick) : 0;
      };
      this.tiltFrame = win.requestAnimationFrame(tick);
    });
  }

  private finish(): void {
    this.stopPin();
    this.doc.defaultView?.cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.paint([...this.tear.ys]);
    this.ripping.set(false);
  }

  private stopPin(): void {
    this.pinAnimations.forEach((animation) => animation.cancel());
    this.pinAnimations = [];
  }

  private movePin(intro: boolean): void {
    const win = this.doc.defaultView;
    const visual = this.pinVisual()?.nativeElement;
    const shadow = this.pinShadow()?.nativeElement;
    if (!win || !visual || !shadow || typeof visual.animate !== 'function') return;
    const current = win.getComputedStyle(visual);
    const from = { transform: current.transform, filter: current.filter };
    const shadowStyle = win.getComputedStyle(shadow);
    const shadowFrom = {
      transform: shadowStyle.transform,
      opacity: shadowStyle.opacity,
      filter: shadowStyle.filter,
    };
    this.stopPin();
    const rest = win.getComputedStyle(visual);
    const settled = { transform: rest.transform, filter: rest.filter };
    this.pinAnimations = [
      visual.animate(
        [
          { ...from, offset: 0 },
          {
            transform: intro
              ? 'translate(1px, -8px) rotate(4deg)'
              : 'translate(0, -2px) rotate(2deg)',
            filter: 'drop-shadow(2px 3px 2px rgb(38 35 43 / 0.12))',
            offset: 0.12,
          },
          {
            transform: 'translate(0, 5px) rotate(1deg) scale(0.99)',
            filter: settled.filter,
            offset: 0.38,
          },
          { transform: 'translate(0, 0.6px) rotate(2.5deg)', offset: 0.68 },
          { ...settled, offset: 1 },
        ],
        { duration: 480, easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)' },
      ),
      shadow.animate(
        [
          { ...shadowFrom, offset: 0 },
          {
            transform: 'translate(-1px, 1px) rotate(24deg) scale(1.05, 1.1)',
            opacity: 0.16,
            filter: 'blur(3px)',
            offset: 0.12,
          },
          {
            transform: 'rotate(24deg) scale(0.9, 0.85)',
            opacity: 0.27,
            filter: 'blur(1.8px)',
            offset: 0.38,
          },
          { transform: 'rotate(24deg)', opacity: 0.2, filter: 'blur(2.5px)', offset: 1 },
        ],
        { duration: 480, easing: 'ease-out' },
      ),
    ];
  }

  private animate(intro: boolean): void {
    const win = this.doc.defaultView;
    if (!win) return;
    win.cancelAnimationFrame(this.frame);
    if (
      this.reducedMotion ||
      win.matchMedia('(prefers-reduced-motion: reduce)').matches ||
      this.doc.hidden
    ) {
      this.finish();
      return;
    }
    const from = [...this.currentYs];
    const target = this.tear;
    const start = win.performance.now();
    this.ripping.set(true);
    this.movePin(intro);
    this.zone.runOutsideAngular(() => {
      const tick = (now: number) => {
        // The edge reacts after the needle presses into the paper, not while it is lifted.
        const elapsed = now - start;
        const progress = Math.max(0, Math.min(1, (elapsed - 180) / 700));
        if (elapsed >= 180) this.paint(morphYs(from, target, progress));
        if (progress < 1) this.frame = win.requestAnimationFrame(tick);
        else this.finish();
      };
      this.frame = win.requestAnimationFrame(tick);
    });
  }

  protected toTop(): void {
    const win = this.doc.defaultView;
    win?.scrollTo({
      top: 0,
      behavior: win.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  }
}
