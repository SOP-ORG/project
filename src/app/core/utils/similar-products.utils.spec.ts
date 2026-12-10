import { Product } from '../models';
import { similarityScore, similarProducts } from './similar-products.utils';

const p = (id: string, over: Partial<Product> = {}): Product =>
  ({
    id,
    name: 'Item',
    categoryId: 'chairs',
    offerType: 'sale',
    salePrice: 10,
    keywords: [],
    ratingAvg: 0,
    totalQuantity: 10,
    soldQuantity: 0,
    createdAt: '2026-01-01',
    ...over,
  }) as Product;

describe('similarProducts', () => {
  const target = p('t', { name: 'Tiffany chair gold', keywords: ['wedding'] });

  it('never includes the product itself and respects the limit', () => {
    const list = [target, p('a'), p('b'), p('c'), p('d'), p('e')];
    const res = similarProducts(target, list, 4);
    expect(res.length).toBe(4);
    expect(res.some((x) => x.id === 't')).toBe(false);
  });

  it('skips products with no category or word in common', () => {
    const other = p('x', { categoryId: 'sound', name: 'Speaker' });
    expect(similarityScore(target, other)).toBe(0);
    expect(similarProducts(target, [other])).toEqual([]);
  });

  it('includes another category when it shares keywords', () => {
    const decor = p('d', { categoryId: 'decor', name: 'Wedding arch', keywords: ['wedding'] });
    expect(similarProducts(target, [decor]).map((x) => x.id)).toEqual(['d']);
  });

  it('ranks same category + shared words + close price first', () => {
    const close = p('close', { name: 'Gold chair', salePrice: 11 });
    const far = p('far', { name: 'Plastic stool', salePrice: 200 });
    const otherCat = p('cat', { categoryId: 'decor', name: 'Gold arch', salePrice: 10 });
    expect(similarProducts(target, [far, otherCat, close]).map((x) => x.id)).toEqual([
      'close',
      'far',
      'cat',
    ]);
  });

  it('puts sold-out products after available ones', () => {
    const soldOut = p('out', { name: 'Gold chair', soldQuantity: 10 });
    const available = p('in', { name: 'Plain seat' });
    expect(similarProducts(target, [soldOut, available]).map((x) => x.id)).toEqual(['in', 'out']);
  });
});
