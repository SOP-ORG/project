import { describe, expect, it } from 'vitest';
import { Product, ServiceItem } from '../models';
import { normalizeBudgetLines, planBudget } from './ai-budget.utils';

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
    dailyPrice: 2,
    deposit: 0,
    deliveryFee: 0,
    earlyReturnFeePercent: 0,
    totalQuantity: 500,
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

const CATS = [
  { id: 'chairs', nameAr: 'كراسي', nameEn: 'Chairs' },
  { id: 'sound', nameAr: 'صوت', nameEn: 'Sound' },
];

describe('ai-budget.utils', () => {
  it('normalizeBudgetLines drops empty or zero-weight lines and cleans values', () => {
    const lines = normalizeBudgetLines([
      {
        item: 'Chairs',
        keywords: ['Chair', 'chair'],
        weight: 3,
        quantity: 99.5,
        rent: true,
        note: 'x',
      },
      { item: '', weight: 2 },
      { item: 'Flowers', weight: 0 },
      { item: 'Speakers', keywords: ['sound'], weight: '1' as never, quantity: 0 },
    ]);
    expect(lines.map((l) => l.item)).toEqual(['Chairs', 'Speakers']);
    expect(lines[0]).toMatchObject({ keywords: ['chair'], quantity: 100, rent: true });
    expect(lines[1]).toMatchObject({ weight: 1, quantity: 1, rent: true });
  });

  it('planBudget splits the total exactly and picks the cheapest products that fit', () => {
    const lines = normalizeBudgetLines([
      { item: 'Chairs', keywords: ['chair'], weight: 2, quantity: 100, rent: true },
      { item: 'Sound', keywords: ['sound'], weight: 1, quantity: 1, rent: true },
    ]);
    const products = [
      product({ id: 'cheap', name: 'Plastic chair', dailyPrice: 1 }),
      product({ id: 'mid', name: 'Gold chair', dailyPrice: 2 }),
      product({ id: 'lux', name: 'Velvet chair', dailyPrice: 10 }),
      product({ id: 'spk', categoryId: 'sound', name: 'Speaker', dailyPrice: 500 }),
    ];
    const plan = planBudget(300, lines, products, CATS);
    expect(plan.map((l) => l.amount)).toEqual([200, 100]);
    expect(plan[0].amount + plan[1].amount).toBe(300);
    // 100 chairs: cheap 100, mid 200 fit; lux 1000 doesn't
    expect(plan[0].alternatives.map((a) => [a.product.id, a.total])).toEqual([
      ['cheap', 100],
      ['mid', 200],
    ]);
    expect(plan[0].fits).toBe(true);
    // speaker costs 500 > 100
    expect(plan[1].fits).toBe(false);
    expect(plan[1].cheapestOption?.total).toBe(500);
    expect(plan.reduce((s, l) => s + (l.cheapestOption?.total ?? 0), 0)).toBe(600);
  });

  it('planBudget returns nothing for a zero budget', () => {
    expect(planBudget(0, normalizeBudgetLines([{ item: 'x', weight: 1 }]), [], CATS)).toEqual([]);
  });

  it('prices services by guests, hours or booking and respects venue and catering limits', () => {
    const service = (p: Partial<ServiceItem>) =>
      ({
        id: 's',
        type: 'service',
        categoryId: 'sound',
        name: 'Sound',
        description: '',
        basePrice: 10,
        pricingModel: 'perHour',
        capacity: 1,
        ...p,
      }) as ServiceItem;
    const lines = normalizeBudgetLines([
      { item: 'Sound', itemType: 'service', keywords: ['sound'], weight: 1, quantity: 1 },
      { item: 'Venue', itemType: 'venue', keywords: ['hall'], weight: 1, quantity: 1 },
      { item: 'Food', itemType: 'catering', keywords: ['food'], weight: 1, quantity: 100 },
    ]);
    const services = [
      service({ id: 'hour' }),
      service({
        id: 'venue',
        type: 'venue',
        name: 'Hall',
        pricingModel: 'perBooking',
        basePrice: 200,
        maxGuests: 100,
      }),
      service({ id: 'small', type: 'venue', name: 'Hall', maxGuests: 99 }),
      service({
        id: 'food',
        type: 'catering',
        name: 'Food',
        pricingModel: 'perPerson',
        minOrder: 50,
        menu: [{ name: 'Basic', pricePerPerson: 3, items: [] }],
      }),
      service({ id: 'minimum', type: 'catering', name: 'Food', minOrder: 101 }),
      service({ id: 'closed', type: 'service', capacity: 0 }),
    ];
    const r = planBudget(900, lines, [], CATS, services, { guests: 100, hours: 4 });
    expect(r.map((l) => l.alternatives.map((a) => [a.product.id, a.total, a.route]))).toEqual([
      [['hour', 40, '/services/hour']],
      [['venue', 200, '/venues/venue']],
      [['food', 300, '/catering/food']],
    ]);
  });

  it('uses weekly plus daily rental pricing, mandatory setup, and excludes insufficient stock', () => {
    const lines = normalizeBudgetLines([
      { item: 'Chair', keywords: ['chair'], weight: 1, quantity: 2, rent: true },
    ]);
    const p = product({ dailyPrice: 2, weeklyPrice: 10, setupFee: 3 });
    const result = planBudget(
      100,
      lines,
      [p, product({ id: 'sold', totalQuantity: 2, soldQuantity: 1 })],
      CATS,
      [],
      { days: 8 },
    );
    expect(result[0].alternatives.map((a) => [a.product.id, a.total])).toEqual([['p', 30]]);
  });
});
