import { describe, expect, it } from 'vitest';
import { accountQuery, categoryExists, readAloud, speechParts, categoryKindOf, parseCategoryName, suspendVerdict } from './secretary.utils';

describe('secretary admin actions', () => {
  it('reads the category kind from the user words, with Arabic prefixes', () => {
    expect(categoryKindOf(null, 'أضيفي تصنيف بالونات للمنتجات')).toBe('product');
    expect(categoryKindOf('venues', '')).toBe('venue');
    expect(categoryKindOf(null, 'add a catering category')).toBe('catering');
    expect(categoryKindOf(null, 'ضيف تصنيف تصوير للخدمات')).toBe('service');
    expect(categoryKindOf(null, 'add a balloons category')).toBeNull();
  });

  it('splits “Arabic | English” and reuses one language for both', () => {
    expect(parseCategoryName('بالونات | Balloons')).toEqual({ nameAr: 'بالونات', nameEn: 'Balloons' });
    expect(parseCategoryName('Balloons / بالونات')).toEqual({ nameAr: 'بالونات', nameEn: 'Balloons' });
    expect(parseCategoryName('بالونات')).toEqual({ nameAr: 'بالونات', nameEn: 'بالونات' });
    expect(parseCategoryName('  ')).toBeNull();
    expect(parseCategoryName(null)).toBeNull();
    expect(parseCategoryName('x'.repeat(61))).toBeNull();
  });

  it('detects a duplicate category by either language within the same kind only', () => {
    const list = [{ nameAr: 'بالونات', nameEn: 'Balloons', appliesTo: 'product' }];
    const name = { nameAr: 'بالونات', nameEn: 'balloons' };
    expect(categoryExists(list, name, 'product')).toBe(true);
    expect(categoryExists(list, name, 'service')).toBe(false);
    expect(categoryExists(list, { nameAr: 'ورد', nameEn: 'Flowers' }, 'product')).toBe(false);
  });

  it('suspends approved accounts only', () => {
    expect(suspendVerdict('Approved')).toBe('ok');
    expect(suspendVerdict('Suspended')).toBe('already');
    expect(suspendVerdict('Pending')).toBe('notApproved');
    expect(suspendVerdict('Rejected')).toBe('notApproved');
  });

  it('drops generic words from an account name', () => {
    expect(accountQuery('شركة الأفراح الذهبية')).toBe('الافراح الذهبيه');
    expect(accountQuery('حساب شركة Golden Events')).toBe('golden events');
    expect(accountQuery('شركة')).toBe('شركة');
  });

  it('reads money, percent and separators as words in the sentence language', () => {
    expect(readAloud('المجموع JOD 4,522 · خصم 20%', 'ar')).toBe('المجموع 4,522 دينار، خصم 20 بالمئة');
    expect(readAloud('Total 450 JOD — 15%', 'en')).toBe('Total 450 dinars, 15 percent');
    expect(speechParts('الميزانية 1000 JOD.', 'ar')[0].text).toBe('الميزانية 1000 دينار.');
  });
});
