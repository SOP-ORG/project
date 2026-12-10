import { Delivery, Order, User } from '../models';
import {
  assertDeliveryTransition,
  cityLabel,
  JORDAN_CITIES,
  buildDelivery,
  buildPickup,
  canCarry,
  canDeliveryTransition,
  commonCompanyIds,
  deliveryOffers,
  feeDifference,
  isEligibleWorker,
  isAcceptExpired,
  deliveryQuote,
  maxSize,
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

  it('quotes the highest fee among candidates without naming a company', () => {
    const list = [
      company('a', [{ city: 'عمان', fee: 5 }]),
      company('b', [{ city: 'عمان', fee: 3 }]),
      company('c', [{ city: 'اربد', fee: 1 }]),
    ];
    expect(deliveryQuote(list, ['a', 'b', 'c'], 'عمان')).toEqual({
      fee: 5,
      candidateIds: ['b', 'a'],
    });
    expect(deliveryQuote(list, ['c'], 'عمان')).toBeNull();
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
    expect(canDeliveryTransition('Requested', 'Cancelled')).toBe(true);
    expect(() => assertDeliveryTransition('Accepted', 'OnTheWay')).toThrow();
  });

  it('expires an unaccepted delivery after the accept window', () => {
    const base = {
      status: 'Requested',
      purpose: 'delivery',
      createdAt: '2026-06-10T10:00:00Z',
    } as Delivery;
    expect(isAcceptExpired(base, new Date('2026-06-11T11:00:00Z'))).toBe(true);
    expect(isAcceptExpired(base, new Date('2026-06-11T09:00:00Z'))).toBe(false);
    expect(isAcceptExpired({ ...base, status: 'Accepted' }, new Date('2026-06-12'))).toBe(false);
    expect(isAcceptExpired({ ...base, purpose: 'pickup' }, new Date('2026-06-12'))).toBe(false);
  });

  it('computes the fee difference: positive is paid, negative is refunded', () => {
    expect(feeDifference(5, 8)).toBe(3);
    expect(feeDifference(8, 5)).toBe(-3);
  });

  it('builds one job per bundle with the summed fee, and a free pickup awaiting the company', () => {
    const order = (id: string, fee: number, setup: number) =>
      ({
        id,
        customerId: 'u',
        companyId: 'c1',
        addressId: 'a',
        deliveryCandidateIds: ['d1'],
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
      candidateIds: ['d1'],
    });
    const pickup = buildPickup({ id: 'x', ...job } as Delivery);
    expect(pickup).toMatchObject({ purpose: 'pickup', status: 'Requested', fee: 0 });
  });
});

describe('vehicle matching', () => {
  const worker = (vehicle: string, over: Partial<User['worker'] & object> = {}) =>
    ({
      role: 'DeliveryWorker',
      status: 'Approved',
      worker: { deliveryCompanyId: 'd1', vehicleType: vehicle, active: true, ...over },
    }) as User;

  it('lets bigger vehicles carry smaller jobs but not the reverse', () => {
    expect(canCarry(worker('motorcycle'), 'small')).toBe(true);
    expect(canCarry(worker('motorcycle'), 'medium')).toBe(false);
    expect(canCarry(worker('car'), 'medium')).toBe(true);
    expect(canCarry(worker('van'), 'medium')).toBe(true);
    expect(canCarry(worker('van'), 'xlarge')).toBe(false);
    expect(canCarry(worker('truck'), 'xlarge')).toBe(true);
  });

  it('treats a missing size as medium', () => {
    expect(canCarry(worker('motorcycle'), undefined)).toBe(false);
    expect(canCarry(worker('car'), undefined)).toBe(true);
  });

  it('takes the largest product size for the whole trip', () => {
    expect(maxSize([{ deliverySize: 'small' }, { deliverySize: 'large' }, {}])).toBe('large');
    expect(maxSize([{ deliverySize: 'small' }])).toBe('small');
  });

  it('only broadcasts to active, approved workers of the same company with a big enough vehicle', () => {
    const job = { deliveryCompanyId: 'd1', requiredSize: 'large' as const };
    expect(isEligibleWorker(worker('van'), job)).toBe(true);
    expect(isEligibleWorker(worker('car'), job)).toBe(false);
    expect(isEligibleWorker(worker('van', { active: false }), job)).toBe(false);
    expect(isEligibleWorker(worker('van', { deliveryCompanyId: 'other' }), job)).toBe(false);
    expect(isEligibleWorker({ ...worker('van'), status: 'Suspended' }, job)).toBe(false);
  });
});

describe('cityLabel', () => {
  it('maps every stored Arabic city to a translation key', () => {
    for (const c of JORDAN_CITIES) expect(cityLabel(c)).toMatch(/^cities\.[a-z]+$/);
  });

  it('accepts spelling variants and English keys', () => {
    expect(cityLabel('عمان')).toBe('cities.amman');
    expect(cityLabel('اربد')).toBe('cities.irbid');
    expect(cityLabel(' Aqaba ')).toBe('cities.aqaba');
  });

  it('passes unknown or empty values through unchanged', () => {
    expect(cityLabel('الرصيفة')).toBe('الرصيفة');
    expect(cityLabel(undefined)).toBe('');
  });
});
