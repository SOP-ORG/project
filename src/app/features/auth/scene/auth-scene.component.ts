import { DOCUMENT } from '@angular/common';
import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { SceneSymbolsComponent } from './scene-symbols.component';
import { cargoFor, type SceneCargo, type SceneState } from './scene-state';
import { frameAuthScene } from './scene-framing';
import { layoutSceneCargo } from './scene-cargo';

/** Decorative motion only. Form state and authentication remain with the caller. */
@Component({
  selector: 'app-auth-scene',
  imports: [TranslatePipe, SceneSymbolsComponent],
  templateUrl: './auth-scene.component.html',
  styleUrls: [
    './auth-scene.component.scss',
    './scene-truck.scss',
    './scene-metalwork.scss',
    './scene-motion.scss',
    './scene-cargo.scss',
  ],
  host: { 'aria-hidden': 'true', dir: 'ltr' },
})
export class AuthSceneComponent {
  readonly state = input.required<SceneState>();
  readonly cargo = input<SceneCargo>('Customer');
  private readonly view = inject(DOCUMENT).defaultView;
  private readonly destroyRef = inject(DestroyRef);
  private readonly motionPreference = this.view?.matchMedia?.('(prefers-reduced-motion: reduce)');
  private readonly reducedMotion = signal(this.motionPreference?.matches ?? true);
  private readonly lights = signal<{ reversing: boolean; braking: boolean } | null>(null);
  private readonly scale = computed(() => this.state().scale);
  private readonly viewport = viewChild.required<ElementRef<HTMLElement>>('sceneViewport');
  private readonly viewportSize = signal({ width: 780, height: 624 });
  protected readonly motionReady = signal(false);
  protected readonly bouncing = signal(false);
  protected readonly reversing = computed(
    () => !this.reducedMotion() && (this.lights()?.reversing ?? this.state().reversing),
  );
  protected readonly braking = computed(
    () => this.state().step !== 'delivered' && (this.lights()?.braking ?? this.state().braking),
  );
  private static nextId = 0;
  protected readonly prefix = `rv-auth-${AuthSceneComponent.nextId++}`;
  protected readonly pieces = computed(() =>
    layoutSceneCargo(
      cargoFor(this.cargo()),
      this.viewportSize().width,
      this.viewportSize().height,
      this.framing(),
    ),
  );
  // Visual choreography never delays authentication or changes the caller's SceneState.
  protected readonly displayedUnloaded = computed(() =>
    this.reversing() ? 0 : this.state().unloaded,
  );
  protected readonly approach = computed(() =>
    Math.min(1, Math.max(0, (this.state().scale - 0.42) / 0.58)),
  );
  protected readonly framing = computed(() =>
    frameAuthScene(
      this.viewportSize().width,
      this.viewportSize().height,
      this.approach(),
      this.state().offsetY,
    ),
  );

  constructor() {
    afterNextRender(() => {
      const element = this.viewport().nativeElement;
      let frame: number | undefined;
      const measure = () => {
        const { clientWidth: width, clientHeight: height } = element;
        if (!width || !height) return;
        const previous = this.viewportSize();
        if (this.motionReady() && width === previous.width && height === previous.height) return;
        // Resizing reframes immediately; only form-driven progress animates the camera.
        this.motionReady.set(false);
        this.viewportSize.set({ width, height });
        if (frame !== undefined) this.view?.cancelAnimationFrame(frame);
        frame = this.view?.requestAnimationFrame(() => this.motionReady.set(true));
      };
      measure();
      const observer =
        typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(measure);
      observer?.observe(element);
      if (!observer) this.view?.addEventListener('resize', measure);
      this.destroyRef.onDestroy(() => {
        observer?.disconnect();
        this.view?.removeEventListener('resize', measure);
        if (frame !== undefined) this.view?.cancelAnimationFrame(frame);
      });
    });
    const preference = this.motionPreference;
    const syncPreference = (event: MediaQueryListEvent) => this.reducedMotion.set(event.matches);
    preference?.addEventListener('change', syncPreference);
    this.destroyRef.onDestroy(() => preference?.removeEventListener('change', syncPreference));

    let previousScale: number | undefined;
    effect((onCleanup) => {
      const scale = this.scale();
      const reduced = this.reducedMotion();
      // Track scale independently: door/cargo snapshots must not cancel arrival timers.
      const changed = previousScale !== undefined && scale !== previousScale;
      const increasing = previousScale !== undefined && scale > previousScale;
      previousScale = scale;
      this.bouncing.set(false);
      if (reduced) {
        this.lights.set({ reversing: false, braking: scale === 1 });
        return;
      }
      if (!changed) return;
      this.lights.set({ reversing: increasing, braking: false });
      let bounceTimer: ReturnType<typeof setTimeout> | undefined;
      const arrivalTimer = setTimeout(() => {
        this.lights.set({ reversing: false, braking: scale === 1 });
        this.bouncing.set(true);
        bounceTimer = setTimeout(() => this.bouncing.set(false), 600);
      }, 2450);
      onCleanup(() => {
        clearTimeout(arrivalTimer);
        clearTimeout(bounceTimer);
      });
    });
  }
}
