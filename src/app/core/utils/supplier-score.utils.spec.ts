import { onTimeDeliveryRate as onTimeRateOf } from './supplier-score.utils';
import { describe, expect, it } from 'vitest';
import { Booking, Order, Rental, Review } from '../models';
import { businessStats, KindedRequest } from './stats.utils';
import {
  compareByScore,
  isSupplierReview,
  itemCounts,
  supplierScore,
  supplierScores,
} from './supplier-score.utils';

const now = new Date('2026-12-10T10:00:00Z');
const order = (companyId: string, status: Order['status']): KindedRequest => ({
  kind: 'order',
  r: { id: 'o', companyId, status, totalCost: 10, createdAt: '2026-11-01T00:00:00Z' } as Order,
});
const rental = (companyId: string, status: Rental['status']): KindedRequest => ({
  kind: 'rental',
  r: { id: 'r', companyId, status, totalCost: 10, createdAt: '2026-11-01T00:00:00Z' } as Rental,
});
const booking = (providerId: string, status: Booking['status']): KindedRequest => ({
  kind: 'booking',
  r: { id: 'b', providerId, status, totalCost: 10, createdAt: '2026-11-01T00:00:00Z' } as Booking,
});
const review = (targetType: Review['targetType'], targetId: string, rating: number): Review =>
  ({ id: 'x', targetType, targetId, rating }) as Review;

describe('supplier score [الميزة 29]', () => {
  it('matches the dashboard formula and explains its parts', () => {
    const reqs = [
      order('c1', 'Completed'),
      order('c1', 'Completed'),
      rental('c1', 'Completed'),
      order('c1', 'Rejected'),
    ];
    const s = supplierScore(businessStats(reqs, now), 4, 2);
    // 100 × (0.5 × 4/5 + 0.3 × 3/4 + 0.2 × (1 − 1/4)) = 40 + 22.5 + 15 = 77.5 → 78
    expect(s.score).toBe(78);
    expect(s.level).toBe('good');
    expect(s.completionRate).toBe(0.75);
    expect(s.acceptanceRate).toBe(0.75);
    expect(s.completed).toBe(3);
    expect(s.totalReceived).toBe(4);
  });

  it('calls a supplier new until it has a review or 3 decided requests', () => {
    // طلب مرفوض واحد لا يحكم على مورّد
    expect(supplierScore(businessStats([order('c1', 'Rejected')], now), 0, 0).level).toBe('new');
    // طلبات جارية فقط
    const active = [order('c1', 'Confirmed'), order('c1', 'Confirmed'), order('c1', 'Confirmed')];
    const s = supplierScore(businessStats(active, now), 0, 0);
    expect(s.level).toBe('new');
    expect(s.completionRate).toBeNull();
    // تقييم واحد يكفي
    expect(supplierScore(businessStats([], now), 5, 1).level).not.toBe('new');
    // 3 طلبات محسومة تكفي
    const decided = [order('c1', 'Completed'), order('c1', 'Completed'), order('c1', 'Rejected')];
    expect(supplierScore(businessStats(decided, now), 0, 0).level).not.toBe('new');
  });

  it('maps scores to levels at 85, 70 and 50', () => {
    const level = (ratingAvg: number, completed: number, rejected: number) => {
      const reqs = [
        ...Array.from({ length: completed }, () => order('c1', 'Completed')),
        ...Array.from({ length: rejected }, () => order('c1', 'Rejected')),
      ];
      return supplierScore(businessStats(reqs, now), ratingAvg, 1);
    };
    expect(level(5, 4, 0)).toMatchObject({ score: 100, level: 'excellent' });
    expect(level(4, 4, 1)).toMatchObject({ score: 80, level: 'good' });
    expect(level(3, 2, 2)).toMatchObject({ score: 55, level: 'fair' });
    expect(level(1, 0, 4)).toMatchObject({ score: 10, level: 'low' });
  });

  it('scores every supplier from its own requests and reviews of its items', () => {
    const reqs = [
      order('c1', 'Completed'),
      rental('c1', 'Completed'),
      booking('p1', 'Completed'),
      booking('p1', 'Rejected'),
    ];
    const reviews = [
      review('product', 'prod1', 5),
      review('business', 'c1', 3),
      review('service', 'svc1', 2),
      review('product', 'unknown', 1),
      review('package', 'k1', 1),
    ];
    const owners = new Map([
      ['prod1', 'c1'],
      ['svc1', 'p1'],
    ]);
    const scores = supplierScores(['c1', 'p1', 'c9'], reqs, reviews, owners, now);
    expect(scores.get('c1')).toMatchObject({ ratingAvg: 4, ratingCount: 2, completed: 2 });
    expect(scores.get('p1')).toMatchObject({ ratingAvg: 2, ratingCount: 1, totalReceived: 2 });
    expect(scores.get('c9')!.level).toBe('new');
  });

  it('sorts scored suppliers by score, new ones last', () => {
    const s = (score: number, level: 'good' | 'new', ratingCount = 0) =>
      ({ score, level, ratingCount }) as never;
    const list = [s(0, 'new'), s(70, 'good'), s(90, 'good'), undefined, s(90, 'good', 5)];
    expect([...list].sort(compareByScore).map((x) => x && [x['score'], x['ratingCount']])).toEqual([
      [90, 5],
      [90, 0],
      [70, 0],
      [0, 0],
      undefined,
    ]);
  });

  it('counts only reviews of the supplier itself and of its own item type', () => {
    // معرّفات متكررة بين المجموعات: منتج 7 للشركة 8، وخدمة 8 لمزوّد آخر، وشركة 7 أخرى.
    const items = new Set(['7']);
    expect(isSupplierReview(review('business', '8', 5), '8', 'product', items)).toBe(true);
    expect(isSupplierReview(review('product', '7', 5), '8', 'product', items)).toBe(true);
    expect(isSupplierReview(review('service', '8', 4), '8', 'product', items)).toBe(false);
    expect(isSupplierReview(review('business', '7', 4), '8', 'product', items)).toBe(false);
    expect(isSupplierReview(review('service', '7', 4), '8', 'product', items)).toBe(false);
  });

  it('counts products per company and services per provider', () => {
    const counts = itemCounts(
      [{ companyId: 'c1' }, { companyId: 'c1' }, { companyId: 'c2' }],
      [{ providerId: 'p1' }],
    );
    expect(counts.get('c1')).toEqual({ products: 2, services: 0 });
    expect(counts.get('p1')).toEqual({ products: 0, services: 1 });
    expect(counts.get('none')).toBeUndefined();
  });
});

describe('on-time delivery', () => {
  const rental = { kind: 'rental' as const, r: { id: 'r1', startDate: '2026-12-10' } as never };
  const delivery = (deliveredAt: string, purpose = 'delivery') =>
    ({ kind: 'rental', purpose, deliveredAt, requestIds: ['r1'], ownerId: 'c' }) as never;

  it('counts only outbound rental deliveries against the rental start date', () => {
    expect(onTimeRateOf([rental], [])).toBeNull();
    expect(
      onTimeRateOf(
        [rental],
        [
          delivery('2026-12-10T09:00:00'),
          delivery('2026-12-12T09:00:00'),
          delivery('2026-12-20T09:00:00', 'pickup'),
        ],
      ),
    ).toBe(0.5);
  });
});
