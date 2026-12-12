import { describe, expect, it } from 'vitest';
import { Product } from '../models';
import { rankVisualMatches, ShoppingIntent } from './ai-shopping.utils';

const p = (id: string, name: string, categoryId = 'furniture', extra: Partial<Product> = {}) =>
  ({
    id,
    name,
    categoryId,
    description: '',
    keywords: [],
    offerType: 'both',
    salePrice: 10,
    dailyPrice: 1,
    totalQuantity: 10,
    soldQuantity: 0,
    ratingAvg: 0,
    ...extra,
  }) as Product;

const CATS = [{ id: 'furniture', nameAr: 'كراسي وطاولات', nameEn: 'Chairs & Tables' }];
const intent = (keywords: string[], categoryIds: string[] = []): ShoppingIntent => ({
  reply: '',
  keywords,
  categoryIds,
  maxPrice: null,
  offer: 'rent',
  quantity: null,
});

describe('rankVisualMatches', () => {
  const catalog = [
    p('1', 'كرسي شيافاري خشبي'),
    p('2', 'كرسي تيفاني ذهبي'),
    p('3', 'كرسي شفاف أكريليك'),
    p('4', 'كرسي مؤتمرات مبطن'),
    p('5', 'كرسي كروس باك ريفي'),
    p('6', 'طاولة مستطيلة', 'furniture'),
    p('7', 'خيمة عربية', 'tents'),
  ];

  it('returns every product of the same type, not just the closest one', () => {
    // نموذج الرؤية أعطى عبارة ضيقة ولا تصنيف: «كرسي خشبي» كانت تطابق منتجاً واحداً فقط
    const r = rankVisualMatches(catalog, intent(['chair', 'كرسي', 'كرسي خشبي', 'brown']), CATS);
    expect(r.map((x) => x.id)).toEqual(expect.arrayContaining(['1', '2', '3', '4', '5']));
    expect(r.map((x) => x.id)).not.toContain('6'); // طاولة: نوع آخر
    expect(r.map((x) => x.id)).not.toContain('7');
    expect(r[0].id).toBe('1'); // الأقرب وصفاً أولاً
  });

  it('ignores offer type, so sale-only and rent-only chairs both show', () => {
    const list = [
      ...catalog.slice(0, 4),
      p('s', 'كرسي للبيع فقط', 'furniture', { offerType: 'sale', dailyPrice: undefined }),
    ];
    expect(rankVisualMatches(list, intent(['كرسي']), CATS).map((x) => x.id)).toContain('s');
  });

  it('pads with same-category items when few match by name', () => {
    const r = rankVisualMatches(catalog, intent(['كرسي'], ['furniture']), CATS, 12);
    // 5 كراسي تكفي، فلا طاولة
    expect(r.map((x) => x.id)).not.toContain('6');
    const few = rankVisualMatches([catalog[0], catalog[5], catalog[6]], intent(['كرسي'], ['furniture']), CATS);
    // التكملة من التصنيف لا تضيف نوعاً آخر (طاولة لصورة كرسي) (QA 2026-12-11).
    expect(few.map((x) => x.id)).toEqual(['1']);
  });

  it('returns nothing when the photo gave no keywords or category', () => {
    expect(rankVisualMatches(catalog, intent([]), CATS)).toEqual([]);
  });
});
