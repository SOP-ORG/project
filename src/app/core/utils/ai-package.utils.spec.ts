import { describe, it, expect } from 'vitest';
import { budgetFromNotes, normalizePackageDraft, PackageCandidate } from './ai-package.utils';
const catalogue: PackageCandidate[] = [
  { itemId: 'p', itemType: 'product', name: 'Chair', unitPrice: 2, quantityLimit: 30 },
  { itemId: 's', itemType: 'service', name: 'Photo', unitPrice: 70, quantityLimit: 1 },
];
describe('AI package draft', () => {
  it('rejects foreign IDs, duplicates and model prices, and clamps product stock', () => {
    const d = normalizePackageDraft(
      {
        price: 1,
        items: [
          { itemId: 'other-owner', quantity: 1 },
          { itemId: 'p', quantity: 100 },
          { itemId: 'p', quantity: 2 },
          { itemId: 's', quantity: 10 },
        ],
      },
      catalogue,
    );
    expect(d.items.map((i) => [i.itemId, i.quantity])).toEqual([
      ['p', 30],
      ['s', 1],
    ]);
    expect(d.price).toBe(130);
  });
  it('rejects malformed output and recalculates with changed prices at apply time', () => {
    expect(normalizePackageDraft(null, catalogue).items).toEqual([]);
    const d = normalizePackageDraft({ items: [{ itemId: 'p', quantity: 2 }] }, catalogue);
    expect(normalizePackageDraft(d, [{ ...catalogue[0], unitPrice: 3 }]).price).toBe(6);
  });
});

describe('package budget', () => {
  const c = (itemId: string, unitPrice: number) => ({
    itemId,
    itemType: 'product' as const,
    name: itemId,
    unitPrice,
    quantityLimit: 50,
  });
  it('reads the budget the owner wrote', () => {
    expect(budgetFromNotes('باقة صوتيات بميزانية 300 دينار')).toBe(300);
    expect(budgetFromNotes('budget 150')).toBe(150);
    expect(budgetFromNotes('حفل لـ 200 ضيف')).toBeNull();
  });
  it('trims quantities and drops items that no longer fit', () => {
    const raw = {
      items: [
        { itemId: 'a', quantity: 15 },
        { itemId: 'b', quantity: 5 },
        { itemId: 'c', quantity: 2 },
      ],
    };
    const draft = normalizePackageDraft(raw, [c('a', 18), c('b', 35), c('c', 10)], 300);
    expect(draft.items.map((i) => [i.itemId, i.quantity])).toEqual([
      ['a', 15],
      ['c', 2],
    ]);
    expect(draft.price).toBe(290);
  });
});
