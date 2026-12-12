import { normalizeArabicMonths, resolveWeekdays } from './ai-chat-dates.utils';

describe('ai-chat-dates.utils', () => {
  it('replaces Levantine month names', () => {
    expect(normalizeArabicMonths('يوم 20 كانون الأول')).toBe('يوم 20 ديسمبر');
    expect(normalizeArabicMonths('5 كانون الثاني أو 3 آب')).toBe('5 يناير أو 3 أغسطس');
    expect(normalizeArabicMonths('آب')).toBe('آب');
  });

  it('turns "next Thursday" into its date', () => {
    // 2026-12-11 يوم جمعة.
    expect(resolveWeekdays('نأجلها للخميس الجاي', '2026-12-11')).toBe('نأجلها ليوم 2026-12-17');
    expect(resolveWeekdays('يوم الجمعة القادمة', '2026-12-11')).toBe('يوم 2026-12-18');
    expect(resolveWeekdays('move to next Sunday', '2026-12-11')).toBe('move to 2026-12-13');
    expect(resolveWeekdays('شكراً على يوم الخميس', '2026-12-11')).toBe('شكراً على يوم الخميس');
  });
});
