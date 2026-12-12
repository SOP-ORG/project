import { describe, expect, it } from 'vitest';
import { humanizeForSpeech, spokenNumber } from './speech-text.utils';

describe('spokenNumber', () => {
  it('uses spoken Levantine words', () => {
    expect([0, 3, 5, 10, 12, 19, 20, 21, 25, 40, 99].map(spokenNumber)).toEqual([
      'صفر', 'تلات', 'خمس', 'عشر', 'اثنعش', 'تسعتعش', 'عشرين', 'واحد وعشرين', 'خمسة وعشرين', 'أربعين', 'تسعة وتسعين',
    ]);
  });
  it('leaves big numbers as digits', () => {
    expect(spokenNumber(150)).toBe('150');
  });
});

describe('humanizeForSpeech', () => {
  it('spells small standalone numbers but keeps prices, dates and decimals', () => {
    expect(humanizeForSpeech('في 5 طلبات بانتظارك', 'ar')).toBe('في خمس طلبات بانتظارك');
    expect(humanizeForSpeech('السعر 12.50 دينار، و 150 قطعة', 'ar')).toBe('السعر 12.50 دينار، و 150 قطعة');
    expect(humanizeForSpeech('الساعة 10:30 والخصم 15%', 'ar')).toBe('الساعة 10:30 والخصم 15%');
  });
  it('removes quotes, emoji and markup, and turns dashes into pauses', () => {
    expect(humanizeForSpeech('أهلين 😄 «ريفا» — سكرتيرتك', 'ar')).toBe('أهلين ريفا، سكرتيرتك');
  });
  it('turns parentheses into a spoken aside', () => {
    expect(humanizeForSpeech('حفظت (للمرة التانية) الملف.', 'ar')).toBe('حفظت، للمرة التانية، الملف.');
  });
  it('does not spell numbers in English', () => {
    expect(humanizeForSpeech('You have 5 requests', 'en')).toBe('You have 5 requests');
  });
});
