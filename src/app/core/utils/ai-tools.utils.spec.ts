import { describe, expect, it } from 'vitest';
import { EventPlan, Product } from '../models';
import { checkContractTotal, eventMetrics, rentOrBuy, highlightSegments } from './ai-tools.utils';

const product = (p: Partial<Product>) =>
  ({
    offerType: 'both',
    salePrice: 100,
    dailyPrice: 10,
    weeklyPrice: 50,
    deposit: 30,
    earlyReturnFeePercent: 0,
    ...p,
  }) as Product;

describe('ai-tools.utils', () => {
  it('rentOrBuy compares totals and finds the break-even point', () => {
    // 2 days a use, 3 uses a year, 2 years = 6 uses × 20 = 120 vs buy 100
    const r = rentOrBuy(product({}), { quantity: 1, usesPerYear: 3, daysPerUse: 2, years: 2 });
    expect(r).toMatchObject({
      buyTotal: 100,
      rentPerUse: 20,
      rentTotal: 120,
      totalUses: 6,
      breakEvenUses: 5,
      cheaper: 'buy',
    });
  });

  it('rentOrBuy uses the weekly price and quantity, and handles rent-only items', () => {
    const r = rentOrBuy(product({}), { quantity: 2, usesPerYear: 1, daysPerUse: 7, years: 1 });
    expect(r.rentPerUse).toBe(100); // one week × 50 × 2
    expect(r.buyTotal).toBe(200);
    expect(r.cheaper).toBe('rent');
    const rentOnly = rentOrBuy(product({ offerType: 'rent' }), {
      quantity: 1,
      usesPerYear: 1,
      daysPerUse: 1,
      years: 1,
    });
    expect(rentOnly).toMatchObject({ buyTotal: 0, breakEvenUses: null, cheaper: 'rent' });
  });

  it('checkContractTotal flags a mismatch', () => {
    const lines = [
      { description: 'a', amount: 10.5 },
      { description: 'b', amount: 4.5 },
      { description: 'c', amount: null },
    ];
    expect(checkContractTotal(lines, 15)).toEqual({ sum: 15, statedTotal: 15, difference: 0 });
    expect(checkContractTotal(lines, 20).difference).toBe(5);
    expect(checkContractTotal(lines, null).difference).toBeNull();
  });

  it('eventMetrics counts days, budget per guest and progress', () => {
    const e = {
      date: '2027-01-11',
      attendees: 40,
      budget: 1000,
      tasks: [
        { id: '1', title: 't', done: true },
        { id: '2', title: 't', done: false },
      ],
      requirements: [
        { id: 'r', title: 'x', categoryId: 'c', quantity: 1, status: 'Linked' },
        { id: 's', title: 'y', categoryId: 'c', quantity: 1, status: 'Needed' },
      ],
    } as EventPlan;
    expect(eventMetrics(e, '2027-01-01')).toEqual({
      daysLeft: 10,
      budgetPerGuest: 25,
      tasksDone: 1,
      tasksTotal: 2,
      requirementsMet: 1,
      requirementsTotal: 2,
    });
    expect(eventMetrics(e, '2027-01-13').daysLeft).toBe(-2);
  });
});

describe('highlightSegments', () => {
  const text = 'Delivery fee is extra. Deposit is NOT refundable after 3 days.';

  it('marks verbatim quotes and keeps the rest of the text in order', () => {
    const segs = highlightSegments(text, [
      { quote: 'not refundable after 3 days', kind: 'risk' },
      { quote: 'Delivery fee is extra', kind: 'cost' },
    ]);
    expect(segs.map((s) => s.text).join('')).toBe(text);
    expect(segs.filter((s) => s.kind).map((s) => [s.kind, s.text])).toEqual([
      ['cost', 'Delivery fee is extra'],
      ['risk', 'NOT refundable after 3 days'],
    ]);
  });

  it('ignores quotes that are not in the text and overlapping ones', () => {
    const segs = highlightSegments(text, [
      { quote: 'Deposit is NOT', kind: 'risk' },
      { quote: 'is NOT refundable', kind: 'cost' },
      { quote: 'free parking', kind: 'cost' },
    ]);
    expect(segs.filter((s) => s.kind).map((s) => s.text)).toEqual(['Deposit is NOT']);
  });
});
