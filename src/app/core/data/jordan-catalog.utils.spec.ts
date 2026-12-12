import { describe, expect, it } from 'vitest';
import { JORDAN_ENTRIES } from './jordan-catalog';
import { filterJordanEntries } from './jordan-catalog.utils';

describe('Jordan public-source directory', () => {
  it('finds Arabic terms regardless of hamza and vowel marks', () => {
    expect(filterJordanEntries('all', 'إِضَاءَة').map((e) => e.id)).toEqual(
      filterJordanEntries('all', 'اضاءة').map((e) => e.id),
    );
    expect(filterJordanEntries('all', 'اضاءة').some((e) => e.id === 'stage-lighting-rental')).toBe(
      true,
    );
  });
  it('searches both languages and the company behind a product', () => {
    const matches = filterJordanEntries('product', 'Sedra bridal', 'sale');
    expect(matches.length).toBeGreaterThan(0);
    expect(matches.every((e) => e.companyId === 'sedra-flowers' && e.offer === 'sale')).toBe(true);
    expect(filterJordanEntries('product', 'سيدرا عروس').map((e) => e.id)).toEqual(
      matches.map((e) => e.id),
    );
  });
  it('does not mix rental equipment with sale products', () => {
    const rentals = filterJordanEntries('product', '', 'rent');
    expect(rentals.length).toBeGreaterThan(0);
    expect(rentals.every((e) => e.offer === 'rent' && !e.publishedPriceJod)).toBe(true);
    expect(filterJordanEntries('product', '', 'sale').every((e) => e.offer === 'sale')).toBe(true);
  });
  it('limits a company profile to that company’s offerings', () => {
    const matches = filterJordanEntries('all', '', '', 'fairmont-amman');
    expect(matches.map((e) => e.kind).sort()).toEqual(['catering', 'venue']);
  });
  it('returns no matches for an unrelated query', () => {
    expect(filterJordanEntries('all', 'nonexistent-vendor-93828')).toEqual([]);
  });
  it('keeps sources and ownership complete without fabricating marketplace status', () => {
    const ids = new Set(JORDAN_ENTRIES.map((e) => e.id));
    expect(ids.size).toBe(JORDAN_ENTRIES.length);
    for (const entry of JORDAN_ENTRIES) {
      expect(new URL(entry.source).protocol).toBe('https:');
      expect(entry.image.startsWith('images/')).toBe(true);
      expect(
        entry.name.ar && entry.name.en && entry.description.ar && entry.description.en,
      ).toBeTruthy();
      if (entry.companyId)
        expect(JORDAN_ENTRIES.find((e) => e.id === entry.companyId)?.kind).toBe('business');
      expect(entry).not.toHaveProperty('ratingAvg');
      expect(entry).not.toHaveProperty('status');
      expect(entry).not.toHaveProperty('totalQuantity');
    }
  });
});
