import { describe, expect, it } from 'vitest';
import { Product, ServiceItem } from '../models';
import {
  inferCategoryIds,
  mergeIntent,
  cheaperThan,
  wantsCheaper,
  normalizeIntent,
  rankProducts,
  rankServices,
  referencePrice,
  ShoppingIntent,
} from './ai-shopping.utils';

describe('service shopping recommendations', () => {
  it('matches real venues, excludes unrelated or unavailable services, and preserves price units', () => {
    const service = (p: Partial<ServiceItem>) =>
      ({
        id: 'hall',
        name: 'Conference hall',
        description: '',
        categoryId: 'venues',
        capacity: 1,
        basePrice: 50,
        pricingModel: 'perBooking',
        ratingAvg: 4,
        ...p,
      }) as ServiceItem;
    const intent: ShoppingIntent = {
      reply: '',
      keywords: ['conference'],
      categoryIds: ['venues'],
      maxPrice: 100,
      offer: 'any',
      quantity: 50,
    };
    const r = rankServices(
      [
        service({}),
        service({ id: 'closed', capacity: 0 }),
        service({ id: 'expensive', basePrice: 101 }),
        service({ id: 'food', name: 'Buffet', categoryId: 'food' }),
      ],
      intent,
    );
    expect(r.map((s) => s.id)).toEqual(['hall']);
    expect(r[0].pricingModel).toBe('perBooking');
  });
  it('does not offer arbitrary services for an empty or malformed model response', () => {
    const intent = normalizeIntent({ keywords: 'bad', categoryIds: null } as never, []);
    expect(rankServices([], intent)).toEqual([]);
    expect(normalizeIntent(null as never, []).keywords).toEqual([]);
  });
});

function product(p: Partial<Product>): Product {
  return {
    id: 'p',
    companyId: 'c',
    categoryId: 'chairs',
    name: 'Chair',
    description: '',
    images: [],
    offerType: 'both',
    salePrice: 20,
    dailyPrice: 3,
    deposit: 0,
    deliveryFee: 0,
    totalQuantity: 100,
    soldQuantity: 0,
    condition: 'New',
    specifications: [],
    qrCode: 'q',
    keywords: [],
    ratingAvg: 0,
    ratingCount: 0,
    createdAt: '2026-01-01',
    ...p,
  } as Product;
}

const intent = (p: Partial<ShoppingIntent>): ShoppingIntent => ({
  reply: '',
  categoryIds: [],
  keywords: [],
  maxPrice: null,
  offer: 'any',
  quantity: null,
  ...p,
});

const CATS = [
  { id: 'chairs', nameAr: 'كراسي', nameEn: 'Chairs' },
  { id: 'sound', nameAr: 'سماعات وأنظمة صوت', nameEn: 'Speakers & sound' },
];

describe('ai-shopping.utils', () => {
  it('normalizeIntent drops unknown categories and bad values', () => {
    const n = normalizeIntent(
      {
        categoryIds: ['chairs', 'ghost'],
        keywords: ['Gold', 'x', '100', 'under 5 JOD', 'gold'],
        maxPrice: -5,
        offer: 'lease' as never,
        quantity: 2.6,
      },
      CATS,
    );
    expect(n.categoryIds).toEqual(['chairs']);
    expect(n.keywords).toEqual(['gold']);
    expect(n.maxPrice).toBeNull();
    expect(n.offer).toBe('any');
    expect(n.quantity).toBe(3);
  });

  it('infers categories from keywords when the model picks none', () => {
    const n = normalizeIntent({ categoryIds: [], keywords: ['سماعات', 'speaker'] }, CATS);
    expect(n.categoryIds).toEqual(['sound']);
    expect(inferCategoryIds(['كراسي'], CATS)).toEqual(['chairs']);
    expect(inferCategoryIds(['balloon'], CATS)).toEqual([]);
  });

  it('referencePrice depends on offer', () => {
    const p = product({ salePrice: 20, dailyPrice: 3 });
    expect(referencePrice(p, 'sale')).toBe(20);
    expect(referencePrice(p, 'rent')).toBe(3);
    expect(referencePrice(product({ salePrice: undefined, dailyPrice: 4 }), 'any')).toBe(4);
  });

  it('filters by offer, price and stock, and ranks category > text > rating', () => {
    const list = [
      product({ id: 'a', categoryId: 'tables', name: 'Gold table', ratingAvg: 5 }),
      product({ id: 'b', categoryId: 'chairs', name: 'Plain chair', ratingAvg: 3 }),
      product({ id: 'c', categoryId: 'chairs', name: 'Gold chair', ratingAvg: 4 }),
      product({ id: 'd', categoryId: 'chairs', offerType: 'sale', dailyPrice: undefined }),
      product({ id: 'e', categoryId: 'chairs', dailyPrice: 50 }),
      product({ id: 'f', categoryId: 'chairs', totalQuantity: 5, soldQuantity: 4 }),
    ];
    const out = rankProducts(
      list,
      intent({
        categoryIds: ['chairs'],
        keywords: ['gold'],
        offer: 'rent',
        maxPrice: 10,
        quantity: 2,
      }),
    );
    // d: sale only; e: too expensive; f: not enough stock
    expect(out.map((p) => p.id)).toEqual(['c', 'b', 'a']);
  });

  it('returns nothing when the intent matches nothing', () => {
    expect(rankProducts([product({ name: 'Chair' })], intent({ keywords: ['speaker'] }))).toEqual(
      [],
    );
  });
});

describe('rankProducts with inferred categories (designer)', () => {
  const item = (id: string, name: string) =>
    ({
      id,
      name,
      description: '',
      keywords: [],
      categoryId: 'furniture',
      offerType: 'both',
      salePrice: 10,
      dailyPrice: 2,
      totalQuantity: 100,
      soldQuantity: 0,
    }) as unknown as Product;
  const want = (keywords: string[]) => ({
    reply: '',
    keywords,
    categoryIds: ['furniture'],
    maxPrice: null,
    offer: 'any' as const,
    quantity: null,
  });

  it('keeps only text matches when some exist, ignoring hamza and taa marbuta', () => {
    const list = [item('t', 'طاولة مستديرة'), item('c', 'كرسي تيفاني'), item('l', 'إضاءة مسرح')];
    expect(rankProducts(list, want(['كرسي']), 3, true).map((p) => p.id)).toEqual(['c']);
    expect(rankProducts(list, want(['اضاءه']), 3, true).map((p) => p.id)).toEqual(['l']);
    // نوع معروف بلا منتج منه (خيمة): لا نعرض كرسياً أو طاولة لأنها في التصنيف نفسه (QA 2026-12-11).
    expect(rankProducts(list, want(['خيمة']), 3, true)).toEqual([]);
    // بلا نوع معروف في الطلب: يبقى التصنيف احتياطاً.
    expect(rankProducts(list, want(['أثاث فاخر']), 3, true)).toHaveLength(3);
  });
});

describe('rankProducts word matching', () => {
  const item = (id: string, name: string, description = '') =>
    ({
      id,
      name,
      description,
      keywords: [],
      categoryId: 'x',
      offerType: 'both',
      salePrice: 10,
      dailyPrice: 2,
      totalQuantity: 10,
      soldQuantity: 0,
    }) as unknown as Product;
  const want = (keywords: string[]) => ({
    reply: '',
    keywords,
    categoryIds: [],
    maxPrice: null,
    offer: 'any' as const,
    quantity: null,
  });

  it('matches whole words and the Arabic article, not fragments', () => {
    const list = [
      item('l', 'Laptop', 'A portable computer'),
      item('t', 'Round tables'),
      item('a', 'الطاولة الخشبية'),
    ];
    expect(rankProducts(list, want(['table'])).map((p) => p.id)).toEqual(['t']);
    expect(rankProducts(list, want(['طاولة'])).map((p) => p.id)).toEqual(['a']);
  });
});

describe('mergeIntent', () => {
  const first: ShoppingIntent = {
    reply: 'a',
    categoryIds: ['chairs'],
    keywords: ['chair'],
    maxPrice: 5,
    offer: 'rent',
    quantity: 100,
  };
  const next = (over: Partial<ShoppingIntent>): ShoppingIntent => ({
    reply: 'b',
    categoryIds: [],
    keywords: [],
    maxPrice: null,
    offer: 'any',
    quantity: null,
    ...over,
  });

  it('keeps what a follow-up does not mention', () => {
    expect(mergeIntent(first, next({ quantity: 80 }))).toEqual({
      ...first,
      reply: 'b',
      quantity: 80,
    });
  });

  it('starts over when the follow-up is about another category', () => {
    const other = next({ categoryIds: ['lights'], keywords: ['light'] });
    expect(mergeIntent(first, other)).toBe(other);
    expect(mergeIntent(null, other)).toBe(other);
  });
});

describe('cheaper follow-up', () => {
  const intent = { maxPrice: null } as ShoppingIntent;

  it('is detected in both languages and caps the price below the dearest shown item', () => {
    expect(wantsCheaper('بدي أرخص')).toBe(true);
    expect(wantsCheaper('something cheaper')).toBe(true);
    expect(wantsCheaper('gold chairs')).toBe(false);
    expect(cheaperThan(intent, [30, 120, 45]).maxPrice).toBe(119.99);
    expect(cheaperThan(intent, [])).toBe(intent);
  });
});

describe('mergeIntent follow-up', () => {
  it('keeps the event needs and style when the next message only refines', () => {
    const base = {
      reply: '',
      categoryIds: [],
      keywords: ['party'],
      maxPrice: null,
      offer: 'any' as const,
      quantity: 30,
    };
    const merged = mergeIntent(
      { ...base, needs: [['chair'], ['table']], style: 'luxury' },
      { ...base, keywords: [], needs: [] },
    );
    expect(merged.needs).toEqual([['chair'], ['table']]);
    expect(merged.style).toBe('luxury');
  });
});
