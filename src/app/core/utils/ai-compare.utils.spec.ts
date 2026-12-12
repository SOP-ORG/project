import { describe, expect, it } from 'vitest';
import { Product } from '../models';
import { compareProducts, normalizeCriteria, stockOf } from './ai-compare.utils';

function product(over: Partial<Product>): Product {
  return {
    id: 'p',
    companyId: 'c',
    categoryId: 'k',
    name: 'Chair',
    description: '',
    images: [],
    offerType: 'both',
    salePrice: 20,
    dailyPrice: 2,
    weeklyPrice: 10,
    deposit: 5,
    deliveryCompanyIds: ['d'],
    totalQuantity: 100,
    soldQuantity: 0,
    condition: 'New',
    specifications: [],
    qrCode: 'q',
    keywords: [],
    ratingAvg: 4,
    ratingCount: 3,
    createdAt: '2026-01-01',
    ...over,
  } as Product;
}

const buy = {
  mode: 'buy',
  quantity: 10,
  days: 1,
  focus: 'balanced',
  city: '',
  startDate: '',
} as const;

describe('ai-compare.utils', () => {
  it('ranks by the total with delivery, and skips offers that do not reach the city', () => {
    const company = (id: string, fee: number) =>
      ({
        id,
        role: 'DeliveryCompany',
        status: 'Approved',
        business: { deliveryZones: [{ city: 'عمّان', fee }] },
      }) as never;
    const near = product({ id: 'near', salePrice: 21, deliveryCompanyIds: ['cheap'] });
    const far = product({ id: 'far', salePrice: 20, deliveryCompanyIds: ['dear'] });
    const none = product({ id: 'none', salePrice: 1, deliveryCompanyIds: ['x'] });
    const r = compareProducts(
      [far, near, none],
      { ...buy, focus: 'price', city: 'عمّان' },
      { companies: [company('cheap', 5), company('dear', 40)] },
    );
    expect(r.rows.find((x) => x.product.id === 'near')?.total).toBe(215);
    expect(r.rows.find((x) => x.product.id === 'far')?.total).toBe(240);
    expect(r.rows.find((x) => x.product.id === 'none')?.deliverable).toBe(false);
    expect(r.best?.product.id).toBe('near');
  });

  it('uses the stock left in the chosen rental period', () => {
    const rental = {
      id: 'r',
      productId: 'p',
      quantity: 95,
      status: 'Confirmed',
      startDate: '2099-01-02',
      endDate: '2099-01-04',
    } as never;
    const criteria = { ...buy, mode: 'rent', days: 2, startDate: '2099-01-01' } as const;
    const r = compareProducts([product({})], criteria, { rentals: [rental], orders: [] });
    expect(r.rows[0].stock).toBe(5);
    expect(r.rows[0].enough).toBe(false);
  });

  it('flags a rental period outside the product availability window', () => {
    const criteria = { ...buy, mode: 'rent', days: 3, startDate: '2099-01-01' } as const;
    const check = (availableTo: string) =>
      compareProducts([product({ availableTo })], criteria, { rentals: [], orders: [] }).rows[0];
    expect(check('2099-01-02').outOfPeriod).toBe(true);
    expect(check('2099-01-03').outOfPeriod).toBe(false);
  });

  it('normalizeCriteria clamps numbers and rejects unknown values', () => {
    const c = normalizeCriteria({ mode: 'rent', quantity: 99999, days: -3, focus: 'x' });
    expect(c.mode).toBe('rent');
    expect(c.quantity).toBe(5000);
    expect(c.days).toBe(1);
    expect(c.focus).toBe('balanced');
    expect(normalizeCriteria(null)).toEqual({
      city: '',
      startDate: '',
      mode: 'buy',
      quantity: 1,
      days: 1,
      focus: 'balanced',
    });
  });

  it('stockOf never goes negative', () => {
    expect(stockOf(product({ totalQuantity: 5, soldQuantity: 9 }))).toBe(0);
  });

  it('price focus ranks the cheapest first with a cheapest reason', () => {
    const a = product({ id: 'a', salePrice: 30, ratingAvg: 5 });
    const b = product({ id: 'b', salePrice: 10, ratingAvg: 3 });
    const r = compareProducts([a, b], { ...buy, focus: 'price' });
    expect(r.rows.map((x) => x.product.id)).toEqual(['b', 'a']);
    expect(r.best?.product.id).toBe('b');
    expect(r.rows[0].cost).toBe(100);
    expect(r.rows[0].reasons).toContain('cheapest');
  });

  it('rating focus can overturn price', () => {
    const a = product({ id: 'a', salePrice: 12, ratingAvg: 2 });
    const b = product({ id: 'b', salePrice: 14, ratingAvg: 5 });
    const r = compareProducts([a, b], { ...buy, focus: 'rating' });
    expect(r.best?.product.id).toBe('b');
    expect(r.rows[0].reasons).toContain('topRated');
  });

  it('best skips an option without enough stock when another has enough', () => {
    const a = product({ id: 'a', salePrice: 5, totalQuantity: 3 });
    const b = product({ id: 'b', salePrice: 9, totalQuantity: 50 });
    const r = compareProducts([a, b], { ...buy, focus: 'price' });
    expect(r.rows[0].product.id).toBe('a');
    expect(r.rows[0].enough).toBe(false);
    expect(r.best?.product.id).toBe('b');
  });

  it('products that do not support the mode are listed last and not ranked', () => {
    const sale = product({ id: 's', offerType: 'sale', dailyPrice: undefined });
    const both = product({ id: 'b' });
    const r = compareProducts([sale, both], {
      mode: 'rent',
      city: '',
      startDate: '',
      quantity: 2,
      days: 3,
      focus: 'balanced',
    });
    expect(r.rows.map((x) => x.product.id)).toEqual(['b', 's']);
    expect(r.rows[1].comparable).toBe(false);
    expect(r.rows[1].rank).toBeNull();
    expect(r.best?.product.id).toBe('b');
  });

  it('rent cost uses the real rental pricing and the deposit for the quantity', () => {
    const r = compareProducts([product({})], {
      mode: 'rent',
      city: '',
      startDate: '',
      quantity: 2,
      days: 3,
      focus: 'balanced',
    });
    expect(r.rows[0].cost).toBe(12);
    expect(r.rows[0].deposit).toBe(10);
  });

  it('returns no best when nothing is comparable', () => {
    const r = compareProducts([product({ offerType: 'sale', dailyPrice: undefined })], {
      mode: 'rent',
      city: '',
      startDate: '',
      quantity: 1,
      days: 1,
      focus: 'balanced',
    });
    expect(r.best).toBeNull();
  });

  it('does not claim "cheapest" or "topRated" when offers tie', () => {
    const a = product({ id: 'a', salePrice: 10, ratingAvg: 4 });
    const b = product({ id: 'b', salePrice: 10, ratingAvg: 4 });
    const r = compareProducts([a, b], buy);
    for (const row of r.rows) {
      expect(row.reasons).not.toContain('cheapest');
      expect(row.reasons).not.toContain('topRated');
    }
  });
});
