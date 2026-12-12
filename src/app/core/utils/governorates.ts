/** محافظات الأردن الاثنتا عشرة. القيمة المحفوظة هي المفتاح، والاسم من الترجمة `governorates.<key>`. */
export const GOVERNORATES = [
  'amman',
  'irbid',
  'zarqa',
  'balqa',
  'mafraq',
  'jerash',
  'ajloun',
  'madaba',
  'karak',
  'tafilah',
  'maan',
  'aqaba',
] as const;

export type Governorate = (typeof GOVERNORATES)[number];

export function isGovernorate(value: string): value is Governorate {
  return (GOVERNORATES as readonly string[]).includes(value);
}

/** مفتاح الترجمة للمحافظة، أو النص كما هو للقيم القديمة المكتوبة يدوياً. */
export function areaLabel(value: string): string {
  return isGovernorate(value) ? `governorates.${value}` : value;
}

/** أسماء شائعة كانت تُكتب يدوياً قبل القائمة، لتحويل البيانات القديمة عند التعديل. */
const ALIASES: Record<string, Governorate> = {
  عمان: 'amman',
  العاصمة: 'amman',
  اربد: 'irbid',
  الزرقاء: 'zarqa',
  الزرقا: 'zarqa',
  البلقاء: 'balqa',
  السلط: 'balqa',
  المفرق: 'mafraq',
  جرش: 'jerash',
  عجلون: 'ajloun',
  مادبا: 'madaba',
  الكرك: 'karak',
  الطفيلة: 'tafilah',
  معان: 'maan',
  العقبة: 'aqaba',
  salt: 'balqa',
  tafila: 'tafilah',
  "ma'an": 'maan',
};

function normalize(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[ً-ْ]/g, '') // التشكيل والشدة
    .replace(/[أإآ]/g, 'ا');
}

/** يحوّل قيمة محفوظة (مفتاح أو اسم قديم بالعربية أو الإنجليزية) إلى مفتاح محافظة إن عُرفت. */
export function toGovernorate(value: string): Governorate | null {
  const v = normalize(value);
  if (isGovernorate(v)) return v;
  return ALIASES[v] ?? null;
}

/** يبقي المحافظات المعروفة فقط، بترتيب القائمة ودون تكرار. */
export function governoratesOf(values: readonly string[] | undefined): Governorate[] {
  const set = new Set((values ?? []).map(toGovernorate));
  return GOVERNORATES.filter((g) => set.has(g));
}
