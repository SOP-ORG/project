import { Booking, Order, Rental } from '../../core/models';
import { costLines, itemsSubtotal } from './request-detail.utils';

describe('request detail utils', () => {
  const order = {
    items: [
      { productId: 'p1', name: 'A', quantity: 2, unitPrice: 10 },
      { productId: 'p2', name: 'B', quantity: 1, unitPrice: 5, setupFee: 3 },
    ],
    setupFee: 3,
    deliveryFee: 4,
    totalCost: 32,
  } as unknown as Order;

  it('sums order items', () => {
    expect(itemsSubtotal(order)).toBe(25);
  });

  it('builds order lines and skips zero amounts', () => {
    const lines = costLines('order', { ...order, deliveryFee: 0 } as Order);
    expect(lines.map((l) => l.key)).toEqual([
      'requestDetail.subtotal',
      'requestDetail.setup',
      'requestDetail.total',
    ]);
    expect(lines.at(-1)).toEqual({ key: 'requestDetail.total', amount: 32, total: true });
  });

  it('includes deposit and refund for rentals', () => {
    const rental = {
      rentalCost: 60,
      setupFee: 0,
      deliveryFee: 5,
      deposit: 20,
      totalCost: 85,
      refundAmount: 10,
    } as unknown as Rental;
    const lines = costLines('rental', rental);
    expect(lines.map((l) => [l.key, l.amount])).toEqual([
      ['requestDetail.rentalCost', 60],
      ['requestDetail.delivery', 5],
      ['requestDetail.deposit', 20],
      ['requestDetail.total', 85],
      ['requestDetail.refund', 10],
    ]);
    expect(lines.at(-1)?.refund).toBe(true);
  });

  it('separates paid booking changes from the base price', () => {
    const booking = {
      totalCost: 130,
      changes: [
        { type: 'ChangeGuests', extraCost: 30, paid: true, at: '' },
        { type: 'ExtendDuration', extraCost: 50, paid: false, at: '' },
        { type: 'ChangeDate', extraCost: 20, paid: true, reverted: true, at: '' },
      ],
    } as unknown as Booking;
    expect(costLines('booking', booking).map((l) => [l.key, l.amount])).toEqual([
      ['requestDetail.base', 100],
      ['requestDetail.changes', 30],
      ['requestDetail.total', 130],
    ]);
  });
});
