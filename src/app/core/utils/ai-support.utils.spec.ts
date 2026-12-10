import { describe, expect, it } from 'vitest';
import {
  briefOf,
  linksFor,
  requestLinks,
  normalizeTopics,
  SUPPORT_TOPICS,
  supportParams,
  TOPIC_LINKS,
} from './ai-support.utils';

describe('ai-support.utils', () => {
  it('normalizeTopics keeps only known topics, dedupes and caps at two', () => {
    expect(normalizeTopics(['cancellation', 'cancellation', 'delivery', 'reviews'])).toEqual([
      'cancellation',
      'delivery',
    ]);
    expect(normalizeTopics(['nonsense', 5])).toEqual(['other']);
  });

  it('normalizeTopics drops "other" when a real topic exists and falls back on bad input', () => {
    expect(normalizeTopics(['other', 'lateReturn'])).toEqual(['lateReturn']);
    expect(normalizeTopics(undefined)).toEqual(['other']);
    expect(normalizeTopics('status')).toEqual(['other']);
  });

  it('linksFor merges topic links without duplicates, capped at three, with real routes', () => {
    const links = linksFor(['status', 'paymentDeadline']);
    expect(links.map((l) => l.key)).toEqual(['orders', 'rentals', 'bookings']);
    expect(links[0].to).toBe('/me/orders');
    expect(linksFor(['other'])).toEqual([{ key: 'contact', to: '/contact' }]);
  });

  it('every topic has links', () => {
    for (const t of SUPPORT_TOPICS) expect(TOPIC_LINKS[t].length).toBeGreaterThan(0);
  });

  it('supportParams exposes the system constants', () => {
    const p = supportParams({
      orderPaymentHours: 24,
      acceptHours: 24,
      autoCompleteDays: 3,
      changePaymentHours: 24,
      minPaymentWindowHours: 1,
      damagePercent: { minor: 25, moderate: 50, severe: 100 },
    });
    expect(p).toMatchObject({ orderHours: 24, days: 3, severe: 100 });
  });

  it('briefOf returns newest first, limited, without empty fields', () => {
    const out = briefOf(
      'order',
      [
        { id: 'a1', status: 'Pending', createdAt: '2026-01-01T00:00:00Z' },
        {
          id: 'b2',
          status: 'AwaitingPayment',
          createdAt: '2026-03-01T00:00:00Z',
          paymentDeadline: '2026-03-02T10:00:00Z',
        },
        { id: 'c3', status: 'Completed', createdAt: '2026-02-01T00:00:00Z' },
      ],
      2,
    );
    expect(out.map((r) => r.id)).toEqual(['b2', 'c3']);
    expect(out[1]).not.toHaveProperty('paymentDeadline');
  });

  it('requestLinks points to the detail page of the newest requests', () => {
    const links = requestLinks([
      { kind: 'order', id: 'o1', status: 'Pending', createdAt: '2026-01-01' },
      { kind: 'booking', id: 'b9', status: 'Confirmed', createdAt: '2026-03-01' },
      { kind: 'rental', id: 'r5', status: 'Approved', createdAt: '2026-02-01' },
      { kind: 'order', id: 'o0', status: 'Completed', createdAt: '2025-01-01' },
    ]);
    expect(links.map((l) => l.to)).toEqual(['/me/bookings/b9', '/me/rentals/r5', '/me/orders/o1']);
    expect(links[0].request).toEqual({ kind: 'booking', id: 'b9' });
    expect(requestLinks([])).toEqual([]);
  });
});
