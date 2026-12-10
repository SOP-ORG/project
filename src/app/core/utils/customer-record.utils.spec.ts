import { Booking, Order, Rental } from '../models';
import { customerRecord } from './customer-record.utils';

const rental = (r: Partial<Rental>): Rental =>
  ({
    status: 'Completed',
    startDate: '2030-01-01',
    endDate: '2030-01-03',
    createdAt: '2030-01-01T00:00:00Z',
    ...r,
  }) as Rental;

describe('customerRecord', () => {
  const today = '2030-02-01';

  it('reports no history for a new customer', () => {
    expect(customerRecord([], [], [], today).level).toBe('none');
  });

  it('is good with completed requests and no notes', () => {
    const r = customerRecord([rental({})], [{ status: 'Completed' } as Order], [], today);
    expect(r).toMatchObject({ completed: 2, lateReturns: 0, level: 'good' });
  });

  it('flags one late return as caution', () => {
    const r = customerRecord([rental({ lateFee: 6 }), rental({})], [], [], today);
    expect(r).toMatchObject({ lateReturns: 1, level: 'caution' });
  });

  it('flags unpaid dues, items still out after the end date, or repeated damage as risk', () => {
    expect(customerRecord([rental({ amountDue: 40 })], [], [], today)).toMatchObject({
      unpaidDues: 1,
      unpaidAmount: 40,
      level: 'risk',
    });
    expect(customerRecord([rental({ amountDue: 40, duePaidAt: 'x' })], [], [], today).level).toBe(
      'good',
    );
    expect(
      customerRecord([rental({ status: 'Delivered', endDate: '2030-01-20' })], [], [], today),
    ).toMatchObject({ lateNow: 1, level: 'risk' });
    expect(
      customerRecord(
        [rental({ damageGrade: 'severe' }), rental({ damageGrade: 'moderate' })],
        [],
        [],
        today,
      ),
    ).toMatchObject({ damaged: 2, level: 'risk' });
  });

  it('counts approved requests that expired without payment', () => {
    const b = { status: 'Expired', createdAt: '2030-01-01T00:00:00Z' } as Booking;
    expect(customerRecord([], [], [b], today)).toMatchObject({
      expiredUnpaid: 1,
      level: 'caution',
    });
  });
});
