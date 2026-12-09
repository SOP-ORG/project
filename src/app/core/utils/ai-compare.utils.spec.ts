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
    earlyReturnFeePercent: 10,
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

const buy = { mode: 'buy', quantity: 10, days: 1, focus: 'balanced' } as const;

describe('ai-compare.utils', () => {
  it('normalizeCriteria clamps numbers and rejects unknown values', () => {
    const c = normalizeCriteria({ mode: 'rent', quantity: 99999, days: -3, focus: 'x' });
    expect(c.mode).toBe('rent');
    expect(c.quantity).toBe(5000);
    expect(c.days).toBe(1);
    expect(c.focus).toBe('balanced');
    expect(normalizeCriteria(null)).toEqual({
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
