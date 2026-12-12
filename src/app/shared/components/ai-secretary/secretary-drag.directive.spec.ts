import { Component, CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clampDock, curve, dockPlace, nearestEdge, SecretaryDragDirective } from './secretary-drag.directive';
import { SecretaryStageService } from './secretary-stage.service';

const view = { w: 1000, h: 700 };
const dock = { w: 300, h: 110 };

describe('clampDock', () => {
  it('keeps the whole dock on screen while it is open', () => {
    expect(clampDock({ left: -50, bottom: -20 }, view, dock, true)).toEqual({ left: 0, bottom: 0 });
    expect(clampDock({ left: 900, bottom: 900 }, view, dock, true)).toEqual({ left: 700, bottom: 590 });
  });

  it('lets the closed character reach the screen edge', () => {
    expect(clampDock({ left: -500, bottom: 10 }, view, dock, false).left).toBe(-104);
    expect(clampDock({ left: 5000, bottom: 10 }, view, dock, false).left).toBe(804);
  });

  it('never returns a position outside a tiny viewport', () => {
    expect(clampDock({ left: 50, bottom: 50 }, { w: 200, h: 90 }, dock, true)).toEqual({ left: 0, bottom: 0 });
  });
});

describe('curve', () => {
  it('passes through the control values and never jumps between samples', () => {
    const f = curve([[0, 0], [0, 40], [0, -6], [0, 0]], 60);
    expect(f[0].v).toBeCloseTo(0);
    expect(f[f.length - 1].v).toBeCloseTo(0);
    expect(Math.max(...f.map((x) => x.v))).toBeGreaterThan(35);
    const jump = Math.max(...f.slice(1).map((x, i) => Math.abs(x.v - f[i].v)));
    expect(jump).toBeLessThan(6);
  });
});

describe('dockPlace and nearestEdge', () => {
  it('shows only the head: bottom hides 54px, sides centre the rotated character on the edge', () => {
    expect(dockPlace({ edge: 'bottom', along: 400 }, view, dock)).toEqual({ left: 400, bottom: -54, rotate: 0 });
    expect(dockPlace({ edge: 'right', along: 200 }, view, dock)).toEqual({ left: 850, bottom: 200, rotate: -90 });
    expect(dockPlace({ edge: 'left', along: 200 }, view, dock)).toEqual({ left: -150, bottom: 200, rotate: 90 });
  });

  it('docks only when released next to the left, right or bottom wall', () => {
    expect(nearestEdge({ left: 400, bottom: 300 }, view, dock)).toBeNull();
    expect(nearestEdge({ left: -104, bottom: 300 }, view, dock)).toEqual({ edge: 'left', along: 300 });
    expect(nearestEdge({ left: 804, bottom: 300 }, view, dock)).toEqual({ edge: 'right', along: 300 });
    expect(nearestEdge({ left: 400, bottom: 0 }, view, dock)).toEqual({ edge: 'bottom', along: 400 });
    // الحافة العلوية لا تثبّت
    expect(nearestEdge({ left: 400, bottom: 590 }, view, dock)).toBeNull();
  });
});

@Component({
  imports: [SecretaryDragDirective],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `<app-ai-secretary><button appSecretaryDrag>x</button></app-ai-secretary>`,
})
class HostComponent {}

describe('SecretaryDragDirective', () => {
  const original = { w: window.innerWidth, h: window.innerHeight };
  const size = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get');
  const high = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get');

  beforeEach(() => {
    Object.defineProperty(window, 'innerWidth', { value: 1000, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 700, configurable: true });
    size.mockReturnValue(300);
    high.mockReturnValue(110);
    HTMLElement.prototype.getBoundingClientRect = function () {
      const left = parseFloat(this.style.left) || 0;
      const bottom = parseFloat(this.style.bottom) || 0;
      const top = 700 - bottom - 110;
      return { left, top, right: left + 300, bottom: top + 110, width: 300, height: 110, x: left, y: top, toJSON: () => ({}) };
    };
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
  });
  afterEach(() => {
    Object.defineProperty(window, 'innerWidth', { value: original.w, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: original.h, configurable: true });
    localStorage.clear();
  });

  // نشغّل إطارات الانزلاق الفيزيائي يدوياً حتى يستقر
  const frames: FrameRequestCallback[] = [];
  const flush = () => {
    let now = 1e7;
    for (let i = 0; i < 900 && frames.length; i++) frames.shift()!((now += 16));
  };
  beforeEach(() => {
    frames.length = 0;
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => frames.push(cb));
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => void (frames.length = 0));
  });

  const setup = () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const host = fixture.nativeElement.querySelector('app-ai-secretary') as HTMLElement;
    const btn = host.querySelector('button') as HTMLButtonElement;
    return { fixture, host, btn, stage: TestBed.inject(SecretaryStageService) };
  };
  const ptr = (el: Element, type: string, x: number, y: number) =>
    el.dispatchEvent(new MouseEvent(type, { clientX: x, clientY: y, button: 0, bubbles: true }));

  it('starts peeking from the bottom edge and greets', () => {
    vi.useFakeTimers();
    const { host, stage } = setup();
    expect(host.style.bottom).toBe('-54px');
    expect(stage.edge()).toBe('bottom');
    vi.advanceTimersByTime(1400);
    expect(stage.cue()?.kind).toBe('peek');
    vi.useRealTimers();
  });

  it('reacts with pain when dragged fast into the wall, and hides on the edge after release', () => {
    const { host, btn, stage } = setup();
    ptr(btn, 'pointerdown', 760, 650);
    ptr(btn, 'pointermove', 700, 500); // يخرج من الحافة
    expect(stage.edge()).toBeNull();
    let t = 100000;
    vi.spyOn(performance, 'now').mockImplementation(() => (t += 5));
    ptr(btn, 'pointermove', 60, 300);
    ptr(btn, 'pointermove', -400, 300); // يضرب الحائط الأيسر بسرعة
    expect(stage.cue()?.kind).toBe('hurt');
    ptr(btn, 'pointerup', -400, 300);
    flush();
    expect(stage.edge()).toBe('left');
    expect(btn.style.rotate).toBe('90deg');
    expect(host.style.left).toBe('-150px');
  });

  it('pops out to a fully visible spot when the hidden character is clicked', () => {
    const { host, btn, stage } = setup();
    btn.click();
    flush();
    expect(stage.edge()).toBeNull();
    expect(host.style.bottom).toBe('16px');
  });
});
