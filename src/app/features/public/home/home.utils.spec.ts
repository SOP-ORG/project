import { describe, expect, it } from 'vitest';
import { Category, Product, Review, ServiceItem, User } from '../../../core/models';
import { SupplierScore } from '../../../core/utils/supplier-score.utils';
import {
  categoriesWithCounts,
  featuredReviews,
  featuredSuppliers,
  featuredProductOffers,
  mostRequested,
  productsFor,
  topServices,
} from './home.utils';

const product = (id: string, over: Partial<Product> = {}): Product =>
  ({
    id,
    categoryId: 'c1',
    offerType: 'sale',
    totalQuantity: 10,
    soldQuantity: 0,
    ratingAvg: 0,
    ratingCount: 0,
    createdAt: `2026-01-0${id}T00:00:00Z`,
    ...over,
  }) as Product;

describe('home sections', () => {
  it('features only in-stock offers with valid prices, without changing the source', () => {
    const list = [
      product('1', { salePrice: 20 }),
      product('2', { salePrice: 50, soldQuantity: 10 }),
      product('3', { salePrice: -3 }),
      product('4', { salePrice: Infinity }),
      product('5', { offerType: 'both', salePrice: 30, dailyPrice: 2 }),
    ];
    expect(featuredProductOffers(list).map((p) => p.id)).toEqual(['5', '1']);
    expect(list.map((p) => p.id)).toEqual(['1', '2', '3', '4', '5']);
  });

  it('filters sale and rental offers including both, and respects the limit', () => {
    const list = [
      product('1', { salePrice: 20 }),
      product('2', { offerType: 'rent', dailyPrice: 3 }),
      product('3', { offerType: 'both', salePrice: 30, dailyPrice: 2 }),
    ];
    expect(featuredProductOffers(list, 'sale').map((p) => p.id)).toEqual(['3', '1']);
    expect(featuredProductOffers(list, 'rent').map((p) => p.id)).toEqual(['3', '2']);
    expect(featuredProductOffers(list, 'all', 1).map((p) => p.id)).toEqual(['3']);
  });

  it('accepts weekly rental prices and rejects partially priced or missing offers', () => {
    const list = [
      product('1', { offerType: 'rent', weeklyPrice: 40 }),
      product('2', { offerType: 'both', salePrice: 50 }),
      product('3', { offerType: 'rent' }),
      product('4', { offerType: 'rent', dailyPrice: NaN }),
    ];
    expect(featuredProductOffers(list).map((p) => p.id)).toEqual(['1']);
    expect(featuredProductOffers([])).toEqual([]);
  });

  it('lists product categories that have products, busiest first', () => {
    const cats = [
      { id: 'c1', appliesTo: 'product' },
      { id: 'c2', appliesTo: 'product' },
      { id: 'c3', appliesTo: 'product' },
      { id: 's1', appliesTo: 'service' },
    ] as Category[];
    const products = [
      product('1'),
      product('2', { categoryId: 'c2' }),
      product('3', { categoryId: 'c2' }),
      product('4', { categoryId: 's1' }),
    ];
    expect(categoriesWithCounts(products, cats).map((x) => [x.category.id, x.count])).toEqual([
      ['c2', 2],
      ['c1', 1],
    ]);
  });

  it('shows products for sale or rent, in stock first then newest', () => {
    const list = [
      product('1', { offerType: 'sale' }),
      product('2', { offerType: 'rent' }),
      product('3', { offerType: 'both' }),
      product('4', { offerType: 'sale', soldQuantity: 10 }), // نفد
      product('5', { offerType: 'sale' }),
    ];
    expect(productsFor(list, 'sale').map((p) => p.id)).toEqual(['5', '3', '1', '4']);
    expect(productsFor(list, 'rent').map((p) => p.id)).toEqual(['3', '2']);
  });

  it('ranks most requested by units sold plus reviews and skips items with no activity', () => {
    const list = [
      product('1', { soldQuantity: 2 }),
      product('2', { ratingCount: 5 }),
      product('3'),
      product('4', { soldQuantity: 2, ratingAvg: 5 }),
    ];
    expect(mostRequested(list).map((p) => p.id)).toEqual(['2', '4', '1']);
  });

  it('puts rated services first, best rating first', () => {
    const s = (id: string, ratingAvg: number, ratingCount: number) =>
      ({ id, ratingAvg, ratingCount, createdAt: `2026-01-0${id}T00:00:00Z` }) as ServiceItem;
    expect(
      topServices([s('1', 0, 0), s('2', 4, 3), s('3', 5, 1), s('4', 0, 0)]).map((x) => x.id),
    ).toEqual(['3', '2', '4', '1']);
  });

  it('features only scored suppliers, highest score first', () => {
    const owner = (id: string) => ({ id, business: { name: id } }) as User;
    const score = (n: number, level: SupplierScore['level'] = 'good') =>
      ({ score: n, level, ratingCount: 1 }) as SupplierScore;
    const scores = new Map([
      ['a', score(70)],
      ['b', score(95, 'excellent')],
      ['c', score(0, 'new')],
    ]);
    const list = featuredSuppliers([owner('a'), owner('b'), owner('c'), owner('d')], scores);
    expect(list.map((x) => x.owner.id)).toEqual(['b', 'a']);
  });

  it('picks recent positive reviews with a comment, one per customer, on listed items', () => {
    const r = (id: string, customerId: string, rating: number, comment: string, day: number) =>
      ({
        id,
        customerId,
        rating,
        comment,
        targetType: 'product',
        targetId: id === 'gone' ? 'x' : 'p1',
        createdAt: `2026-01-1${day}T00:00:00Z`,
      }) as Review;
    const reviews = [
      r('old', 'u1', 5, 'رائع', 1),
      r('new', 'u1', 5, 'ممتاز', 5),
      r('low', 'u2', 3, 'عادي', 4),
      r('empty', 'u3', 5, '  ', 4),
      r('gone', 'u4', 5, 'جيد', 3),
      r('ok', 'u5', 4, 'جيد جداً', 2),
    ];
    const picked = featuredReviews(reviews, (x) => (x.targetId === 'p1' ? 'كرسي' : undefined));
    expect(picked.map((x) => x.review.id)).toEqual(['new', 'ok']);
    expect(picked[0].name).toBe('كرسي');
  });
});
