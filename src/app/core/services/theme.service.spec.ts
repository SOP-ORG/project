import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeService } from './theme.service';

describe('animated theme switching', () => {
  let service: ThemeService;
  let button: HTMLButtonElement;
  const root = document.documentElement;
  const startDescriptor = Object.getOwnPropertyDescriptor(document, 'startViewTransition');
  const animateDescriptor = Object.getOwnPropertyDescriptor(root, 'animate');

  function installTransition(start: unknown): void {
    Object.defineProperty(document, 'startViewTransition', { configurable: true, value: start });
  }

  function installAnimation() {
    const animate = vi.fn(() => ({ finished: Promise.resolve(), cancel: vi.fn() }));
    Object.defineProperty(root, 'animate', { configurable: true, value: animate });
    return animate;
  }

  beforeEach(() => {
    localStorage.removeItem('theme');
    root.classList.remove('dark');
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: false })),
    );
    installTransition(undefined);
    button = document.createElement('button');
    document.body.append(button);
    vi.spyOn(button, 'getBoundingClientRect').mockReturnValue({
      left: 20,
      top: 30,
      width: 40,
      height: 40,
    } as DOMRect);
    TestBed.configureTestingModule({});
    service = TestBed.inject(ThemeService);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    button.remove();
    root.classList.remove('dark');
    root.removeAttribute('data-theme-transition');
    localStorage.removeItem('theme');
    if (startDescriptor) Object.defineProperty(document, 'startViewTransition', startDescriptor);
    else Reflect.deleteProperty(document, 'startViewTransition');
    if (animateDescriptor) Object.defineProperty(root, 'animate', animateDescriptor);
    else Reflect.deleteProperty(root, 'animate');
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('still changes and persists the theme when View Transitions are unavailable', async () => {
    await service.toggleFrom(button);
    expect(service.theme()).toBe('dark');
    expect(root.classList.contains('dark')).toBe(true);
    expect(localStorage.getItem('theme')).toBe('dark');
    service.toggle();
    expect(root.classList.contains('dark')).toBe(false);
    expect(localStorage.getItem('theme')).toBe('light');
  });

  it('applies the new state before capture and reveals it from the clicked button', async () => {
    const animate = installAnimation();
    installTransition((update: () => void) => {
      update();
      return { ready: Promise.resolve(), finished: Promise.resolve(), skipTransition: vi.fn() };
    });
    const pending = service.toggleFrom(button);
    expect(root.classList.contains('dark')).toBe(true);
    await pending;
    expect(animate).toHaveBeenCalledWith(
      {
        clipPath: [
          'circle(0px at 40px 50px)',
          expect.stringMatching(/^circle\([\d.]+px at 40px 50px\)$/),
        ],
      },
      { duration: 700, easing: 'ease-in-out', pseudoElement: '::view-transition-new(root)' },
    );
    expect(root.hasAttribute('data-theme-transition')).toBe(false);
  });

  it('respects reduced motion without disabling the control', async () => {
    const start = vi.fn();
    installTransition(start);
    installAnimation();
    vi.stubGlobal(
      'matchMedia',
      vi.fn((query) => ({ matches: query === '(prefers-reduced-motion: reduce)' })),
    );
    await service.toggleFrom(button);
    expect(start).not.toHaveBeenCalled();
    expect(service.theme()).toBe('dark');
  });

  it('falls back to a persisted theme if the browser rejects the capture', async () => {
    installAnimation();
    const skip = vi.fn();
    installTransition(() => ({
      ready: Promise.reject(new Error('Capture skipped')),
      finished: Promise.resolve(),
      skipTransition: skip,
    }));
    await expect(service.toggleFrom(button)).resolves.toBeUndefined();
    expect(service.theme()).toBe('dark');
    expect(localStorage.getItem('theme')).toBe('dark');
    expect(skip).toHaveBeenCalled();
    expect(root.hasAttribute('data-theme-transition')).toBe(false);
  });

  it('does not let skipped callbacks undo a newer rapid toggle', async () => {
    const animate = installAnimation();
    const updates: (() => void)[] = [];
    const ready: (() => void)[] = [];
    const skips = [vi.fn(), vi.fn()];
    installTransition((update: () => void) => {
      const index = updates.length;
      updates.push(update);
      return {
        ready: new Promise<void>((resolve) => ready.push(resolve)),
        finished: Promise.resolve(),
        skipTransition: skips[index],
      };
    });
    const first = service.toggleFrom(button);
    const second = service.toggleFrom(button);
    updates[0]();
    updates[1]();
    ready.forEach((resolve) => resolve());
    await Promise.all([first, second]);
    expect(skips[0]).toHaveBeenCalled();
    expect(service.theme()).toBe('light');
    expect(localStorage.getItem('theme')).toBe('light');
    expect(animate).toHaveBeenCalledTimes(1);
    expect(root.hasAttribute('data-theme-transition')).toBe(false);
  });

  it('still switches when local storage is blocked', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('Storage disabled');
    });
    await expect(service.toggleFrom(button)).resolves.toBeUndefined();
    expect(root.classList.contains('dark')).toBe(true);
  });
});
