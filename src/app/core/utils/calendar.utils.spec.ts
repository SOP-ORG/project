import { describe, expect, it } from 'vitest';
import { Booking, Rental } from '../models';
import { bookingEvents, rentalEvents } from './calendar.utils';

const now = new Date('2027-01-01T10:00:00');

describe('calendar.utils', () => {
  it('rentalEvents shows holding and pending rentals with an exclusive end date', () => {
    const rentals = [
      {
        id: '1',
        productId: 'p',
        quantity: 3,
        startDate: '2027-01-05',
        endDate: '2027-01-07',
        status: 'Confirmed',
      },
      {
        id: '2',
        productId: 'p',
        quantity: 1,
        startDate: '2027-01-08',
        endDate: '2027-01-08',
        status: 'Pending',
      },
      {
        id: '3',
        productId: 'p',
        quantity: 1,
        startDate: '2027-01-09',
        endDate: '2027-01-09',
        status: 'Rejected',
      },
      {
        id: '4',
        productId: 'p',
        quantity: 1,
        startDate: '2027-01-10',
        endDate: '2027-01-10',
        status: 'AwaitingPayment',
        paymentDeadline: '2026-12-31T00:00:00',
      },
    ] as Rental[];
    const ev = rentalEvents(rentals, new Map([['p', 'Chair']]), now);
    expect(ev.map((e) => e.id)).toEqual(['rental-1', 'rental-2']);
    expect(ev[0]).toMatchObject({
      title: 'Chair × 3',
      start: '2027-01-05',
      end: '2027-01-08',
      allDay: true,
      kind: 'confirmed',
    });
    expect(ev[1].kind).toBe('tentative');
  });

  it('bookingEvents uses date and times, with a fallback name', () => {
    const bookings = [
      {
        id: 'b',
        serviceId: 's9',
        date: '2027-02-01',
        startTime: '18:00',
        endTime: '22:00',
        guests: 40,
        status: 'Confirmed',
      },
    ] as Booking[];
    const [e] = bookingEvents(bookings, new Map(), now);
    expect(e).toMatchObject({
      title: '#s9 (40)',
      start: '2027-02-01T18:00',
      end: '2027-02-01T22:00',
      allDay: false,
    });
  });
});
