import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../../core/services/auth.service';
import { FooterComponent } from './footer.component';
import { introYs, makeTear, morphYs, sheetD } from './footer-tear.utils';

describe('Rattiva footer', () => {
  const role = signal<string | null>(null);
  beforeEach(() => {
    role.set(null);
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
    );
    TestBed.configureTestingModule({
      imports: [FooterComponent],
      providers: [
        provideRouter([]),
        provideTranslateService(),
        { provide: AuthService, useValue: { role } },
      ],
    });
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function render() {
    const fixture = TestBed.createComponent(FooterComponent);
    fixture.detectChanges();
    return { fixture, element: fixture.nativeElement as HTMLElement };
  }

  it('keeps useful marketplace routes and a planning CTA for guests', () => {
    const { element } = render();
    expect(element.querySelector('.primary-link')?.getAttribute('href')).toBe('/events/new');
    for (const path of [
      '/products',
      '/services',
      '/venues',
      '/catering',
      '/packages',
      '/businesses',
      '/about',
      '/contact',
      '/login',
    ]) {
      expect(element.querySelector(`a[href="${path}"]`), path).not.toBeNull();
    }
    expect(element.querySelector('a[href^="mailto:"]')).toBeNull();
    expect(element.querySelector('a[href="#"]')).toBeNull();
  });

  it('updates navigation when a business signs in, without customer-only actions', () => {
    const { fixture, element } = render();
    for (const [kind, path] of [
      ['Company', '/company'],
      ['ServiceProvider', '/provider'],
      ['DeliveryCompany', '/delivery'],
      ['DeliveryWorker', '/worker'],
      ['Admin', '/admin'],
    ]) {
      role.set(kind);
      fixture.detectChanges();
      expect(element.querySelector('.primary-link')?.getAttribute('href')).toBe(path);
      expect(element.querySelector('a[href="/events"]')).toBeNull();
      expect(element.querySelector('a[href="/register"]')).toBeNull();
    }
    role.set('Customer');
    fixture.detectChanges();
    expect(element.querySelector('a[href="/events"]')).not.toBeNull();
    expect(element.querySelector('a[href="/login"]')).toBeNull();
  });

  it('changes the edge using a keyboard-operable native button with reduced motion', () => {
    const { fixture, element } = render();
    const sheet = element.querySelector('[data-sheet]')!;
    const previous = sheet.getAttribute('d');
    const button = element.querySelector<HTMLButtonElement>('.pushpin')!;
    button.click();
    expect(button.getAttribute('aria-label')).toBeTruthy();
    expect(sheet.getAttribute('d')).not.toBe(previous);
    fixture.detectChanges();
    expect(element.querySelector('.tear.ripping')).toBeNull();
    const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    element.querySelector<HTMLButtonElement>('.top')!.click();
    expect(scroll).toHaveBeenCalledWith({ top: 0, behavior: 'instant' });
  });

  it('keeps deterministic tears finite and finishes interrupted morphs exactly at their target', () => {
    const first = makeTear(12),
      next = makeTear(13);
    expect(first).toEqual(makeTear(12));
    expect(first.ys).not.toEqual(next.ys);
    expect(introYs(first, 1)).toEqual(first.ys);
    const interrupted = morphYs(first.ys, next, 0.4);
    expect(morphYs(interrupted, first, 1)).toEqual(first.ys);
    for (const ys of [first.ys, interrupted, next.ys]) {
      expect(ys.every(Number.isFinite)).toBe(true);
      expect(sheetD(ys, 1200, 160)).not.toMatch(/NaN|Infinity/);
    }
  });
});
