import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthSceneComponent } from './auth-scene.component';
import { loginScene, registrationScene, type SceneCargo } from './scene-state';

let reduced = false;
let listeners: Set<(event: MediaQueryListEvent) => void>;
const matchMediaDescriptor = Object.getOwnPropertyDescriptor(window, 'matchMedia');
beforeEach(() => {
  reduced = false;
  listeners = new Set();
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: () => ({
      get matches() {
        return reduced;
      },
      addEventListener: (_: string, listener: (event: MediaQueryListEvent) => void) =>
        listeners.add(listener),
      removeEventListener: (_: string, listener: (event: MediaQueryListEvent) => void) =>
        listeners.delete(listener),
    }),
  });
  TestBed.configureTestingModule({
    imports: [AuthSceneComponent],
    providers: [provideTranslateService()],
  });
});
afterEach(() => {
  TestBed.resetTestingModule();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  if (matchMediaDescriptor) Object.defineProperty(window, 'matchMedia', matchMediaDescriptor);
  else Reflect.deleteProperty(window, 'matchMedia');
});

function render(cargo: SceneCargo = 'Customer') {
  const fixture = TestBed.createComponent(AuthSceneComponent);
  fixture.componentRef.setInput('cargo', cargo);
  fixture.componentRef.setInput(
    'state',
    registrationScene({
      role: cargo,
      account: {
        fullName: false,
        email: false,
        phone: false,
        password: false,
        confirm: false,
        passwordsMatch: false,
      },
    }),
  );
  fixture.detectChanges();
  return { fixture, element: fixture.nativeElement as HTMLElement };
}

describe('static auth truck', () => {
  it('keeps photographic equipment dimensions tied to the object across every cargo role', () => {
    const sizes = new Map<string, string>();
    for (const cargo of [
      'Customer',
      'Company',
      'ServiceProvider',
      'DeliveryCompany',
    ] as SceneCargo[]) {
      const { element } = render(cargo);
      for (const el of element.querySelectorAll<SVGElement>('.equipment')) {
        const kind = el.getAttribute('data-cargo')!;
        if (sizes.has(kind)) expect(el.style.width).toBe(sizes.get(kind));
        else sizes.set(kind, el.style.width);
      }
    }
    expect(sizes.size).toBe(4);
  });
  it('is entirely decorative and does not expose controls, focus targets or live announcements', () => {
    const { element } = render();
    expect(element.getAttribute('aria-hidden')).toBe('true');
    expect(element.getAttribute('dir')).toBe('ltr');
    expect(element.querySelector('button,input,a,[tabindex],[aria-live]')).toBeNull();
    expect(element.querySelectorAll('.equipment.is-out')).toHaveLength(4);
    expect(element.querySelectorAll('.stored.is-out')).toHaveLength(4);
  });
  it('uses unique SVG ids and resolves every gradient/symbol reference within each instance', () => {
    const a = render(),
      b = render('DeliveryCompany');
    const allIds = [
      ...a.element.querySelectorAll('[id]'),
      ...b.element.querySelectorAll('[id]'),
    ].map((el) => el.id);
    expect(new Set(allIds).size).toBe(allIds.length);
    for (const element of [a.element, b.element])
      for (const el of element.querySelectorAll('[href],[fill],[stroke]'))
        for (const attr of ['href', 'fill', 'stroke']) {
          const value = el.getAttribute(attr);
          const id = value?.startsWith('#') ? value.slice(1) : value?.match(/^url\(#(.+)\)$/)?.[1];
          if (id) {
            expect(id.startsWith('rv-')).toBe(true);
            expect(element.querySelector(`[id="${id}"]`)).not.toBeNull();
          }
        }
  });
  it('updates a supplied snapshot without auth dependencies and uses delivery cargo order', () => {
    const { fixture, element } = render('DeliveryCompany');
    expect(
      [...element.querySelectorAll('.equipment')].map((el) => el.getAttribute('data-cargo')),
    ).toEqual(['table', 'chair', 'light', 'speaker']);
    fixture.componentRef.setInput(
      'state',
      loginScene({ email: 'review@example.com', emailValid: true }),
    );
    fixture.detectChanges();
    expect(element.querySelector('.stage.open')).toBeNull();
    expect(element.querySelectorAll('.equipment.is-out')).toHaveLength(0);
    expect(element.querySelectorAll('.stored.is-out')).toHaveLength(0);
  });
});

describe('truck motion lifecycle', () => {
  it('disconnects viewport observation and cancels a queued resize frame when destroyed', () => {
    const observe = vi.fn(),
      disconnect = vi.fn();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = observe;
        disconnect = disconnect;
      },
    );
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(780);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(624);
    const request = vi.spyOn(window, 'requestAnimationFrame').mockReturnValue(77);
    const cancel = vi.spyOn(window, 'cancelAnimationFrame');
    const { fixture } = render();
    expect(observe).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalled();
    fixture.destroy();
    expect(disconnect).toHaveBeenCalledTimes(1);
    expect(cancel).toHaveBeenCalledWith(77);
  });
  function approachingTruck() {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const rendered = render();
    rendered.fixture.componentRef.setInput('state', loginScene());
    rendered.fixture.detectChanges();
    rendered.fixture.componentRef.setInput(
      'state',
      loginScene({ email: 'review@example.com', emailValid: true }),
    );
    rendered.fixture.detectChanges();
    return rendered;
  }
  it('reverses while approaching, then brakes and bounces at 2450ms for 600ms', () => {
    const { fixture, element } = approachingTruck();
    const truck = element.querySelector('.truck')!;
    expect(truck.classList.contains('reversing')).toBe(true);
    expect(truck.classList.contains('braking')).toBe(false);
    vi.advanceTimersByTime(2449);
    fixture.detectChanges();
    expect(element.querySelector('.bouncing')).toBeNull();
    vi.advanceTimersByTime(1);
    fixture.detectChanges();
    expect(truck.classList.contains('reversing')).toBe(false);
    expect(truck.classList.contains('braking')).toBe(true);
    expect(element.querySelector('.bouncing')).not.toBeNull();
    vi.advanceTimersByTime(600);
    fixture.detectChanges();
    expect(element.querySelector('.bouncing')).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });
  it('keeps the arrival timer when only doors and cargo change', () => {
    const { fixture, element } = approachingTruck();
    vi.advanceTimersByTime(1000);
    fixture.componentRef.setInput(
      'state',
      loginScene({ email: 'review@example.com', emailValid: true, hasPassword: true }),
    );
    fixture.detectChanges();
    vi.advanceTimersByTime(1450);
    fixture.detectChanges();
    expect(element.querySelector('.truck.braking')).not.toBeNull();
    expect(element.querySelector('.bouncing')).not.toBeNull();
  });
  it('keeps cargo stored during approach and begins the handoff only after the truck stops', () => {
    const { fixture, element } = approachingTruck();
    fixture.componentRef.setInput(
      'state',
      loginScene({ email: 'review@example.com', emailValid: true, hasPassword: true }),
    );
    fixture.detectChanges();
    expect(fixture.componentInstance.state().unloaded).toBe(4);
    expect(element.querySelectorAll('.equipment.is-out')).toHaveLength(0);
    expect(element.querySelectorAll('.stored.is-out')).toHaveLength(0);
    vi.advanceTimersByTime(2450);
    fixture.detectChanges();
    expect(element.querySelectorAll('.equipment.is-out')).toHaveLength(4);
    expect(element.querySelectorAll('.stored.is-out')).toHaveLength(4);
  });
  it('cancels the old arrival when interrupted and never brakes a distant truck', () => {
    const { fixture, element } = approachingTruck();
    vi.advanceTimersByTime(1000);
    fixture.componentRef.setInput('state', loginScene());
    fixture.detectChanges();
    expect(element.querySelector('.truck.reversing')).toBeNull();
    vi.advanceTimersByTime(1450);
    fixture.detectChanges();
    expect(element.querySelector('.bouncing')).toBeNull();
    vi.advanceTimersByTime(1000);
    fixture.detectChanges();
    expect(element.querySelector('.bouncing')).not.toBeNull();
    expect(element.querySelector('.truck.braking')).toBeNull();
  });
  it('uses the documented stagger for unloading and returning equipment', () => {
    const { fixture, element } = render();
    const pieces = () => [...element.querySelectorAll<SVGElement>('.equipment')];
    expect(pieces().map((el) => Number.parseFloat(el.style.transitionDelay))).toEqual([
      0.7, 1.25, 1.8, 2.35,
    ]);
    fixture.componentRef.setInput(
      'state',
      loginScene({ email: 'review@example.com', emailValid: true, passwordFocused: true }),
    );
    fixture.detectChanges();
    expect(pieces().map((el) => Number.parseFloat(el.style.transitionDelay))).toEqual([
      0, 0.25, 0.5, 0.75,
    ]);
  });
  it('removes arrival timers and the media listener on destruction', () => {
    const { fixture } = approachingTruck();
    expect(listeners.size).toBe(1);
    expect(vi.getTimerCount()).toBe(1);
    fixture.destroy();
    expect(listeners.size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });
  it('also cancels a pending bounce reset on destruction', () => {
    const { fixture } = approachingTruck();
    vi.advanceTimersByTime(2450);
    fixture.detectChanges();
    fixture.destroy();
    expect(vi.getTimerCount()).toBe(0);
  });
  it('settles immediately without timers when reduced motion is already enabled', () => {
    reduced = true;
    const { fixture, element } = approachingTruck();
    expect(element.querySelector('.truck.reversing')).toBeNull();
    expect(element.querySelector('.truck.braking')).not.toBeNull();
    expect(element.querySelector('.bouncing')).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
    fixture.destroy();
  });
  it('cancels motion immediately if the preference changes during approach', () => {
    const { fixture, element } = approachingTruck();
    reduced = true;
    for (const listener of listeners) listener({ matches: true } as MediaQueryListEvent);
    fixture.detectChanges();
    expect(element.querySelector('.truck.reversing')).toBeNull();
    expect(element.querySelector('.bouncing')).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });
});
