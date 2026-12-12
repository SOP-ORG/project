import { Order, Rental } from '../models';
import type { EventRequest } from '../services/event-planning.service';
import { greenFacts, greenMetrics } from './sustainability.utils';

const rental = (
  id: string,
  companyId: string,
  quantity: number,
  status = 'Approved',
): EventRequest => ({
  kind: 'rental',
  r: { id, companyId, quantity, status, deliveryCity: 'Amman' } as unknown as Rental,
});
const order = (
  id: string,
  companyId: string,
  qty: number[],
  status = 'Approved',
): EventRequest => ({
  kind: 'order',
  r: {
    id,
    companyId,
    status,
    deliveryCity: 'Amman',
    items: qty.map((quantity) => ({ quantity })),
  } as unknown as Order,
});
const booking: EventRequest = {
  kind: 'booking',
  r: { id: 'b', providerId: 'p', status: 'Approved' } as never,
};

describe('greenMetrics', () => {
  const cities: Record<string, string> = { c1: 'amman', c2: 'Zarqa' };
  const cityOf = (id: string) => cities[id];

  it('counts rented and bought units, deliveries and local suppliers', () => {
    const m = greenMetrics(
      [rental('r1', 'c1', 30), rental('r2', 'c1', 10), order('o1', 'c2', [5, 5]), booking],
      cityOf,
    );
    expect(m.rentedUnits).toBe(40);
    expect(m.boughtUnits).toBe(10);
    expect(m.rentShare).toBe(80);
    expect(m.deliveries).toBe(2);
    expect(m.localSuppliers).toBe(1);
    expect(m.knownSuppliers).toBe(2);
    expect(m.bookings).toBe(1);
    // 0.8*50 + (25-5) + 12.5
    expect(m.score).toBe(73);
  });

  it('ignores cancelled requests and gives no score without items', () => {
    const m = greenMetrics([rental('r1', 'c1', 30, 'Cancelled'), booking], cityOf);
    expect(m.rentedUnits).toBe(0);
    expect(m.rentShare).toBeNull();
    expect(m.score).toBeNull();
  });

  it('unknown supplier cities count as half the local points', () => {
    const m = greenMetrics([rental('r1', 'x', 1)], () => undefined);
    expect(m.knownSuppliers).toBe(0);
    expect(m.score).toBe(Math.round(50 + 25 + 12.5));
  });

  it('greenFacts lists the numbers for the model', () => {
    const text = greenFacts(greenMetrics([rental('r1', 'c1', 2)], cityOf));
    expect(text).toContain('Rent share: 100%');
    expect(text).toContain('1 of 1');
  });
});
