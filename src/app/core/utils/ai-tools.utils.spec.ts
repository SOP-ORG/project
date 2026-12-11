import { describe, expect, it } from 'vitest';
import { EventPlan, Product } from '../models';
import {
  checkContractTotal,
  classifyContractLine,
  eventMetrics,
  rentOrBuy,
  highlightSegments,
  contractRisk,
  normalizeRentOrBuyAnalysis,
  rentOrBuyTimeline,
} from './ai-tools.utils';

const product = (p: Partial<Product>) =>
  ({
    offerType: 'both',
    salePrice: 100,
    dailyPrice: 10,
    weeklyPrice: 50,
    deposit: 30,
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

  it('rentOrBuy adds delivery, setup and extras once to buying and to every rental', () => {
    const r = rentOrBuy(product({ setupFee: 3 }), {
      quantity: 2,
      usesPerYear: 2,
      daysPerUse: 7,
      years: 1,
      deliveryFee: 10,
      extras: 4,
    });
    expect(r.buyTotal).toBe(220); // 200 + 6 + 10 + 4
    expect(r.rentPerUse).toBe(120); // 100 + 6 + 10 + 4
    expect(r.rentTotal).toBe(240);
  });

  it('checkContractTotal flags a mismatch', () => {
    const lines = [
      { description: 'a', amount: 10.5 },
      { description: 'b', amount: 4.5 },
      { description: 'c', amount: null },
    ];
    expect(checkContractTotal(lines, 15)).toMatchObject({ sum: 15, statedTotal: 15, difference: 0 });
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

describe('rentOrBuyTimeline', () => {
  const p = {
    offerType: 'both',
    salePrice: 100,
    dailyPrice: 10,
    deposit: 0,
  } as Product;
  const input = { quantity: 1, usesPerYear: 4, daysPerUse: 1, years: 2 };

  it('builds a cumulative rent curve that crosses the flat buy price at break-even', () => {
    const r = rentOrBuy(p, input);
    const t = rentOrBuyTimeline(r, input);
    expect(r.breakEvenUses).toBe(10);
    expect(t.uses[0]).toBe(0);
    expect(t.rentCumulative[0]).toBe(0);
    expect(t.buyFlat.every((v) => v === 100)).toBe(true);
    const at = (u: number) => t.rentCumulative[t.uses.indexOf(u)];
    expect(at(t.uses[t.uses.length - 1])).toBe(r.rentPerUse * t.uses[t.uses.length - 1]);
    expect(t.breakEvenYears).toBe(2.5);
    expect(t.uses.length).toBeLessThanOrEqual(14);
  });

  it('compares year by year and reports the savings against the dearer option', () => {
    const r = rentOrBuy(p, input);
    const t = rentOrBuyTimeline(r, input);
    // 4 استخدامات في السنة بـ 10: سنة 1 = 40، سنة 2 = 80، سنة 3 = 120 (الشراء 100 أوفر)
    expect(t.years.slice(0, 3).map((y) => [y.rent, y.cheaper])).toEqual([
      [40, 'rent'],
      [80, 'rent'],
      [120, 'buy'],
    ]);
    expect(t.savings).toBe(20); // |100 - 80|
    expect(t.savingsPercent).toBe(20);
    expect(t.buyPerUse).toBe(12.5);
  });

  it('has no comparison numbers when only one option exists', () => {
    const rentOnly = { ...p, offerType: 'rent', salePrice: undefined } as Product;
    const r = rentOrBuy(rentOnly, input);
    const t = rentOrBuyTimeline(r, input);
    expect(t.savings).toBe(0);
    expect(t.breakEvenYears).toBeNull();
    expect(t.years.every((y) => y.cheaper === 'rent')).toBe(true);
  });
});

describe('normalizeRentOrBuyAnalysis', () => {
  it('trims text, caps list sizes and tolerates a malformed reply', () => {
    const a = normalizeRentOrBuyAnalysis({
      verdict: '  اشترِ  ',
      summary: 'x'.repeat(2000),
      buyPros: ['a', '', 'b', 'c', 'd', 'e'],
      rentCons: 'not a list',
    });
    expect(a.verdict).toBe('اشترِ');
    expect(a.summary.length).toBe(900);
    expect(a.buyPros).toEqual(['a', 'b', 'c', 'd']);
    expect(a.rentCons).toEqual([]);
    expect(a.tips).toEqual([]);
  });
});

describe('contractRisk', () => {
  const none = { hiddenCosts: [], risks: [], missing: [], difference: null };

  it('is low for a clean contract and rises with findings', () => {
    expect(contractRisk(none).level).toBe('low');
    expect(contractRisk({ ...none, missing: ['date'] }).level).toBe('low');
    expect(contractRisk({ ...none, hiddenCosts: ['delivery'], missing: ['date', 'time'] }).level).toBe('medium');
    expect(contractRisk({ ...none, risks: ['a', 'b', 'c'], hiddenCosts: ['d', 'e'] }).level).toBe('high');
  });

  it('treats a total that does not match the lines as a warning sign', () => {
    expect(contractRisk({ ...none, difference: 0 }).level).toBe('low');
    expect(contractRisk({ ...none, difference: 120 }).level).toBe('medium');
    expect(contractRisk({ ...none, difference: -50, risks: ['x', 'y'] }).score).toBe(7);
  });
});

describe('checkContractTotal with total and deposit rows', () => {
  // التصنيف يتم عند الاستخراج (classifyContractLine) ثم يعتمد عليه الجمع
  const line = (description: string, amount: number) => ({
    description,
    amount,
    kind: classifyContractLine(description, undefined, amount),
  });
  it('ignores the total row and keeps the refundable deposit apart from the services', () => {
    const lines = [line('إيجار 100 كرسي', 400), line('التوصيل', 25), line('التركيب', 30), line('التأمين', 100), line('المجموع', 455)];
    expect(checkContractTotal(lines, 455)).toMatchObject({ sum: 455, deposit: 100, difference: 0 });
    expect(checkContractTotal(lines, 600).difference).toBe(45); // 600 − (455 خدمات + 100 تأمين)
  });
  it('counts the deposit when the written total includes it', () => {
    const lines = [line('Chairs', 400), line('Security deposit', 100), line('Total', 500)];
    expect(checkContractTotal(lines, 500)).toMatchObject({ sum: 400, deposit: 100, difference: 0, includesDeposit: true });
  });
});
