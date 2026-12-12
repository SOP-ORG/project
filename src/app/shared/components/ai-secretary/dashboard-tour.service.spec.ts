import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DashboardTourService, wantsDashboardTour } from './dashboard-tour.service';

afterEach(() => {
  document.querySelectorAll('[data-secretary-tour]').forEach(e => e.remove());
  TestBed.resetTestingModule();
});

describe('dashboard narration tour', () => {
  it('recognizes explanations without intercepting ordinary dashboard navigation', () => {
    expect(wantsDashboardTour('اشرح لي لوحة التحكم')).toBe(true);
    expect(wantsDashboardTour('اعطيني جولة بالداشبورد')).toBe(true);
    expect(wantsDashboardTour('Walk me through the dashboard')).toBe(true);
    expect(wantsDashboardTour('افتح لوحة التحكم')).toBe(false);
    expect(wantsDashboardTour('اشرح طريقة الدفع')).toBe(false);
  });

  it('highlights only authored sections and clears previous targets on stop', () => {
    const quick = document.createElement('section');
    quick.dataset['secretaryTour'] = 'quick';
    const summary = document.createElement('section');
    summary.dataset['secretaryTour'] = 'summary';
    const scroll = vi.fn();
    quick.scrollIntoView = scroll;
    summary.scrollIntoView = scroll;
    document.body.append(quick, summary);
    const tour = TestBed.inject(DashboardTourService);
    expect(tour.steps()).toEqual(['quick', 'summary']);
    tour.show('quick');
    tour.show('quick');
    expect(scroll).toHaveBeenCalledTimes(1);
    tour.show('summary');
    expect(quick.classList.contains('secretary-tour-active')).toBe(false);
    expect(summary.classList.contains('secretary-tour-active')).toBe(true);
    tour.clear();
    expect(summary.classList.contains('secretary-tour-active')).toBe(false);
    tour.show('body');
    expect(scroll).toHaveBeenCalledTimes(2);
  });
});
