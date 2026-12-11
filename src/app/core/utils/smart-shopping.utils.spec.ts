import type { Product } from '../models';
import type { CartItem } from '../services/cart.service';
import type { MarketSignal } from '../services/market-signals.service';
import { isRepeatRequest } from './ai-plan.utils';
import { analyzeCart, bundleParts, tableCapacity } from './cart-insights.utils';
import { cheaperAlternative, compareProducts, recommendQuantity } from './coach.utils';
import { buildOpportunities } from './market-gaps.utils';
import { matchCity, rebuildOrder, scaleQuantity } from './repeat-event.utils';
import { JORDAN_CITIES } from './delivery.utils';
import { estimateGuests, pastEvents } from '../../features/customer/repeat/repeat-event.page';

const buy = (key: string, name: string, quantity = 1, unitPrice = 10, productId = key): CartItem =>
  ({ key, productId, companyId: 'c1', name, quantity, kind: 'buy', unitPrice, setup: false, setupFee: 0, deliveryCompanyIds: ['d'] }) as CartItem;
const rent = (key: string, name: string, start: string, end: string, quantity = 1, productId = key): CartItem =>
  ({ key, productId, companyId: 'c1', name, quantity, kind: 'rent', startDate: start, endDate: end, setupFee: 0, deliveryCompanyIds: ['d'], pricing: {} }) as unknown as CartItem;

const product = (over: Partial<Product>): Product =>
  ({
    id: 'p',
    companyId: 'c1',
    categoryId: 'cat',
    name: 'x',
    description: '',
    images: [],
    offerType: 'both',
    salePrice: 100,
    dailyPrice: 10,
    deposit: 0,
    deliveryCompanyIds: ['d'],
    earlyReturnFeePercent: 0,
    totalQuantity: 100,
    soldQuantity: 0,
    condition: 'Excellent',
    specifications: [],
    qrCode: '',
    keywords: [],
    ratingAvg: 4,
    ratingCount: 3,
    createdAt: '',
    ...over,
  }) as Product;

describe('cart analysis', () => {
  it('flags a screen that is already part of a screen-with-stand bundle', () => {
    expect(bundleParts('شاشة مع حامل')).toEqual(['شاشه', 'حامل']);
    const issues = analyzeCart([buy('a', 'شاشة LED 55 بوصة'), buy('b', 'شاشة مع حامل')]);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ kind: 'overlap', removeKey: 'a' });
  });

  it('flags the same product twice and different rental periods', () => {
    const issues = analyzeCart([
      rent('a', 'خيمة', '2027-01-10', '2027-01-11', 1, 'tent'),
      rent('b', 'خيمة', '2027-01-11', '2027-01-12', 1, 'tent'),
    ]);
    expect(issues.map((i) => i.kind).sort()).toEqual(['dates', 'duplicate']);
  });

  it('checks tables against chairs using the table capacity', () => {
    expect(tableCapacity('طاولة مستديرة 10 أشخاص')).toBe(10);
    const few = analyzeCart([buy('c', 'كرسي تيفاني', 100), buy('t', 'طاولة مستديرة 10 أشخاص', 4)]);
    expect(few[0]).toMatchObject({ kind: 'tables', setQty: { key: 't', quantity: 10 } });
    const many = analyzeCart([buy('c', 'كرسي', 20), buy('t', 'طاولة 10 أشخاص', 9)]);
    expect(many[0]).toMatchObject({ kind: 'extraTables', setQty: { quantity: 2 } });
    expect(analyzeCart([buy('c', 'كرسي', 50), buy('t', 'طاولة 10 أشخاص', 5)])).toEqual([]);
  });
});

describe('market opportunities', () => {
  const sig = (query: string, at: string, items: string[] = [], kind: 'missing' | 'shortage' = 'missing'): MarketSignal => ({
    query,
    items,
    source: 'search',
    kind,
    at,
  });

  it('groups repeated unmet requests and skips what the catalog covers', () => {
    const list = buildOpportunities(
      [
        sig('كشك تسجيل تفاعلي', '2026-12-01T10:00:00Z'),
        sig('كشك تسجيل للمؤتمرات', '2026-12-05T10:00:00Z'),
        sig('بدي كشك تسجيل', '2026-12-09T10:00:00Z'),
        sig('كراسي', '2026-12-09T10:00:00Z'),
      ],
      [
        { name: 'كراسي تيفاني', stock: 200 },
        { name: 'كراسي بلاستيك', stock: 300 },
      ],
      new Date('2026-12-11T00:00:00Z'),
    );
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ count: 3, days: 3, coverage: 'none', recent: 2 });
  });

  it('marks weak coverage when stock is below the largest quantity asked', () => {
    const list = buildOpportunities(
      [{ ...sig('', '2026-12-10T00:00:00Z', ['stage / منصة'], 'shortage'), quantity: 10 }],
      [{ name: 'منصة خشبية', stock: 2 }, { name: 'منصة عرض', stock: 1 }],
    );
    expect(list[0]).toMatchObject({ coverage: 'weak', maxQuantity: 10 });
  });
});

describe('shopping coach helpers', () => {
  it('lists only differences that matter', () => {
    const a = product({ id: 'a', name: 'كرسي ذهبي', dailyPrice: 2, ratingAvg: 4.8, ratingCount: 20 });
    const b = product({ id: 'b', name: 'كرسي فضي', dailyPrice: 3, ratingAvg: 4.0, ratingCount: 5 });
    const { lines, pickA } = compareProducts(a, b);
    expect(lines.map((l) => l.key)).toEqual(['coach.diff.price_day', 'coach.diff.rating']);
    expect(pickA).toEqual(['price', 'rating']);
  });

  it('suggests a cheaper alternative that keeps the design', () => {
    const removed = product({ id: 'r', name: 'كرسي تيفاني ذهبي', dailyPrice: 10 });
    const alt = cheaperAlternative(removed, [
      product({ id: 'x', name: 'كرسي بلاستيك ابيض', dailyPrice: 3 }),
      product({ id: 'y', name: 'كرسي تيفاني ذهبي اقتصادي', dailyPrice: 6 }),
      product({ id: 'z', name: 'كرسي تيفاني ذهبي فاخر', dailyPrice: 12 }),
    ]);
    expect(alt?.id).toBe('y');
  });

  it('recommends quantities by guest count', () => {
    expect(recommendQuantity('طاولة مستديرة 10 أشخاص', 95)).toEqual({ quantity: 10, rule: 'table:10' });
    expect(recommendQuantity('كرسي', 100)?.quantity).toBe(105);
    expect(recommendQuantity('شاشة', 100)).toBeNull();
  });
});

describe('repeat a past event', () => {
  it('scales per-guest items and keeps fixed ones', () => {
    expect(scaleQuantity({ name: 'كرسي', quantity: 150, kind: 'rent' }, 150, 300)).toBe(300);
    expect(scaleQuantity({ name: 'طاولة 10 أشخاص', quantity: 15, kind: 'rent' }, 150, 305)).toBe(31);
    expect(scaleQuantity({ name: 'شاشة عرض', quantity: 2, kind: 'rent' }, 150, 300)).toBe(2);
  });

  it('keeps the same product when possible, else a similar one, else reports it', () => {
    const chair = product({ id: 'chair', name: 'كرسي مؤتمرات أسود' });
    const otherChair = product({ id: 'chair2', name: 'كرسي مؤتمرات رمادي' });
    const screen = product({ id: 'screen', name: 'شاشة LED', categoryId: 'av' });
    const rows = rebuildOrder(
      [
        { productId: 'chair', name: 'كرسي مؤتمرات أسود', quantity: 100, kind: 'rent' },
        { productId: 'screen', name: 'شاشة LED', quantity: 1, kind: 'rent' },
        { name: 'كشك تسجيل', quantity: 2, kind: 'rent' },
      ],
      100,
      300,
      [chair, otherChair, screen],
      (p) => (p.id === 'chair' ? 0 : p.id === 'chair2' ? 250 : 5),
      (p) => p.id !== 'screen' || true,
    );
    expect(rows[0]).toMatchObject({ status: 'short', wanted: 300, quantity: 250 });
    expect(rows[0].product?.id).toBe('chair2');
    expect(rows[1]).toMatchObject({ status: 'same', quantity: 1 });
    expect(rows[2]).toMatchObject({ status: 'missing', product: null });
  });

  it('reads the city and spots repeat requests', () => {
    expect(matchCity('عمان - الصويفية', JORDAN_CITIES)).toBe('عمّان');
    expect(matchCity('in Irbid', JORDAN_CITIES)).toBe('إربد');
    expect(isRepeatRequest('أريد تنظيم نفس المؤتمر، لكن هذه المرة لـ 300 شخص وفي عمّان')).toBe(true);
    expect(isRepeatRequest('same conference as last year but bigger')).toBe(true);
    expect(isRepeatRequest('بدي كراسي')).toBe(false);
  });
});

describe('review fixes', () => {
  it('does not merge different requests that share «للمؤتمرات»', () => {
    const at = '2026-12-10T10:00:00Z';
    const list = buildOpportunities(
      ['كشك تسجيل للمؤتمرات', 'شاشة للمؤتمرات', 'ميكروفون للمؤتمرات'].map((query) => ({
        query,
        items: [],
        source: 'search' as const,
        kind: 'missing' as const,
        at,
      })),
      [],
    );
    expect(list).toHaveLength(3);
  });

  it('treats «وردي» as a colour, not «و + ردي»', () => {
    expect(analyzeCart([buy('a', 'كرسي وردي'), buy('b', 'كرسي تيفاني')])).toEqual([]);
    expect(analyzeCart([buy('a', 'شاشة وحامل'), buy('b', 'حامل شاشة')])[0]).toMatchObject({ kind: 'overlap', removeKey: 'b' });
  });

  it('groups account orders into past events and estimates guests from chairs', () => {
    const events = pastEvents(
      [
        { id: 'o1', status: 'Delivered', eventId: 'e1', createdAt: '2026-05-01T00:00:00Z', items: [{ productId: '1', name: 'كرسي', quantity: 120, unitPrice: 2 }] },
        { id: 'o2', status: 'Cancelled', createdAt: '2026-06-01T00:00:00Z', items: [{ productId: '2', name: 'x', quantity: 1, unitPrice: 1 }] },
      ] as never,
      [{ id: 'r1', status: 'Returned', productId: '5', quantity: 1, startDate: '2026-05-02', endDate: '2026-05-03', eventId: 'e1' }] as never,
      [{ id: 'e1', name: 'مؤتمر الربيع', date: '2026-05-02', attendees: 0, location: 'إربد' }] as never,
      new Map([['5', 'خيمة']]),
    );
    expect(events).toHaveLength(1);
    expect(events[0].items.map((i) => i.name)).toEqual(['كرسي', 'خيمة']);
    expect(estimateGuests(events[0].items)).toBe(120);
  });
});
