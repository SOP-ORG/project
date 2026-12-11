import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { KindedRequest } from '../../../core/utils/stats.utils';
import { monthKeys, monthlySeries, RequestExplorerComponent } from './request-explorer.component';

const order = (id: string, status: string, createdAt: string): KindedRequest => ({
  kind: 'order',
  r: {
    id,
    status,
    createdAt,
    totalCost: 10,
    items: [{ productId: 'p', name: 'Chair', quantity: 2, unitPrice: 5 }],
    companyId: 'c',
  } as never,
});

describe('request explorer', () => {
  it('lists month keys oldest first across a year boundary', () => {
    expect(monthKeys(3, new Date(2026, 0, 15))).toEqual(['2025-11', '2025-12', '2026-01']);
  });

  it('counts requests per month', () => {
    const data = monthlySeries(
      [order('1', 'Pending', '2026-01-02T10:00:00')],
      'count',
      2,
      new Date(2026, 0, 15),
    );
    expect(data.map((m) => m.total)).toEqual([0, 1]);
  });

  it('filters by status and opens a row to show its details', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideTranslateService()] });
    const fixture = TestBed.createComponent(RequestExplorerComponent);
    const now = new Date().toISOString();
    fixture.componentRef.setInput('requests', [
      order('1', 'Pending', now),
      order('2', 'Completed', now),
    ]);
    await fixture.whenStable();
    const el: HTMLElement = fixture.nativeElement;
    const rows = () => el.querySelectorAll<HTMLButtonElement>('app-record-list .row');
    expect(rows().length).toBe(2);

    el.querySelectorAll<HTMLButtonElement>('.chips button')[1].click();
    await fixture.whenStable();
    expect(rows().length).toBe(1);

    rows()[0].click();
    await fixture.whenStable();
    expect(rows()[0].getAttribute('aria-expanded')).toBe('true');
    expect(el.querySelector('dl:not(.summary)')?.textContent).toContain('Chair × 2');
  });
});
