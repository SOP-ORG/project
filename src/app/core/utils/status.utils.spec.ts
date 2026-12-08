import { holdsCapacity, isFinal, isOpen, isPaymentOverdue } from './status.utils';

describe('status.utils [ملحق §1]', () => {
  const now = new Date('2026-06-10T12:00:00Z');
  const future = '2026-06-10T13:00:00Z';
  const past = '2026-06-10T11:00:00Z';

  it('Pending is open but does not hold capacity', () => {
    expect(isOpen({ status: 'Pending' }, now)).toBe(true);
    expect(holdsCapacity({ status: 'Pending' }, now)).toBe(false);
  });

  it('AwaitingPayment holds capacity only before the deadline', () => {
    expect(holdsCapacity({ status: 'AwaitingPayment', paymentDeadline: future }, now)).toBe(true);
    expect(holdsCapacity({ status: 'AwaitingPayment', paymentDeadline: past }, now)).toBe(false);
    expect(isOpen({ status: 'AwaitingPayment', paymentDeadline: past }, now)).toBe(false);
    expect(isPaymentOverdue({ status: 'AwaitingPayment', paymentDeadline: past }, now)).toBe(true);
  });

  it('a deadline on a non-AwaitingPayment request is ignored', () => {
    expect(isPaymentOverdue({ status: 'Confirmed', paymentDeadline: past }, now)).toBe(false);
    expect(holdsCapacity({ status: 'Confirmed', paymentDeadline: past }, now)).toBe(true);
  });

  it('Confirmed, Delivered and EarlyReturnRequested hold capacity', () => {
    for (const status of ['Confirmed', 'Delivered', 'EarlyReturnRequested'] as const) {
      expect(holdsCapacity({ status }, now)).toBe(true);
    }
  });

  it('final statuses neither hold nor stay open', () => {
    for (const status of ['Completed', 'Rejected', 'Expired', 'Cancelled'] as const) {
      expect(isFinal(status)).toBe(true);
      expect(holdsCapacity({ status }, now)).toBe(false);
      expect(isOpen({ status }, now)).toBe(false);
    }
    expect(isFinal('Pending')).toBe(false);
  });
});
