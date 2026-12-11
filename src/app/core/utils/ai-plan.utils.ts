import { foldText } from './text.utils';

/** المناسبات التي يرتّب لها المساعد خطوة بخطوة. */
export const OCCASIONS = [
  'wedding',
  'engagement',
  'birthday',
  'graduation',
  'newborn',
  'corporate',
  'funeral',
  'other',
] as const;
export type Occasion = (typeof OCCASIONS)[number];

/** أولوية الفعالية: تغيّر ترتيب المنتجات المقترحة. */
export const EVENT_STYLES = ['economy', 'elegant', 'luxury'] as const;
export type EventStyle = (typeof EVENT_STYLES)[number];

/** نبرة الرد: تهنئة للمناسبات السعيدة، وتعزية للعزاء (بلا رموز احتفال). */
export function occasionTone(o: Occasion): 'celebrate' | 'condolence' | 'neutral' {
  if (o === 'funeral') return 'condolence';
  if (o === 'corporate' || o === 'other') return 'neutral';
  return 'celebrate';
}

/** ما تحتاجه كل مناسبة عادةً، كلمات بحث بالعربية والإنجليزية. الكود يختار المنتجات الحقيقية. */
export const OCCASION_NEEDS: Record<Occasion, string[][]> = {
  wedding: [
    ['chair', 'كرسي'],
    ['table', 'طاولة'],
    ['stage', 'كوشة', 'منصة'],
    ['lighting', 'إضاءة'],
    ['sound', 'speaker', 'صوت', 'سماعات'],
    ['flower', 'decor', 'ورد', 'زينة'],
    ['tent', 'خيمة'],
  ],
  engagement: [
    ['chair', 'كرسي'],
    ['table', 'طاولة'],
    ['lighting', 'إضاءة'],
    ['flower', 'decor', 'ورد', 'زينة'],
    ['sound', 'speaker', 'صوت', 'سماعات'],
  ],
  birthday: [
    ['chair', 'كرسي'],
    ['table', 'طاولة'],
    ['balloon', 'بالون'],
    ['lighting', 'إضاءة'],
    ['sound', 'speaker', 'صوت', 'سماعات'],
    ['decor', 'زينة'],
  ],
  graduation: [
    ['chair', 'كرسي'],
    ['table', 'طاولة'],
    ['stage', 'منصة'],
    ['sound', 'speaker', 'microphone', 'صوت', 'ميكروفون'],
    ['lighting', 'إضاءة'],
  ],
  newborn: [
    ['chair', 'كرسي'],
    ['table', 'طاولة'],
    ['balloon', 'بالون'],
    ['decor', 'زينة'],
  ],
  corporate: [
    ['chair', 'كرسي'],
    ['table', 'طاولة'],
    ['projector', 'screen', 'بروجكتر', 'شاشة'],
    ['sound', 'microphone', 'صوت', 'ميكروفون'],
    ['stage', 'منصة'],
  ],
  funeral: [
    ['chair', 'كرسي'],
    ['tent', 'خيمة', 'بيت شعر'],
    ['table', 'طاولة'],
    ['lighting', 'إضاءة'],
    ['sound', 'speaker', 'صوت', 'سماعات'],
  ],
  other: [
    ['chair', 'كرسي'],
    ['table', 'طاولة'],
    ['lighting', 'إضاءة'],
    ['sound', 'speaker', 'صوت', 'سماعات'],
  ],
};

/** كلمات الخدمات المناسبة لكل مناسبة (قاعات، ضيافة، تصوير…). */
export const OCCASION_SERVICES: Record<Occasion, string[]> = {
  wedding: ['venue', 'hall', 'catering', 'photography', 'قاعة', 'ضيافة', 'تصوير', 'dj'],
  engagement: ['venue', 'hall', 'catering', 'photography', 'قاعة', 'ضيافة', 'تصوير'],
  birthday: ['catering', 'cake', 'dj', 'ضيافة', 'كيك', 'تصوير'],
  graduation: ['venue', 'hall', 'catering', 'photography', 'قاعة', 'ضيافة', 'تصوير'],
  newborn: ['catering', 'sweets', 'ضيافة', 'حلويات', 'تصوير'],
  corporate: ['venue', 'conference', 'catering', 'قاعة', 'مؤتمر', 'ضيافة'],
  funeral: ['coffee', 'catering', 'قهوة', 'ضيافة', 'عزاء'],
  other: ['venue', 'catering', 'قاعة', 'ضيافة'],
};

const OCCASION_WORDS: [Occasion, RegExp][] = [
  ['funeral', /عزا|وفا|توفي|متوفي|جنازه|بيت عزا|funeral|condolence|memorial|passed away/],
  ['engagement', /خطوب|خطبه|طلبة|engagement|engaged/],
  ['wedding', /عرس|زفاف|زواج|فرح|wedding|marriage/],
  ['birthday', /ميلاد|عيد ميلاد|birthday|bday/],
  ['graduation', /تخرج|graduation|graduat/],
  ['newborn', /مولود|مولوده|سبوع|عقيقه|baby|newborn|baby shower|gender reveal/],
  ['corporate', /شرك|مؤتمر|افتتاح|اجتماع|ورشه|corporate|conference|launch|opening|meeting|seminar/],
];

/** يتعرّف على المناسبة من نص حر، أو null. */
export function detectOccasion(text: string): Occasion | null {
  const t = foldText(text);
  return OCCASION_WORDS.find(([, re]) => re.test(t))?.[0] ?? null;
}

/** يتعرّف على الأولوية: اقتصادي، أنيق، فاخر. */
export function detectStyle(text: string): EventStyle | null {
  const t = foldText(text);
  if (/فخم|فاخر|لوكس|luxury|premium|vip|high end/.test(t)) return 'luxury';
  if (/انيق|أنيق|راقي|كلاس|elegant|classy|chic|stylish/.test(t)) return 'elegant';
  if (/اقتصاد|رخيص|ارخص|توفير|ميزانيه محدوده|economy|cheap|budget|affordable|save/.test(t))
    return 'economy';
  return null;
}

/** «مش عارف شو بدي» وأمثالها: يبدأ المساعد بالأسئلة بدل البحث. */
export function isUnsure(text: string): boolean {
  const t = foldText(text);
  return /مش عارف|مو عارف|ما بعرف|مابعرف|لا اعرف|لا أعرف|ما عندي فكره|محتار|ساعدني اختار|ساعدني ارتب|رتبلي|نظملي|i don'?t know|not sure|no idea|help me (plan|choose|decide)|where (do i|to) start/.test(
    t,
  );
}

/** موافقة قصيرة في الدردشة: «موافق»، «اوكي»، «تمام ابعث»… */
export function isConfirm(text: string): boolean {
  const t = foldText(text).replace(/[!.،,؟?]+/g, ' ').trim();
  if (t.split(/\s+/).length > 5) return false;
  return /^(موافق|اوكي|اوك|اوكيه|ok|okay|تمام|ماشي|اكيد|أكيد|نعم|اه|آه|ايوا|ايوه|يلا|yes|yep|sure|send|send it|ابعث|ابعثه|ارسل|ارسله|ابعثها|go ahead|confirm)( .*)?$/.test(
    t,
  );
}

/** رفض قصير: «لا»، «لا شكراً»… */
export function isDecline(text: string): boolean {
  const t = foldText(text).replace(/[!.،,؟?]+/g, ' ').trim();
  if (t.split(/\s+/).length > 4) return false;
  return /^(لا|لأ|مش هلأ|بعدين|لا شكرا|no|nope|not now|later|no thanks)( .*)?$/.test(t);
}

/** عدد الضيوف من نص حر («50 شخص»، «مية ضيف»)، أو null. */
/**
 * عدد الضيوف. strict (نص حر عن المناسبة): الرقم يُقبل فقط إن جاء مع «ضيف/شخص/guests»،
 * فلا يُقرأ «عيد ميلاده الـ5» كخمسة ضيوف. كلمات الأعداد تُطابق ككلمات كاملة («الفرح» ليست «ألف»).
 */
export function detectGuests(text: string, strict = false): number | null {
  const t = foldText(text).replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
  const unit = '(ضيف|ضيوف|شخص|اشخاص|نفر|معزوم|معازيم|مدعو|guests?|people|persons?|pax)';
  const num = strict
    ? (t.match(new RegExp('(\\d{1,5})\\s*' + unit))?.[1] ??
      t.match(new RegExp(unit + '\\s*(\\d{1,5})'))?.[2])
    : t.match(/(\d{1,5})/)?.[1];
  if (num) return Math.max(1, Math.min(5000, +num));
  const words: [string, number][] = [
    ['الفين|two thousand', 2000],
    ['الف|thousand', 1000],
    ['خمسميه|خمسمئه|five hundred', 500],
    ['ميتين|مئتين|مائتين|two hundred', 200],
    ['ميه|مئه|مائه|hundred', 100],
    ['خمسين|fifty', 50],
    ['ثلاثين|تلاتين|thirty', 30],
    ['عشرين|twenty', 20],
  ];
  const hit = words.find(([w]) => new RegExp('(^|\\s)(' + w + ')(\\s|$)').test(t));
  if (!hit) return null;
  return !strict || new RegExp(unit).test(t) ? hit[1] : null;
}

/** حالة محادثة الترتيب خطوة بخطوة. */
export interface PlanState {
  step: 'occasion' | 'guests' | 'style' | 'details' | 'done';
  occasion?: Occasion;
  occasionText?: string;
  guests?: number;
  style?: EventStyle;
  date?: string | null;
  budget?: number | null;
  /** الأسئلة المطروحة الآن (سؤال أو سؤالان معاً). */
  asking?: import('./chat-session.utils').PlanQuestion[];
}

/** وصف الطلب لطلب عرض سعر باكيج: نص مرتب يفهمه المزوّد. */
export function rfqDescription(
  p: PlanState,
  items: string[],
  t: (key: string, params?: Record<string, unknown>) => string,
): string {
  return [
    t('ai.plan.rfq.intro', { occasion: occasionLabel(p, t) }),
    p.guests ? t('ai.plan.rfq.guests', { n: p.guests }) : '',
    p.style ? t('ai.plan.rfq.style', { style: t(`ai.plan.style.${p.style}`) }) : '',
    p.budget ? t('ai.plan.rfq.budget', { budget: p.budget }) : '',
    items.length ? t('ai.plan.rfq.items', { items: items.join('، ') }) : '',
    t('ai.plan.rfq.outro'),
  ]
    .filter(Boolean)
    .join('\n');
}

export function occasionLabel(p: PlanState, t: (key: string) => string): string {
  return p.occasion && p.occasion !== 'other'
    ? t(`ai.plan.occasion.${p.occasion}`)
    : p.occasionText || t('ai.plan.occasion.other');
}

/** «نفس المؤتمر/المناسبة لكن…»، «أعيد حفلة السنة الماضية»، «same conference as last year». */
export function isRepeatRequest(text: string): boolean {
  const t = foldText(text);
  return /(نفس|زي|مثل) (المؤتمر|المناسبه|الحفله|الفعاليه|العرس|الطلب|الطلبيه|فعاليه|مؤتمر)|(اعيد|نعيد|كرر|تكرار|اكرر)\s*(المؤتمر|المناسبه|الحفله|الفعاليه|الطلب)|same (event|conference|party|order|setup)|repeat (my|the|last)|like last (year|time)/.test(
    t,
  );
}
