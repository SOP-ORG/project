import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { ChartStatComponent, curve, lastChange, plot, weekly } from './chart-stat.component';

describe('chart stat', () => {
  it('compares recent points, buckets by week and keeps the curve on its points', () => {
    const points = [1, 1, 2, 3].map((value, i) => ({ label: String(i), value }));
    expect(lastChange(points)).toBeNull();
    expect(lastChange(points, 2)).toBe(150);
    const now = new Date('2026-01-29T00:00:00Z');
    const items = [
      { when: '2026-01-28T00:00:00Z', amount: 5 },
      { when: '2026-01-20T00:00:00Z', amount: 2 },
      { when: '2025-01-01T00:00:00Z', amount: 9 },
    ];
    expect(weekly(items, 2, now).map((w) => w.total)).toEqual([2, 5]);
    expect(curve(plot(points.slice(2)))).toBe('M0,36 C50,36 50,4 100,4');
  });

  it('shows a bar value on hover, keeps it on click, and returns to the total', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideTranslateService()] });
    const fixture = TestBed.createComponent(ChartStatComponent);
    fixture.componentRef.setInput('label', 'users');
    fixture.componentRef.setInput('value', 9);
    fixture.componentRef.setInput('points', [
      ...[6, 6, 6, 6, 3, 3, 3, 3].map((value, i) => ({ label: String(i), value })),
    ]);
    await fixture.whenStable();
    const el: HTMLElement = fixture.nativeElement;
    const value = () => el.querySelector('.value')?.textContent?.trim();
    const bar = el.querySelectorAll('button')[7];
    const leave = () => el.querySelector('.spark')!.dispatchEvent(new Event('mouseleave'));

    expect(value()).toBe('9');
    expect(el.querySelector('.badge')?.textContent).toContain('-50%');
    bar.dispatchEvent(new Event('mouseenter'));
    await fixture.whenStable();
    expect(value()).toBe('3');
    leave();
    await fixture.whenStable();
    expect(value()).toBe('9');
    bar.click();
    leave();
    await fixture.whenStable();
    expect(value()).toBe('3');
  });
});
