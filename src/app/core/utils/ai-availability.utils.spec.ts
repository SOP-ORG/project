import { describe, expect, it } from 'vitest';
import { Product, Rental } from '../models';
import {
  AvailabilityRequest,
  missingFields,
  normalizeAvailabilityRequest,
  planAvailability,
  resolveAvailabilityRelativeDate,
  splitAcross,
} from './ai-availability.utils';

const NOW = new Date('2027-01-01T10:00:00');
const cats = [{ id: 'c1', nameAr: 'كراسي', nameEn: 'Chairs' }];

function product(over: Partial<Product>): Product {
  return {
    id: 'p',
    companyId: 'co',
    categoryId: 'c1',
    name: 'Gold chair',
    description: '',
    images: [],
    offerType: 'both',
    salePrice: 20,
    dailyPrice: 2,
    deposit: 5,
    deliveryCompanyIds: ['d'],
    totalQuantity: 50,
    soldQuantity: 0,
    condition: 'New',
    specifications: [],
    qrCode: 'q',
    keywords: ['chair'],
    ratingAvg: 4,
    ratingCount: 1,
    createdAt: '2026-01-01',
    ...over,
  } as Product;
}

function rental(over: Partial<Rental>): Rental {
  return {
    id: 'r',
    productId: 'p',
    startDate: '2027-01-10',
    endDate: '2027-01-12',
    quantity: 10,
    status: 'Confirmed',
    ...over,
  } as Rental;
}

const rent = (over: Partial<AvailabilityRequest> = {}): AvailabilityRequest => ({
  keywords: ['chair'],
  categoryIds: [],
  mode: 'rent',
  quantity: 30,
  start: '2027-01-10',
  end: '2027-01-11',
  ...over,
});

describe('normalizeAvailabilityRequest', () => {
  it('keeps valid values and fills the end date from the start', () => {
    const r = normalizeAvailabilityRequest(
      { keywords: ['Chair', 'chair', '12'], mode: 'rent', quantity: 40, start: '2027-02-01' },
      cats,
      '2027-01-01',
    );
    expect(r).toMatchObject({
      keywords: ['chair'],
      mode: 'rent',
      quantity: 40,
      start: '2027-02-01',
      end: '2027-02-01',
    });
  });

  it('drops past or malformed dates and bad quantities', () => {
    const r = normalizeAvailabilityRequest(
      { mode: 'rent', quantity: -4, start: '2020-01-01', end: '2020-01-05' },
      cats,
      '2027-01-01',
    );
    expect(r.start).toBeNull();
    expect(r.end).toBeNull();
    expect(r.quantity).toBe(1);
    expect(
      normalizeAvailabilityRequest({ start: '2027-13-40' }, cats, '2027-01-01').start,
    ).toBeNull();
  });

  it('fixes a reversed range and falls back to buy', () => {
    const r = normalizeAvailabilityRequest(
      { mode: 'weird', start: '2027-03-10', end: '2027-03-01' },
      cats,
      '2027-01-01',
    );
    expect(r.end).toBe('2027-03-10');
    expect(r.mode).toBe('buy');
  });

  it('infers categories from keywords and reports what is missing', () => {
    const r = normalizeAvailabilityRequest(
      { keywords: ['chairs'], mode: 'rent' },
      cats,
      '2027-01-01',
    );
    expect(r.categoryIds).toEqual(['c1']);
    expect(missingFields(r)).toBe('dates');
    expect(missingFields({ ...r, keywords: [], categoryIds: [] })).toBe('what');
    expect(missingFields({ ...r, mode: 'buy' })).toBeNull();
  });
});

describe('resolveAvailabilityRelativeDate', () => {
  it('resolves Arabic tomorrow from the supplied local today, not from the model guess', () => {
    const r = resolveAvailabilityRelativeDate(
      rent({ start: '2026-12-12', end: '2026-12-12' }),
      'بدي 300 كرسي للإيجار بكرة بعمان',
      '2026-12-12',
    );
    expect(r.start).toBe('2026-12-13');
    expect(r.end).toBe('2026-12-13');
  });

  it('handles the day after tomorrow and preserves an extracted duration', () => {
    const r = resolveAvailabilityRelativeDate(
      rent({ start: '2026-12-12', end: '2026-12-14' }),
      'rent chairs the day after tomorrow',
      '2026-12-12',
    );
    expect(r.start).toBe('2026-12-14');
    expect(r.end).toBe('2026-12-16');
  });
});

describe('planAvailability', () => {
  it('full: one company covers the request, cheapest first', () => {
    const a = product({ id: 'a', dailyPrice: 5 });
    const b = product({ id: 'b', dailyPrice: 3 });
    const plan = planAvailability([a, b], [], [], rent({ quantity: 20 }), NOW);
    expect(plan.status).toBe('full');
    expect(plan.singles.map((o) => o.product.id)).toEqual(['b', 'a']);
  });

  it('rented units are subtracted for the requested period only', () => {
    const p = product({ id: 'p', totalQuantity: 50 });
    const busy = [rental({ quantity: 30 })];
    const inPeriod = planAvailability([p], busy, [], rent({ quantity: 10 }), NOW);
    expect(inPeriod.offers[0].available).toBe(20);
    const later = planAvailability(
      [p],
      busy,
      [],
      rent({ quantity: 10, start: '2027-02-01', end: '2027-02-02' }),
      NOW,
    );
    expect(later.offers[0].available).toBe(50);
  });

  it('split: no single company has enough but together they do', () => {
    const a = product({ id: 'a', totalQuantity: 20, dailyPrice: 4 });
    const b = product({ id: 'b', companyId: 'co2', totalQuantity: 25, dailyPrice: 2 });
    const plan = planAvailability([a, b], [], [], rent({ quantity: 40 }), NOW);
    expect(plan.status).toBe('split');
    expect(plan.split.map((s) => [s.product.id, s.take])).toEqual([
      ['b', 25],
      ['a', 15],
    ]);
  });

  it('partial: total stock is not enough, and a later date that works is suggested', () => {
    const p = product({ id: 'p', totalQuantity: 50 });
    const busy = [rental({ quantity: 40, startDate: '2027-01-10', endDate: '2027-01-12' })];
    const plan = planAvailability([p], busy, [], rent({ quantity: 30 }), NOW);
    expect(plan.status).toBe('partial');
    expect(plan.totalAvailable).toBe(10);
    expect(plan.alternativeStart).toBe('2027-01-13');
  });

  it('none: nothing available and no alternative in range for a purchase', () => {
    const p = product({ id: 'p', totalQuantity: 5, soldQuantity: 5 });
    const plan = planAvailability(
      [p],
      [],
      [],
      rent({ mode: 'buy', quantity: 3, start: null, end: null }),
      NOW,
    );
    expect(plan.status).toBe('none');
    expect(plan.alternativeStart).toBeNull();
  });

  it('noMatch when no product fits the request', () => {
    const plan = planAvailability([product({})], [], [], rent({ keywords: ['stage'] }), NOW);
    expect(plan.status).toBe('noMatch');
  });

  it('respects the product availability window', () => {
    const p = product({ id: 'p', availableFrom: '2027-02-01' });
    const plan = planAvailability([p], [], [], rent({ quantity: 1 }), NOW);
    expect(plan.offers[0].available).toBe(0);
  });
});

describe('splitAcross', () => {
  it('returns [] when the total is not enough', () => {
    const offers = [{ product: product({ id: 'a' }), available: 5 }];
    expect(splitAcross(offers, 6, 'buy')).toEqual([]);
  });
});
