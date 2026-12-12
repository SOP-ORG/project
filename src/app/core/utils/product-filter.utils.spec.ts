import { Product } from '../models';
import {
  activeFilterCount,
  EMPTY_PRODUCT_FILTERS,
  matchesProductFilters,
  ProductFilters,
} from './product-filter.utils';

const product = (over: Partial<Product> = {}): Product =>
  ({
    id: '1',
    companyId: 'c1',
    offerType: 'sale',
    salePrice: 50,
    ratingAvg: 4.2,
    availableFrom: '2026-12-01',
    availableTo: '2026-12-31',
    ...over,
  }) as Product;

const f = (over: Partial<ProductFilters>): ProductFilters => ({
  ...EMPTY_PRODUCT_FILTERS,
  ...over,
});

describe('matchesProductFilters', () => {
  it('passes everything with empty filters', () => {
    expect(matchesProductFilters(product(), EMPTY_PRODUCT_FILTERS, 'عمّان')).toBe(true);
  });

  it('filters by price range (inclusive)', () => {
    expect(matchesProductFilters(product(), f({ minPrice: 50, maxPrice: 50 }), '')).toBe(true);
    expect(matchesProductFilters(product(), f({ minPrice: 51 }), '')).toBe(false);
    expect(matchesProductFilters(product(), f({ maxPrice: 49 }), '')).toBe(false);
  });

  it('uses the daily rent price for rent-only products', () => {
    const rent = product({ offerType: 'rent', salePrice: undefined, dailyPrice: 5 });
    expect(matchesProductFilters(rent, f({ maxPrice: 10 }), '')).toBe(true);
  });

  it('filters by company and city (spelling-insensitive)', () => {
    expect(matchesProductFilters(product(), f({ companyId: 'c2' }), '')).toBe(false);
    expect(matchesProductFilters(product(), f({ city: 'عمّان' }), 'عمان')).toBe(true);
    expect(matchesProductFilters(product(), f({ city: 'إربد' }), 'عمان')).toBe(false);
    expect(matchesProductFilters(product(), f({ city: 'إربد' }), undefined)).toBe(false);
  });

  it('filters by minimum rating', () => {
    expect(matchesProductFilters(product(), f({ minRating: 4 }), '')).toBe(true);
    expect(matchesProductFilters(product(), f({ minRating: 4.5 }), '')).toBe(false);
  });

  it('filters by availability date window', () => {
    expect(matchesProductFilters(product(), f({ date: '2026-12-15' }), '')).toBe(true);
    expect(matchesProductFilters(product(), f({ date: '2026-11-30' }), '')).toBe(false);
    expect(matchesProductFilters(product(), f({ date: '2027-01-01' }), '')).toBe(false);
    const open = product({ availableFrom: undefined, availableTo: undefined });
    expect(matchesProductFilters(open, f({ date: '2030-01-01' }), '')).toBe(true);
  });
});

describe('activeFilterCount', () => {
  it('counts only set filters', () => {
    expect(activeFilterCount(EMPTY_PRODUCT_FILTERS)).toBe(0);
    expect(activeFilterCount(f({ minPrice: 0, city: 'x', minRating: 4 }))).toBe(3);
  });
});
