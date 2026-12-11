import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeService } from '../../../core/services/theme.service';
import { JordanMapComponent } from './jordan-map.component';
import { JORDAN_MAP_LOADER } from './jordan-map.loader';

const mountJordanMap = vi.fn();
const loadRenderer = vi.fn(() => Promise.resolve({ mountJordanMap }));

describe('lazy footer map', () => {
  const scenes = () => ({
    ready: Promise.resolve(),
    resize: vi.fn(),
    reveal: vi.fn(),
    setActive: vi.fn(),
    recolor: vi.fn(),
    rotate: vi.fn(),
    zoom: vi.fn(),
    reset: vi.fn(),
    dispose: vi.fn(),
  });
  let scene: ReturnType<typeof scenes>;
  let enter: (entries: { isIntersecting: boolean }[]) => void;
  let disconnect: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    scene = scenes();
    disconnect = vi.fn();
    mountJordanMap.mockReset().mockReturnValue(scene);
    loadRenderer.mockReset().mockImplementation(() => Promise.resolve({ mountJordanMap }));
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(callback: typeof enter, options: IntersectionObserverInit) {
          if (options.rootMargin) enter = callback;
        }
        observe() {}
        disconnect = disconnect;
      },
    );
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
    TestBed.configureTestingModule({
      imports: [JordanMapComponent],
      providers: [
        provideTranslateService(),
        { provide: JORDAN_MAP_LOADER, useValue: loadRenderer },
        { provide: ThemeService, useValue: { theme: signal('light') } },
      ],
    });
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  async function render() {
    const fixture = TestBed.createComponent(JordanMapComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }
  it('starts only near the footer and releases the scene when the component is removed', async () => {
    const { fixture, el } = await render();
    expect(mountJordanMap).not.toHaveBeenCalled();
    enter([{ isIntersecting: true }]);
    await vi.waitFor(() => expect(mountJordanMap).toHaveBeenCalledOnce());
    fixture.detectChanges();
    expect(el.querySelector<HTMLButtonElement>('.map-controls button')!.disabled).toBe(false);

    fixture.destroy();
    expect(scene.dispose).toHaveBeenCalledOnce();
    expect(disconnect).toHaveBeenCalledTimes(2);
  });
  it('keeps the geographic fallback and offers retry when WebGL initialization fails', async () => {
    vi.mocked(mountJordanMap).mockImplementationOnce(() => {
      throw new Error('No WebGL');
    });
    const { fixture, el } = await render();
    enter([{ isIntersecting: true }]);
    await vi.waitFor(() => expect(el.querySelector('.retry')).not.toBeNull());
    expect(el.querySelector('.fallback-map')?.classList.contains('is-hidden')).toBe(false);
    expect(el.querySelector<HTMLButtonElement>('.map-controls button')!.disabled).toBe(true);
    el.querySelector<HTMLButtonElement>('.retry')!.click();
    await vi.waitFor(() => expect(mountJordanMap).toHaveBeenCalledTimes(2));
    fixture.detectChanges();
    expect(el.querySelector<HTMLButtonElement>('.map-controls button')!.disabled).toBe(false);
  });
  it('does not mount a WebGL scene if the footer disappears during the lazy import', async () => {
    let resolve!: (value: { mountJordanMap: typeof mountJordanMap }) => void;
    const pending = new Promise<{ mountJordanMap: typeof mountJordanMap }>(
      (done) => (resolve = done),
    );
    loadRenderer.mockImplementationOnce(() => pending);
    const { fixture } = await render();
    enter([{ isIntersecting: true }]);
    fixture.destroy();
    resolve({ mountJordanMap });
    await pending;
    await Promise.resolve();
    expect(mountJordanMap).not.toHaveBeenCalled();
  });
});
