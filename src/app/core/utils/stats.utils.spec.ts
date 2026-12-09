import { describe, expect, it } from 'vitest';
import { Booking, Order, Rental } from '../models';
import {
  businessStats,
  countBy,
  effectiveStatus,
  isPaid,
  KindedRequest,
  netAmount,
  qualityScore,
  revenueByMonth,
  statusBucket,
  topItems,
} from './stats.utils';

function order(p: Partial<Order>): KindedRequest {
  return {
    kind: 'order',
    r: {
      id: 'o',
      status: 'Completed',
      totalCost: 100,
      createdAt: '2026-10-05T10:00:00.000Z',
      ...p,
    } as Order,
  };
}
function rental(p: Partial<Rental>): KindedRequest {
  return {
    kind: 'rental',
    r: {
      id: 'r',
      status: 'Completed',
      totalCost: 150,
      deposit: 50,
      createdAt: '2026-10-05T10:00:00.000Z',
      ...p,
    } as Rental,
  };
}

describe('stats.utils', () => {
  it('netAmount strips deposit for rentals and adds late fee', () => {
    expect(netAmount(order({ totalCost: 100 }))).toBe(100);
    expect(netAmount(rental({ totalCost: 150, deposit: 50 }))).toBe(100);
    expect(netAmount(rental({ totalCost: 150, deposit: 50, lateFee: 20 }))).toBe(120);
  });

  it('effectiveStatus treats overdue AwaitingPayment as Expired', () => {
    const past = {
      id: 'x',
      status: 'AwaitingPayment',
      paymentDeadline: '2020-01-01T00:00:00.000Z',
    } as Order;
    expect(effectiveStatus(past)).toBe('Expired');
    const ok = { id: 'y', status: 'Confirmed' } as Order;
    expect(effectiveStatus(ok)).toBe('Confirmed');
  });

  it('isPaid uses paidAt or post-payment status', () => {
    expect(isPaid({ status: 'Pending' } as Order)).toBe(false);
    expect(isPaid({ status: 'AwaitingPayment' } as Order)).toBe(false);
    expect(isPaid({ status: 'Confirmed' } as Order)).toBe(true);
    expect(isPaid({ status: 'Pending', paidAt: '2026-01-01' } as Order)).toBe(true);
  });

  it('statusBucket maps every status', () => {
    expect(statusBucket('Pending')).toBe('pending');
    expect(statusBucket('AwaitingPayment')).toBe('pending');
    expect(statusBucket('Delivered')).toBe('active');
    expect(statusBucket('Completed')).toBe('completed');
    expect(statusBucket('Rejected')).toBe('rejected');
  });

  it('businessStats counts buckets and sums paid revenue only', () => {
    const reqs = [
      order({ status: 'Completed', totalCost: 100 }),
      order({ status: 'Pending', totalCost: 999 }),
      rental({ status: 'Delivered', totalCost: 150, deposit: 50 }),
      order({ status: 'Rejected', totalCost: 999 }),
    ];
    const s = businessStats(reqs);
    expect(s.total).toBe(4);
    expect(s.revenue).toBe(200); // 100 + (150-50), pending & rejected excluded
    expect(s.byBucket.pending).toBe(1);
    expect(s.byBucket.active).toBe(1);
    expect(s.byBucket.completed).toBe(1);
    expect(s.byBucket.rejected).toBe(1);
    expect(s.pendingAction).toBe(1);
  });

  it('qualityScore follows the documented formula', () => {
    // perfect: rating 5, all completed, none rejected → 100
    expect(
      qualityScore({
        ratingAvg: 5,
        ratingCount: 10,
        completed: 10,
        rejected: 0,
        cancelled: 0,
        expired: 0,
        totalReceived: 10,
      }),
    ).toBe(100);
    // no data → 0
    expect(
      qualityScore({
        ratingAvg: 0,
        ratingCount: 0,
        completed: 0,
        rejected: 0,
        cancelled: 0,
        expired: 0,
        totalReceived: 0,
      }),
    ).toBe(0);
    // rating 4/5, 8 completed of 10 decided, 2 rejected of 10 received
    // 100*(0.5*0.8 + 0.3*0.8 + 0.2*0.8) = 100*0.8 = 80
    expect(
      qualityScore({
        ratingAvg: 4,
        ratingCount: 10,
        completed: 8,
        rejected: 2,
        cancelled: 0,
        expired: 0,
        totalReceived: 10,
      }),
    ).toBe(80);
  });

  it('topItems aggregates and sorts', () => {
    const top = topItems([
      { id: 'a', name: 'A', count: 2 },
      { id: 'b', name: 'B', count: 6 },
      { id: 'a', name: 'A', count: 3 },
    ]);
    expect(top[0]).toEqual({ id: 'b', name: 'B', count: 6 });
    expect(top[1]).toEqual({ id: 'a', name: 'A', count: 5 });
  });

  it('revenueByMonth buckets paid requests into the last months', () => {
    const now = new Date(2026, 11, 15); // Dec 2026
    const rows = revenueByMonth(
      [
        order({ status: 'Completed', totalCost: 100, paidAt: '2026-12-01T00:00:00.000Z' }),
        order({ status: 'Completed', totalCost: 50, paidAt: '2026-11-10T00:00:00.000Z' }),
        order({ status: 'Pending', totalCost: 999, createdAt: '2026-12-02T00:00:00.000Z' }),
      ],
      6,
      now,
    );
    expect(rows.length).toBe(6);
    expect(rows.at(-1)).toEqual({ month: '2026-12', total: 100 });
    expect(rows.at(-2)).toEqual({ month: '2026-11', total: 50 });
  });

  it('countBy groups by key', () => {
    expect(countBy([{ c: 'x' }, { c: 'x' }, { c: 'y' }], (i) => i.c)).toEqual({ x: 2, y: 1 });
  });
});
