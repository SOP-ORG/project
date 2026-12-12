import { DOCUMENT } from '@angular/common';
import { ApplicationRef, DestroyRef, effect, inject, Injectable, signal } from '@angular/core';

export type AppTheme = 'light' | 'dark';
const STORAGE_KEY = 'theme';

/** الوضع المضيء والداكن: يضيف الكلاس dark إلى <html>. أول زيارة تتبع prefers-color-scheme. */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly document = inject(DOCUMENT);
  private readonly application = inject(ApplicationRef);
  readonly theme = signal<AppTheme>(readInitialTheme());
  private transition?: ViewTransition;
  private reveal?: Animation;
  private requestedTheme: AppTheme | null = null;
  private revision = 0;

  constructor() {
    effect(() => {
      this.apply(this.theme());
    });
    inject(DestroyRef).onDestroy(() => {
      this.revision++;
      this.stopTransition();
    });
  }

  toggle(): void {
    const next = this.opposite(this.requestedTheme ?? this.theme());
    this.revision++;
    this.stopTransition();
    this.requestedTheme = null;
    this.setTheme(next);
  }

  /** Explicit selection also cancels an in-progress theme transition. */
  set(theme: AppTheme): void {
    this.revision++;
    this.stopTransition();
    this.requestedTheme = null;
    this.setTheme(theme);
  }

  /** Reveal the new theme from the actual button position; every toggle remains interruptible. */
  async toggleFrom(button: HTMLElement): Promise<void> {
    const next = this.opposite(this.requestedTheme ?? this.theme());
    const revision = ++this.revision;
    this.stopTransition();
    this.requestedTheme = next;
    const root = this.document.documentElement;
    const window = this.document.defaultView;
    const reducedMotion = () => window?.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (
      !button.isConnected ||
      this.document.visibilityState === 'hidden' ||
      reducedMotion() ||
      typeof this.document.startViewTransition !== 'function' ||
      typeof root.animate !== 'function'
    ) {
      this.setTheme(next);
      this.requestedTheme = null;
      return;
    }

    const { left, top, width, height } = button.getBoundingClientRect();
    const x = left + width / 2;
    const y = top + height / 2;
    const radius = Math.hypot(
      Math.max(x, (window?.innerWidth ?? root.clientWidth) - x),
      Math.max(y, (window?.innerHeight ?? root.clientHeight) - y),
    );
    root.setAttribute('data-theme-transition', '');
    let transition: ViewTransition | undefined;

    try {
      transition = this.document.startViewTransition(() => {
        // Skipping a transition still runs its callback: ignore callbacks from older clicks.
        if (revision !== this.revision) return;
        this.setTheme(next);
        // Flush Angular's icons and charts before the browser captures the new view.
        this.application.tick();
      });
      this.transition = transition;
      void transition.finished.catch(() => undefined);
      await transition.ready;
      if (revision !== this.revision) return;
      if (!button.isConnected || reducedMotion()) {
        transition.skipTransition();
        await transition.finished;
        return;
      }

      this.reveal = root.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
        { duration: 700, easing: 'ease-in-out', pseudoElement: '::view-transition-new(root)' },
      );
      await this.reveal.finished;
      await transition.finished;
    } catch {
      transition?.skipTransition();
      // Unsupported/aborted capture must never prevent changing or persisting the theme.
      if (revision === this.revision) this.setTheme(next);
    } finally {
      if (revision === this.revision) {
        this.stopTransition();
        this.requestedTheme = null;
      }
    }
  }

  private setTheme(theme: AppTheme): void {
    this.theme.set(theme);
    this.apply(theme);
  }

  private apply(theme: AppTheme): void {
    this.document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      // Theme switching still works when browser storage is disabled.
    }
  }

  private opposite(theme: AppTheme): AppTheme {
    return theme === 'dark' ? 'light' : 'dark';
  }

  private stopTransition(): void {
    this.reveal?.cancel();
    this.transition?.skipTransition();
    this.reveal = undefined;
    this.transition = undefined;
    this.document.documentElement.removeAttribute('data-theme-transition');
  }
}

function readInitialTheme(): AppTheme {
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(STORAGE_KEY);
  } catch {
    /* Use the system preference. */
  }
  if (stored === 'dark' || stored === 'light') return stored;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
