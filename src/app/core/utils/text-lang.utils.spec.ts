import { describe, expect, it } from 'vitest';
import { isInLanguage, keepSentencesIn, indexesOutsideLanguage } from './text-lang.utils';

describe('text-lang.utils', () => {
  it('accepts clean Arabic and short Latin terms', () => {
    expect(isInLanguage('الشراء أوفر بعد 8 استخدامات', 'Arabic')).toBe(true);
    expect(isInLanguage('إضاءة LED تدوم طويلاً', 'Arabic')).toBe(true);
  });

  it('rejects Chinese and mostly-Latin fragments in an Arabic reply', () => {
    expect(isInLanguage('الشراء أوفر 因为原文是阿拉伯语', 'Arabic')).toBe(false);
    expect(isInLanguage(' costa de الصيانة', 'Arabic')).toBe(false);
  });

  it('rejects Arabic in an English reply', () => {
    expect(isInLanguage('Buying pays off after 8 uses', 'English')).toBe(true);
    expect(isInLanguage('Buying is cheaper لأنه أوفر', 'English')).toBe(false);
  });

  it('drops only the bad sentences from a paragraph', () => {
    const r = keepSentencesIn('الشراء أوفر. 这里是中文。 والتأجير مرن.', 'Arabic');
    expect(r.dropped).toBe(true);
    expect(r.text).toBe('الشراء أوفر. والتأجير مرن.');
    expect(keepSentencesIn('كل شيء سليم.', 'Arabic').dropped).toBe(false);
  });
});

describe('indexesOutsideLanguage', () => {
  it('finds the texts that copied the document language instead of the UI language', () => {
    const texts = ['Delivery fee may apply', 'رسوم التوصيل قد تُضاف', '', 'يُحسب الإضافي 50 JOD للساعة'];
    expect(indexesOutsideLanguage(texts, 'Arabic')).toEqual([0]);
    expect(indexesOutsideLanguage(texts, 'English')).toEqual([1, 3]);
  });
});
