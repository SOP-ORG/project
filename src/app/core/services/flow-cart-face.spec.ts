import { Booking, Order, Rental } from '../models';
import { canTransition } from '../utils/request.utils';
import { cartTotal, shipmentsOf, groupByCompany, CartItem } from './cart.service';
import { isFaceMatch, stripDataUrl } from './face-auth.service';
import { computePaymentDeadline, lazyTransitionFor } from './request-flow.service';

describe('request transitions [ملحق §2]', () => {
  it('allows only the transitions in the matrix', () => {
    expect(canTransition('order', 'Pending', 'AwaitingPayment')).toBe(true);
    expect(canTransition('order', 'Pending', 'Confirmed')).toBe(false);
    expect(canTransition('booking', 'Confirmed', 'Delivered')).toBe(false);
    expect(canTransition('rental', 'Delivered', 'EarlyReturnRequested')).toBe(false);
    expect(canTransition('rental', 'Delivered', 'Returned')).toBe(true);
    // طلبات إرجاع مبكر قديمة تبقى قابلة للاستلام كإرجاع عادي
    expect(canTransition('rental', 'EarlyReturnRequested', 'Returned')).toBe(true);
    expect(canTransition('order', 'Completed', 'Cancelled')).toBe(false);
  });
});

describe('payment deadline [ملحق §6.2]', () => {
  const now = new Date('2026-06-01T10:00:00Z');

  it('uses the chosen hours when the start is later', () => {
    const start = new Date('2026-06-05T10:00:00Z');
    expect(computePaymentDeadline(start, 24, now)).toBe('2026-06-02T10:00:00.000Z');
  });

  it('ends at the start moment when it comes first', () => {
    const start = new Date('2026-06-01T15:00:00Z');
    expect(computePaymentDeadline(start, 24, now)).toBe('2026-06-01T15:00:00.000Z');
  });

  it('refuses when less than one hour remains', () => {
    expect(() => computePaymentDeadline(new Date('2026-06-01T10:30:00Z'), 24, now)).toThrow(
      'NOT_ENOUGH_TIME',
    );
  });

  it('orders have no start moment', () => {
    expect(computePaymentDeadline(null, 2, now)).toBe('2026-06-01T12:00:00.000Z');
  });
});

describe('lazy transitions [ملحق §2]', () => {
  const now = new Date(2026, 5, 10, 12, 0);

  it('expires an overdue AwaitingPayment', () => {
    const o = {
      status: 'AwaitingPayment',
      paymentDeadline: new Date(2026, 5, 10, 11).toISOString(),
    } as Order;
    expect(lazyTransitionFor('order', o, now)).toEqual({
      status: 'Expired',
      cancelReason: 'paymentTimeout',
    });
  });

  it('expires a Pending order after 72 hours without a reply', () => {
    const fresh = { status: 'Pending', createdAt: new Date(2026, 5, 9).toISOString() } as Order;
    const stale = { status: 'Pending', createdAt: new Date(2026, 5, 7, 11).toISOString() } as Order;
    expect(lazyTransitionFor('order', fresh, now)).toBeNull();
    expect(lazyTransitionFor('order', stale, now)?.cancelReason).toBe('ownerNoResponse');
  });

  it('expires a Pending rental once its start day arrives', () => {
    const r = { status: 'Pending', startDate: '2026-06-10', createdAt: '' } as Rental;
    expect(lazyTransitionFor('rental', r, now)?.status).toBe('Expired');
  });

  it('auto-completes a booking 3 days after it ended, unless a change is unpaid', () => {
    const b = {
      status: 'Confirmed',
      date: '2026-06-06',
      endTime: '20:00',
      changes: [],
    } as unknown as Booking;
    expect(lazyTransitionFor('booking', b, now)?.status).toBe('Completed');
    const unpaid = { ...b, changes: [{ paid: false }] } as unknown as Booking;
    expect(lazyTransitionFor('booking', unpaid, now)).toBeNull();
  });

  it('never auto-completes a rental', () => {
    const r = { status: 'Delivered', startDate: '2026-01-01', endDate: '2026-01-02' } as Rental;
    expect(lazyTransitionFor('rental', r, now)).toBeNull();
  });
});

describe('cart [الدليل §7]', () => {
  const pricing = { dailyPrice: 2, weeklyPrice: 10, deposit: 5 };
  const items: CartItem[] = [
    {
      key: 'a',
      kind: 'buy',
      productId: 'p1',
      companyId: 'c1',
      name: 'a',
      quantity: 2,
      unitPrice: 30,
      deliveryCompanyIds: ['d1'],
      setupFee: 0,
      setup: false,
    },
    {
      key: 'b',
      kind: 'buy',
      productId: 'p2',
      companyId: 'c1',
      name: 'b',
      quantity: 1,
      unitPrice: 5,
      deliveryCompanyIds: ['d1'],
      setupFee: 0,
      setup: false,
    },
    {
      key: 'c',
      kind: 'rent',
      productId: 'p3',
      companyId: 'c2',
      name: 'c',
      quantity: 10,
      deliveryCompanyIds: ['d1'],
      setupFee: 0,
      startDate: '2026-06-01',
      endDate: '2026-06-03',
      pricing,
    },
  ];

  it('groups purchases per company and keeps rentals separate', () => {
    const groups = groupByCompany(items);
    expect(groups.map((g) => [g.companyId, g.buy.length, g.rent.length])).toEqual([
      ['c1', 2, 0],
      ['c2', 0, 1],
    ]);
  });

  it('totals items and rentals before delivery (delivery is chosen at checkout)', () => {
    // شراء: 65. تأجير: 60 + تأمين 50.
    expect(cartTotal(items)).toBe(175);
  });

  it('splits the cart into shipments: one per company order, one per rental', () => {
    const s = shipmentsOf(items);
    expect(s.map((x) => x.key)).toEqual(['order:c1', 'rental:c']);
    expect(s[0].items.length).toBe(2);
    expect(s[0].allowedIds).toEqual(['d1']);
  });
});

describe('face helpers', () => {
  it('strips the data URL prefix', () => {
    expect(stripDataUrl('data:image/jpeg;base64,AAAB')).toBe('AAAB');
    expect(stripDataUrl('AAAB')).toBe('AAAB');
  });

  it('requires a valid score at the strict provider threshold', () => {
    const thresholds = { '1e-3': 62, '1e-4': 69, '1e-5': 74 };
    expect(isFaceMatch({ confidence: 80, thresholds })).toBe(true);
    expect(isFaceMatch({ confidence: 74, thresholds })).toBe(true);
    expect(isFaceMatch({ confidence: 73.9, thresholds })).toBe(false);
    expect(isFaceMatch({ confidence: 99 })).toBe(false);
    expect(isFaceMatch({ confidence: 101, thresholds })).toBe(false);
  });
});
