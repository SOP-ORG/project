import { describe, expect, it } from 'vitest';
import { normalizeSellerDraft, priceHint } from './ai-seller.utils';

describe('ai-seller.utils', () => {
  it('normalizeSellerDraft keeps valid category and cleans lists', () => {
    const d = normalizeSellerDraft(
      {
        description: '  Nice chair  ',
        keywords: ['chair', 'chair', 'x', ' gold '],
        categoryId: 'ghost',
        specifications: [
          { key: 'Color', value: 'Gold' },
          { key: '', value: 'no key' },
        ],
      },
      [{ id: 'c1', nameAr: 'كراسي', nameEn: 'Chairs' }],
    );
    expect(d.description).toBe('Nice chair');
    expect(d.keywords).toEqual(['chair', 'gold']);
    // 'ghost' is not a category, so it is inferred from the keyword 'chair'
    expect(d.categoryId).toBe('c1');
    expect(d.specifications).toEqual([{ key: 'Color', value: 'Gold' }]);
    expect(
      normalizeSellerDraft({ categoryId: 'c1' }, [{ id: 'c1', nameAr: 'كراسي', nameEn: 'Chairs' }])
        .categoryId,
    ).toBe('c1');
  });

  it('normalizeSellerDraft infers the category from the name when the model gives none', () => {
    const cats = [
      { id: 'c1', nameAr: 'كراسي', nameEn: 'Chairs' },
      { id: 'c2', nameAr: 'طاولات', nameEn: 'Tables' },
    ];
    expect(
      normalizeSellerDraft({ categoryId: null, keywords: ['أعراس'] }, cats, 'Gold chair')
        .categoryId,
    ).toBe('c1');
    expect(
      normalizeSellerDraft({ categoryId: null, keywords: [] }, cats, 'Speaker').categoryId,
    ).toBeNull();
  });

  it('priceHint uses quartiles of the same category and skips the edited product', () => {
    const list = [
      { id: 'a', categoryId: 'c', salePrice: 10, dailyPrice: 1 },
      { id: 'b', categoryId: 'c', salePrice: 20, dailyPrice: undefined },
      { id: 'c', categoryId: 'c', salePrice: 30, dailyPrice: 3 },
      { id: 'd', categoryId: 'c', salePrice: 40, dailyPrice: undefined },
      { id: 'x', categoryId: 'other', salePrice: 999, dailyPrice: 99 },
      { id: 'me', categoryId: 'c', salePrice: 1000, dailyPrice: 100 },
    ];
    const h = priceHint(list, 'c', 'me')!;
    expect(h.basedOn).toBe(4);
    expect(h.sale).toEqual({ low: 17.5, median: 25, high: 32.5 });
    expect(h.daily).toEqual({ low: 1.5, median: 2, high: 2.5 });
  });

  it('priceHint returns null with no comparable products', () => {
    expect(priceHint([], 'c')).toBeNull();
    expect(
      priceHint([{ id: 'a', categoryId: 'c', salePrice: undefined, dailyPrice: undefined }], 'c'),
    ).toBeNull();
  });
});

describe('seller draft category', () => {
  const cats = [
    { id: 't', nameAr: 'خيام ومظلات', nameEn: 'Tents & Canopies' },
    { id: 's', nameAr: 'صوت وإضاءة', nameEn: 'Sound & Lighting' },
  ];
  it('trusts the product name over a category the model got wrong', () => {
    const draft = normalizeSellerDraft({ name: 'مكبر صوت متنقل', categoryId: 't' }, cats);
    expect(draft.categoryId).toBe('s');
  });
  it('keeps the model choice when the name says nothing', () => {
    expect(normalizeSellerDraft({ name: 'XJ-200', categoryId: 't' }, cats).categoryId).toBe('t');
  });
});
