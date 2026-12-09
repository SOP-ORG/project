import { Delivery, Order, User } from '../models';
import {
  assertDeliveryTransition,
  buildDelivery,
  buildPickup,
  canDeliveryTransition,
  commonCompanyIds,
  deliveryOffers,
  feeDifference,
  isReselectExpired,
  normalizeCity,
  setupCost,
  zoneFee,
} from './delivery.utils';

const company = (id: string, zones: { city: string; fee: number }[], over: Partial<User> = {}) =>
  ({
    id,
    role: 'DeliveryCompany',
    status: 'Approved',
    business: { deliveryZones: zones },
    ...over,
  }) as User;

describe('delivery zones and offers', () => {
  it('matches cities ignoring hamza, taa marbuta and spacing', () => {
    expect(normalizeCity(' عمّان ')).toBe(normalizeCity('عمان'));
    expect(normalizeCity('إربد')).toBe(normalizeCity('اربد'));
    expect(zoneFee([{ city: 'عمان', fee: 3 }], 'عمّان')).toBe(3);
    expect(zoneFee([{ city: 'عمان', fee: 3 }], 'إربد')).toBeNull();
  });

  it('offers only approved companies that are allowed and serve the city, cheapest first', () => {
    const list = [
      company('a', [{ city: 'عمان', fee: 5 }]),
      company('b', [{ city: 'عمان', fee: 3 }]),
      company('c', [{ city: 'اربد', fee: 1 }]),
      company('d', [{ city: 'عمان', fee: 2 }], { status: 'Pending' }),
      company('e', [{ city: 'عمان', fee: 1 }]),
    ];
    const offers = deliveryOffers(list, ['a', 'b', 'c', 'd'], 'عمان');
    expect(offers.map((o) => o.company.id)).toEqual(['b', 'a']);
    expect(deliveryOffers(list, ['a', 'b'], 'عمان', ['b']).map((o) => o.company.id)).toEqual(['a']);
  });

  it('intersects the allowed companies of several products', () => {
    expect(
      commonCompanyIds([
        ['a', 'b'],
        ['b', 'c'],
      ]),
    ).toEqual(['b']);
    expect(commonCompanyIds([['a'], ['b']])).toEqual([]);
    expect(commonCompanyIds([])).toEqual([]);
  });

  it('prices setup per unit and treats missing as zero', () => {
    expect(setupCost(4, 3)).toBe(12);
    expect(setupCost(undefined, 3)).toBe(0);
  });
});

describe('delivery lifecycle', () => {
  it('allows the agreed path and nothing else', () => {
    const path = [
      'Requested',
      'Accepted',
      'Assigned',
      'PickedUp',
      'OnTheWay',
      'Delivered',
    ] as const;
    for (let i = 0; i < path.length - 1; i++) {
      expect(canDeliveryTransition(path[i], path[i + 1])).toBe(true);
    }
    expect(canDeliveryTransition('Requested', 'Delivered')).toBe(false);
    expect(canDeliveryTransition('Delivered', 'Cancelled')).toBe(false);
    expect(canDeliveryTransition('Rejected', 'Requested')).toBe(true);
    expect(() => assertDeliveryTransition('Accepted', 'OnTheWay')).toThrow();
  });

  it('expires the reselect window only for rejected jobs past the deadline', () => {
    const base = { status: 'Rejected', reselectUntil: '2026-06-10T10:00:00Z' } as Delivery;
    expect(isReselectExpired(base, new Date('2026-06-10T11:00:00Z'))).toBe(true);
    expect(isReselectExpired(base, new Date('2026-06-10T09:00:00Z'))).toBe(false);
    expect(isReselectExpired({ ...base, status: 'Requested' }, new Date('2026-06-11'))).toBe(false);
  });

  it('computes the fee difference: positive is paid, negative is refunded', () => {
    expect(feeDifference(5, 8)).toBe(3);
    expect(feeDifference(8, 5)).toBe(-3);
  });

  it('builds one job per bundle with the summed fee, and a free accepted pickup', () => {
    const order = (id: string, fee: number, setup: number) =>
      ({
        id,
        customerId: 'u',
        companyId: 'c1',
        addressId: 'a',
        deliveryCompanyId: 'd1',
        deliveryCity: 'عمان',
        deliveryFee: fee,
        setupFee: setup,
        bundleId: 'B-1',
      }) as Order;
    const job = buildDelivery('order', [order('o1', 7, 0), order('o2', 0, 2)]);
    expect(job).toMatchObject({
      status: 'Requested',
      fee: 7,
      setupRequired: true,
      requestIds: ['o1', 'o2'],
      deliveryCompanyId: 'd1',
    });
    const pickup = buildPickup({ id: 'x', ...job } as Delivery);
    expect(pickup).toMatchObject({ purpose: 'pickup', status: 'Accepted', fee: 0 });
  });
});
