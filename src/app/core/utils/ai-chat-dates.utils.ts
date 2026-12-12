import { addDays, parseLocalDate } from './date.utils';

// النموذج لا يفهم أسماء الأشهر الشامية («كانون الأول»)، فتُستبدل بالمصرية قبل إرساله.
const LEVANT_MONTHS: [RegExp, string][] = [
  [/كانون\s+(?:الثاني|التاني)/g, 'يناير'],
  [/كانون\s+(?:الأول|الاول)/g, 'ديسمبر'],
  [/تشرين\s+(?:الأول|الاول)/g, 'أكتوبر'],
  [/تشرين\s+(?:الثاني|التاني)/g, 'نوفمبر'],
  [/شباط/g, 'فبراير'],
  [/آذار/g, 'مارس'],
  [/نيسان/g, 'أبريل'],
  [/أيار/g, 'مايو'],
  [/حزيران/g, 'يونيو'],
  [/تموز/g, 'يوليو'],
  [/أيلول/g, 'سبتمبر'],
  // «آب» كلمة محتملة في سياق آخر، فتُستبدل بعد رقم فقط.
  [/(?<=\d\s*)آب/g, 'أغسطس'],
];

export function normalizeArabicMonths(text: string): string {
  return LEVANT_MONTHS.reduce((out, [name, standard]) => out.replace(name, standard), text);
}

// بترتيب Date.getDay(): الأحد = 0.
const AR_DAYS = [
  '[أا]حد',
  '(?:[إا]ثنين|تنين)',
  '(?:ثلاثاء|تلاتا)',
  '[أا]ربعا ?ء?',
  'خميس',
  'جمع[ةه]',
  'سبت',
];
const EN_DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

function nextWeekday(today: string, weekday: number): string {
  const ahead = (weekday - parseLocalDate(today).getDay() + 7) % 7;
  return addDays(today, ahead || 7);
}

/** النموذج لا يحسب «الخميس الجاي»، فيُكتب له التاريخ نفسه. */
export function resolveWeekdays(text: string, today: string): string {
  return AR_DAYS.reduce((out, name, weekday) => {
    const date = nextWeekday(today, weekday);
    const arabic = new RegExp(`(لل|ال)${name}\\s+(?:الجاي[ةه]?|القادم[ةه]?|المقبل[ةه]?)`, 'g');
    const english = new RegExp(`\\bnext\\s+${EN_DAYS[weekday]}\\b`, 'gi');
    return out
      .replace(arabic, (_, prefix) => (prefix === 'لل' ? `ليوم ${date}` : date))
      .replace(english, date);
  }, text);
}
