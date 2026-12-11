/**
 * ذاكرة المحادثة المنظّمة للمساعد (AI-SALES-UX 2026-12-11).
 * كل رسالة من العميل تُستخرج منها كل الوقائع الصريحة (المناسبة، الضيوف، التاريخ، الميزانية،
 * المدينة، المكان، التأجير، البنود والكميات، الاستثناءات) وتُدمج مع ما سبق قبل اختيار السؤال
 * التالي. الأحدث يتقدّم، وغير المذكور لا يمحو المعروف. لا نص محادثة يُحفظ: وقائع محدودة فقط،
 * في الذاكرة، وتُمسح عند محادثة جديدة أو تبديل الحساب.
 */
import { explicitPeriod, explicitTotalBudget, latinDigits, mentionsUnitPrice, rentOnly } from './ai-facts.utils';
import { detectGuests, detectOccasion, detectStyle, EventStyle, Occasion } from './ai-plan.utils';
import { isServiceType, ItemType, requestedTypes } from './item-types.utils';
import { foldText } from './text.utils';

export type Venue = 'outdoor' | 'indoor';

export interface SessionFacts {
  occasion?: Occasion;
  occasionText?: string;
  guests?: number;
  style?: EventStyle;
  /** الأولوية مستنتجة من ميزانية صغيرة لا من كلام صريح. */
  styleImplied?: boolean;
  start?: string;
  end?: string;
  /** ميزانية الطلب كله بالدينار. */
  budget?: number;
  offer?: 'rent' | 'sale';
  /** مفتاح المدينة (amman, irbid...). */
  city?: string;
  venue?: Venue;
  home?: boolean;
  /** بنود طلبها العميل بالترتيب (منتجات وخدمات). */
  needs?: ItemType[];
  quantities?: Partial<Record<ItemType, number>>;
  exclusions?: ItemType[];
  /** «بس هيك»، «بدون إضافات»: لا اقتراحات إضافية. */
  noUpsell?: boolean;
  /** أسئلة تخطّاها العميل («مش مهم»): لا تُعاد. */
  skipped?: PlanQuestion[];
}

export type PlanQuestion = 'occasion' | 'guests' | 'date' | 'budget' | 'style';

const CITIES: [string, RegExp][] = [
  ['amman', /عمان|عمّان|amman/],
  ['zarqa', /زرقاء|زرقا|zarqa/],
  ['irbid', /اربد|إربد|irbid/],
  ['aqaba', /عقبه|عقبة|aqaba/],
  ['salt', /سلط|(?<![a-z])salt(?![a-z])/],
  ['madaba', /مادبا|madaba/],
  ['karak', /كرك|karak/],
  ['jerash', /جرش|jerash/],
  ['ajloun', /عجلون|ajloun/],
  ['mafraq', /مفرق|mafraq/],
  ['maan', /معان|ma'?an/],
  ['tafilah', /طفيله|طفيلة|tafil/],
];

/** كلمات النص مع فك واو العطف الملتصقة («وطاولات» → «طاولات»). */
function expandConjunctions(t: string): string {
  return t.replace(/(^|\s)و(?=\p{L}{3})(\p{L}+)/gu, '$1و$2 $2');
}

/** المقطع بعد أداة نفي («بدون ديكور»، «ما بدي صوت»، «no decor») حتى أول فاصل. */
function negatedSegments(t: string): string[] {
  const re =
    /(?:بدون|بلا|من غير|مش بدي|ما بدي|ما بدنا|مش بحاجه|ما بحتاج|لا (?:نريد|اريد|بدي)|ما في داعي ل|no|without|skip(?: the)?|don'?t need|do not need|not need)\s+([^،,.;!؟?\n]+)/g;
  const out: string[] = [];
  for (const m of t.matchAll(re)) {
    // «بدون ما أشتري معدات» = تأجير فقط، ليس استثناء بند.
    if (/^(?:ما )?(?:اشتري|نشتري|شراء)/.test(m[1])) continue;
    // نهاية المقطع عند واو عطف تبدأ بنداً جديداً مطلوباً («بدون ديكور وبدي صوت»).
    out.push(m[1].split(/\s+(?:بس|لكن|but|و(?:بدي|بدنا|اريد))\s+/)[0]);
  }
  return out;
}

/** «100 كرسي»، «50 طاولة»: كمية لنوع بعينه (ليست عدد ضيوف). */
function typeQuantities(t: string): Partial<Record<ItemType, number>> {
  const out: Partial<Record<ItemType, number>> = {};
  for (const m of t.matchAll(/(\d{1,5})\s+(\p{L}+(?:\s+\p{L}+)?)/gu)) {
    const types = [...requestedTypes(m[2].split(/\s+/)[0])];
    if (types.length === 1 && !isServiceType(types[0])) out[types[0]] = Number(m[1]);
  }
  return out;
}

function cityOf(t: string): string | undefined {
  return CITIES.find(([, re]) => re.test(t))?.[0];
}

function venueOf(t: string): { venue?: Venue; home?: boolean } {
  const home = /(?<!\p{L})(?:ال|ب|بال|في ال)?(?:بيت|منزل|دار)(?:ي|نا)?(?!\p{L})|(?<![a-z])(?:home|house|backyard)(?![a-z])/u.test(t);
  if (/حديق|جنين|ساحه|خارجي|في الهواء|سطح|روف|outdoor|garden|backyard|yard|rooftop|terrace/.test(t)) return { venue: 'outdoor', home: home || undefined };
  if (/قاعه|صاله|داخلي|مغلق|indoor|inside|ballroom/.test(t)) return { venue: 'indoor', home: home || undefined };
  return home ? { home: true } : {};
}

export interface ExtractOptions {
  /** محادثة ترتيب مناسبة: «حكيتلك 200 دينار» بلا «ميزانية» = ميزانية إجمالية. */
  planning?: boolean;
  /** السؤال الذي ينتظر جوابه: رقم وحده جواب له («30» لسؤال الضيوف). */
  awaiting?: PlanQuestion | null;
}

/** كل الوقائع الصريحة في رسالة واحدة. ما لم يُذكر يبقى undefined. */
export function extractFacts(text: string, today: string, opts: ExtractOptions = {}): SessionFacts {
  // «تخرج30» و«ميزانية200»: نفصل الرقم الملتصق بكلمة عربية حتى تُقرأ الوقائع كلها.
  const raw = latinDigits(text)
    .replace(/([\u0600-\u06FF])(\d)/g, '$1 $2')
    .replace(/(\d)([\u0600-\u06FF])/g, '$1 $2');
  const t = foldText(raw).replace(/(\d),(\d{3})\b/g, '$1$2');
  const f: SessionFacts = {};

  const occasion = detectOccasion(t);
  if (occasion) {
    f.occasion = occasion;
    f.occasionText = text.trim().slice(0, 120);
  }

  // الميزانية: كلمة «ميزانية/budget»، أو في محادثة الترتيب «N دينار» بلا سعر للقطعة.
  let budget = explicitTotalBudget(raw);
  if (budget === null && opts.planning && !mentionsUnitPrice(raw)) {
    const m = t.match(/(\d+(?:\.\d+)?)\s*(?:دينار|دنانير|jod|jd|ليره)/);
    if (m) budget = Number(m[1]);
  }
  if (budget === null && opts.awaiting === 'budget') {
    const m = t.match(/^\D*(\d+(?:\.\d+)?)\D*$/);
    if (m) budget = Number(m[1]);
  }
  if (budget) f.budget = budget;

  // الضيوف: الرقم مع «شخص/ضيف»، أو رقم وحده جواباً على سؤال الضيوف (لا رقم بجانب العملة أو التاريخ).
  let guests = detectGuests(t, true);
  if (guests === null && opts.awaiting === 'guests') {
    const bare = t.replace(/\d+(?:\.\d+)?\s*(?:دينار|دنانير|jod|jd)/g, ' ').replace(/\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?/g, ' ');
    const m = bare.match(/(?<!\d)(\d{1,5})(?!\d)/);
    if (m) guests = Number(m[1]);
    else guests = detectGuests(bare);
  }
  if (guests) f.guests = guests;

  // الأولوية: «budget 900» ليست «اقتصادي».
  const style = detectStyle(t.replace(/(?:my )?budget(?: is| of)?\s*(?:about |around )?\d+(?:\.\d+)?/g, ' '));
  if (style) f.style = style;

  const period = explicitPeriod(raw, today);
  if (period) {
    f.start = period.start;
    f.end = period.end;
  }

  if (rentOnly(raw) || /(?:بدون|من غير) ما (?:ا|ن)شتري|قصدي (?:تاجير|ايجار)|بدي (?:استاجر|اتاجر)|(?:تاجير|ايجار) مش شراء|(?<![a-z])rent(?:al)?(?![a-z]).{0,12}not (?:buy|purchase)/.test(t)) {
    f.offer = 'rent';
  } else if (/قصدي شراء|بدي اشتري|بدنا نشتري|شراء مش (?:تاجير|ايجار)|(?<![a-z])buy(?![a-z]).{0,12}not rent/.test(t)) {
    f.offer = 'sale';
  }

  const city = cityOf(t);
  if (city) f.city = city;
  Object.assign(f, venueOf(t));

  const expanded = expandConjunctions(t);
  const negated = negatedSegments(expanded);
  const exclusions = [...requestedTypes(negated)];
  const positive = negated.reduce((s, seg) => s.replace(seg, ' '), expanded);
  // مقطع ما بعد «حكيتلك» تكرار لما سبق، والبنود فيه مطلوبة أيضاً.
  const needs = [...requestedTypes(positive)].filter((x) => !exclusions.includes(x) && x !== 'headphones' && x !== 'computing');
  if (needs.length) f.needs = needs;
  if (exclusions.length) f.exclusions = exclusions;
  const q = typeQuantities(positive);
  if (Object.keys(q).length) f.quantities = q;

  if (/بس هيك|بدون اضافات|بلا اضافات|لا تقترح|ما بدي اقتراحات|no upsell|nothing else|just (?:that|these)|only (?:that|these)/.test(t)) {
    f.noUpsell = true;
  }
  return f;
}

/**
 * يدمج وقائع رسالة جديدة: الأحدث يتقدّم، وغير المذكور لا يمحو المعروف.
 * بند استُثني لاحقاً يُحذف من المطلوب، وبند طُلب لاحقاً يُحذف من المستثنى.
 */
export function mergeFacts(prev: SessionFacts, next: SessionFacts): SessionFacts {
  const out: SessionFacts = { ...prev };
  for (const [k, v] of Object.entries(next) as [keyof SessionFacts, unknown][]) {
    if (v === undefined || v === null) continue;
    if (k === 'needs' || k === 'exclusions' || k === 'quantities' || k === 'skipped') continue;
    (out as Record<string, unknown>)[k] = v;
  }
  if (next.style) out.styleImplied = false;
  if (next.start && !next.end) out.end = next.start;
  const excl = new Set([...(prev.exclusions ?? []).filter((x) => !(next.needs ?? []).includes(x)), ...(next.exclusions ?? [])]);
  const needs = [...new Set([...(prev.needs ?? []), ...(next.needs ?? [])])].filter((x) => !excl.has(x));
  out.needs = needs.length ? needs : undefined;
  out.exclusions = excl.size ? [...excl] : undefined;
  if (prev.quantities || next.quantities) out.quantities = { ...prev.quantities, ...next.quantities };
  if (prev.skipped || next.skipped) out.skipped = [...new Set([...(prev.skipped ?? []), ...(next.skipped ?? [])])];
  return out;
}

/** هل أضافت الرسالة أي واقعة؟ (جواب على سؤال آخر غير المطروح لا يُخرج العميل من الترتيب.) */
export function hasFacts(f: SessionFacts): boolean {
  return Object.values(f).some((v) => v !== undefined);
}

/** «تخطّي»، «مش مهم»، «بعدين»: يتخطّى السؤال الحالي فلا يُعاد. */
export function isSkip(text: string): boolean {
  return /^(تخطي|تخطى|skip|مش مهم|مو مهم|بعدين|مش عارف|ما بعرف|مش متاكد|later|not sure|doesn'?t matter|whatever|لا يهم)[\s.!؟?،,]*$/u.test(foldText(text.trim()));
}

/** ميزانية صغيرة لكل ضيف تعني «أفضل قيمة» دون سؤال عن الأولوية. */
export function withImpliedStyle(f: SessionFacts): SessionFacts {
  if (f.style || !f.budget) return f;
  const perGuest = f.guests ? f.budget / f.guests : null;
  return perGuest !== null && perGuest <= 25 ? { ...f, style: 'economy', styleImplied: true } : f;
}

/**
 * السؤال التالي المفيد فقط، أو null إن اكتمل ما يغيّر التوصية. لا يُسأل ما ذُكر أو تُخطّي.
 * الأولوية لا تُسأل إن ذُكرت ميزانية؛ والتاريخ يُسأل للتأجير فقط (يغيّر السعر والتوفر).
 * التاريخ والميزانية الناقصان معاً يُسألان في سؤال واحد.
 */
export function nextQuestions(f: SessionFacts): PlanQuestion[] {
  const skipped = new Set(f.skipped ?? []);
  const need = (q: PlanQuestion, missing: boolean) => missing && !skipped.has(q);
  if (need('occasion', !f.occasion && !f.needs?.length)) return ['occasion'];
  if (need('guests', !f.guests && !Object.keys(f.quantities ?? {}).length)) return ['guests'];
  const qs: PlanQuestion[] = [];
  if (need('date', !f.start && f.offer !== 'sale')) qs.push('date');
  if (need('budget', !f.budget)) qs.push('budget');
  if (qs.length) return qs;
  if (need('style', !f.style && !f.budget)) return ['style'];
  return [];
}

/** المطلوب فعلاً: ما ذكره العميل، وإلا ما تحتاجه المناسبة عادةً؛ بلا المستثنى. */
export function plannedNeeds(f: SessionFacts, defaults: string[][]): string[][] {
  const excl = new Set(f.exclusions ?? []);
  const asked = (f.needs ?? []).filter((x) => !isServiceType(x));
  if (asked.length) return asked.map((x) => TYPE_WORDS[x] ?? [x]);
  return defaults.filter((words) => ![...requestedTypes(words)].some((x) => excl.has(x)));
}

/** خدمات طلبها العميل صراحةً (مصور، ضيافة...). */
export function requestedServices(f: SessionFacts): ItemType[] {
  return (f.needs ?? []).filter((x) => isServiceType(x));
}

/** كلمات بحث لكل نوع (عربي + إنجليزي) لبناء القائمة. */
export const TYPE_WORDS: Partial<Record<ItemType, string[]>> = {
  chair: ['chair', 'كرسي'],
  table: ['table', 'طاولة'],
  sound: ['sound', 'speaker', 'صوت', 'سماعات'],
  lighting: ['lighting', 'إضاءة'],
  tent: ['tent', 'خيمة'],
  stage: ['stage', 'منصة'],
  decor: ['decor', 'زينة'],
  backdrop: ['backdrop', 'خلفية'],
  screen: ['screen', 'projector', 'شاشة'],
  climate: ['heater', 'fan', 'تدفئة', 'مروحة'],
  tableware: ['plates', 'صحون'],
  linen: ['tablecloth', 'مفرش'],
  photography: ['photographer', 'مصور', 'تصوير'],
  catering: ['catering', 'ضيافة'],
  music: ['dj', 'فرقة'],
  venue: ['venue', 'قاعة'],
};

// ===== المتابعة على آخر عرض =====

export type FollowUp =
  | { kind: 'pick'; index: number }
  | { kind: 'cheapest' }
  | { kind: 'best' }
  | { kind: 'quantity'; n: number }
  | { kind: 'mode'; mode: 'rent' | 'buy' }
  | { kind: 'variant'; words: string[] }
  | { kind: 'objection' }
  | { kind: 'discount' }
  | { kind: 'compare' };

const ORDINALS: [RegExp, number][] = [
  [/(?<!\p{L})(?:ال)?(?:اول|اولاني|first|1st)(?!\p{L})/u, 0],
  [/(?<!\p{L})(?:ال)?(?:ثاني|تاني|ثانيه|second|2nd)(?!\p{L})/u, 1],
  [/(?<!\p{L})(?:ال)?(?:ثالث|تالت|third|3rd)(?!\p{L})/u, 2],
  [/(?<!\p{L})(?:ال)?(?:رابع|fourth|4th)(?!\p{L})/u, 3],
  [/(?<!\p{L})(?:ال)?(?:خامس|fifth|5th)(?!\p{L})/u, 4],
  [/(?<!\p{L})(?:الاخير|اخر واحد|last one|the last)(?!\p{L})/u, -1],
];

const NUMBER_WORDS: [RegExp, number][] = [
  [/عشرين|twenty/, 20],
  [/ثلاثين|تلاتين|thirty/, 30],
  [/اربعين|forty/, 40],
  [/خمسين|fifty/, 50],
  [/ستين|sixty/, 60],
  [/سبعين|seventy/, 70],
  [/ثمانين|تمانين|eighty/, 80],
  [/تسعين|ninety/, 90],
  [/ميتين|مئتين|two hundred/, 200],
  [/(?<!\p{L})(?:ميه|مئه|مايه|hundred)(?!\p{L})/u, 100],
];

const COLORS =
  /(?<!\p{L})(?:ابيض|بيضا|بيضاء|اسود|سودا|سوداء|ذهبي|فضي|احمر|ازرق|اخضر|اصفر|بني|رمادي|زهري|وردي|بيج|شفاف|خشبي|معدني|white|black|gold(?:en)?|silver|red|blue|green|yellow|brown|gr[ae]y|pink|beige|clear|transparent|wooden|metal)(?!\p{L})/gu;

/**
 * رسالة قصيرة تشير لآخر عرض: «الثاني»، «الأرخص»، «خليهم خمسين»، «قصدي تأجير»،
 * «نفسه بس أبيض»، «غالي»، «في خصم؟»، «قارن». null إن كانت طلباً جديداً.
 */
export function detectFollowUp(text: string): FollowUp | null {
  const t = foldText(latinDigits(text)).replace(/[؟?!.،,]+/g, ' ').trim();
  const words = t.split(/\s+/).filter(Boolean);
  if (!words.length || words.length > 9) return null;
  if (/خصم|تخفيض|تنزيل|عرض خاص|كوبون|discount|coupon|promo|deal/.test(t)) return { kind: 'discount' };
  if (/غالي|غاليه|كثير عليي|سعره عالي|فوق ميزانيت|اغلى من|ما معي|too expensive|expensive|pricey|over (?:my )?budget|can'?t afford|cheaper option|في ارخص|اشي ارخص|ارخص شوي|بدي ارخص/.test(t)) {
    return { kind: 'objection' };
  }
  if (/قارن|شو الفرق|ما الفرق|الفرق بين|compare|difference|vs\b|versus/.test(t)) return { kind: 'compare' };
  if (/(?<!\p{L})(?:الارخص|ارخص واحد|اقل سعر|the cheapest|cheapest)(?!\p{L})/u.test(t)) return { kind: 'cheapest' };
  if (/(?<!\p{L})(?:الافضل|احسن واحد|الاحسن|اعلى تقييم|the best|best one|top rated)(?!\p{L})/u.test(t)) return { kind: 'best' };
  if (/قصدي (?:تاجير|ايجار)|(?:تاجير|ايجار) مش شراء|بدي (?:تاجير|ايجار)|i meant rent|rent instead|rent not buy/.test(t)) return { kind: 'mode', mode: 'rent' };
  if (/قصدي شراء|شراء مش (?:تاجير|ايجار)|i meant buy|buy instead|buy not rent/.test(t)) return { kind: 'mode', mode: 'buy' };
  const colors = [...t.matchAll(COLORS)].map((m) => m[0]);
  if (colors.length && /نفسه|نفس|زيه|مثله|بس|بدل|بلون|لون|same|but|in |instead|colou?r/.test(t)) {
    return { kind: 'variant', words: colors };
  }
  const changeQty = /(?<!\p{L})(?:خلي|خليهم|خليها|خليه|خلي العدد|بدل|غير|زيد|نقص|عدد|make it|change (?:it )?to|instead of|i need)(?!\p{L})/u.test(t);
  const num = t.match(/(?<!\d)(\d{1,4})(?!\d)/)?.[1];
  const n = num ? Number(num) : NUMBER_WORDS.find(([re]) => re.test(t))?.[1];
  if (n && changeQty && words.length <= 6) return { kind: 'quantity', n };
  for (const [re, i] of ORDINALS) {
    if (re.test(t) && words.length <= 5) return { kind: 'pick', index: i };
  }
  return null;
}

/** شكوى، تأخير، استرجاع، طلب لم يصل: دعم، لا بيع. */
export function isSupportIssue(text: string): boolean {
  const t = foldText(text);
  return /شكوى|اشتكي|مشكله|متاخر|تاخر|ما وصل|ما اجا|لسا ما|مكسور|خربان|تالف|استرجاع|استرداد|ارجاع|رجعولي|فلوسي|الغاء (?:الطلب|طلبي|الحجز)|بدي الغي طلب|سيء|زعلان|complain|complaint|late|delay|didn'?t arrive|not arrived|broken|damaged|refund|return my|cancel my order|where is my order|وين طلبي/.test(t);
}

/** «إلغاء»، «خلص»، «وقف»، «بلاش»: يلغي العملية المعلّقة في المحادثة (لا حجزاً حقيقياً). */
export function isCancelOp(text: string): boolean {
  return /^(الغاء|الغي|خلص|خلاص|وقف|بلاش|انسى|انسا|cancel|stop|never ?mind|forget it)(\s|$)/.test(
    foldText(text).replace(/[!.،,؟?]+/g, ' ').trim(),
  );
}

/** «مرحبا، بدي…»: تحية في أول رسالة فيها طلب. يُرحَّب بها دون إسقاط الطلب. */
export function leadingGreeting(text: string): boolean {
  const t = foldText(text);
  return /^(مرحبا|مرحبتين|اهلا|اهلين|هلا|السلام عليكم|صباح الخير|مساء الخير|hi|hello|hey|good (?:morning|evening|afternoon))(?!\p{L})/u.test(t)
    && t.replace(/^\S+(?:\s+\S+)?/, '').trim().split(/\s+/).length >= 3;
}

/** المدينة كمفتاح ترجمة. */
export function cityKey(f: SessionFacts): string | null {
  return f.city ? `cities.${f.city}` : null;
}
