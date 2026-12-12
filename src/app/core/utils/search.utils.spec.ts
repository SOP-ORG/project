import {
  matchesSearch,
  SearchFilters,
  SearchHit,
  searchHits,
  textScore,
  weightedRating,
} from './search.utils';

const hit = (over: Partial<SearchHit>): SearchHit => ({
  kind: 'product',
  id: 'x',
  texts: ['Chair', 'white wedding chair'],
  price: 10,
  rating: 4,
  ratingCount: 2,
  popularity: 2,
  cities: ['عمّان'],
  createdAt: '2026-01-01',
  ...over,
});

const none: SearchFilters = {
  text: '',
  kinds: [],
  minPrice: null,
  maxPrice: null,
  minRating: 0,
  city: '',
};
const f = (over: Partial<SearchFilters>): SearchFilters => ({ ...none, ...over });

describe('textScore', () => {
  it('ranks exact > prefix > contains > description', () => {
    expect(textScore('chair', ['Chair'])).toBe(4);
    expect(textScore('cha', ['Chair'])).toBe(3);
    expect(textScore('air', ['Chair'])).toBe(2);
    expect(textScore('wedding', ['Chair', 'white wedding chair'])).toBe(1);
    expect(textScore('table', ['Chair', 'white'])).toBe(0);
    expect(textScore('  ', ['Chair'])).toBe(1);
  });
});

describe('matchesSearch', () => {
  it('filters by kind, price, rating and city', () => {
    expect(matchesSearch(hit({}), f({ kinds: ['service'] }))).toBe(false);
    expect(matchesSearch(hit({}), f({ kinds: ['product', 'service'] }))).toBe(true);
    expect(matchesSearch(hit({}), f({ minPrice: 11 }))).toBe(false);
    expect(matchesSearch(hit({}), f({ maxPrice: 10 }))).toBe(true);
    expect(matchesSearch(hit({}), f({ minRating: 4.5 }))).toBe(false);
    expect(matchesSearch(hit({}), f({ city: 'عمان' }))).toBe(true);
    expect(matchesSearch(hit({}), f({ city: 'إربد' }))).toBe(false);
  });

  it('excludes companies (no price) when a price filter is set', () => {
    const company = hit({ kind: 'company', price: null });
    expect(matchesSearch(company, none)).toBe(true);
    expect(matchesSearch(company, f({ maxPrice: 100 }))).toBe(false);
  });
});

describe('searchHits', () => {
  const a = hit({ id: 'a', texts: ['Big chair'], price: 30, rating: 3, popularity: 9 });
  const b = hit({ id: 'b', texts: ['Chair'], price: 10, rating: 5, popularity: 1 });
  const c = hit({ id: 'c', kind: 'company', texts: ['Chairs Co'], price: null, rating: 4 });
  const ids = (sort: Parameters<typeof searchHits>[2], text = 'chair') =>
    searchHits([a, b, c], f({ text }), sort).map((h) => h.id);

  it('sorts by relevance, price, rating and popularity', () => {
    expect(ids('relevance')).toEqual(['b', 'c', 'a']);
    expect(ids('priceAsc')).toEqual(['b', 'a', 'c']);
    expect(ids('priceDesc')).toEqual(['a', 'b', 'c']);
    expect(ids('rating')).toEqual(['b', 'c', 'a']);
    expect(ids('popularity')[0]).toBe('a');
  });
});

describe('weightedRating', () => {
  it('weights by review count and ignores unrated items', () => {
    expect(
      weightedRating([
        { ratingAvg: 5, ratingCount: 3 },
        { ratingAvg: 3, ratingCount: 1 },
        { ratingAvg: 0, ratingCount: 0 },
      ]),
    ).toEqual({ rating: 4.5, count: 4 });
    expect(weightedRating([])).toEqual({ rating: 0, count: 0 });
  });
});
