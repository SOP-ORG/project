import { foldText } from './text.utils';

/**
 * نوع البند (كرسي، طاولة، صوت…) يُستنتج من الاسم بقاموس ثابت، ويُستعمل حاجزاً قبل أي ترتيب:
 * طلب «كرسي ذهبي» لا يقبل «طاولة ذهبية» لأن الصفة تطابق، وطلب «صوت للحفل» لا يقبل سماعات
 * رأس، وطلب «مصوّر» لا يقبل خلفية تصوير. هذا مشترك بين الدردشة وكل أدوات الذكاء الاصطناعي.
 */
export type ItemType =
  | 'chair'
  | 'table'
  | 'sound'
  | 'headphones'
  | 'lighting'
  | 'tent'
  | 'stage'
  | 'decor'
  | 'backdrop'
  | 'screen'
  | 'climate'
  | 'tableware'
  | 'linen'
  | 'computing'
  | 'photography'
  | 'catering'
  | 'music'
  | 'venue';

interface TypeDef {
  /** بدايات كلمات بعد foldText (العربية بلا «ال»). */
  stems: string[];
  /** خدمة يقدّمها شخص أو مزوّد، لا معدات: لا يحلّ محلها منتج. */
  service?: boolean;
  /** لا يُقترح لتجهيز فعالية إلا إذا طُلب صراحةً (أجهزة شخصية ومكتبية). */
  personal?: boolean;
}

const TYPES: Record<ItemType, TypeDef> = {
  chair: { stems: ['كرسي', 'كراسي', 'مقعد', 'مقاعد', 'chair', 'seat', 'stool', 'bench'] },
  table: { stems: ['طاول', 'سفره', 'table', 'desk'] },
  sound: {
    stems: ['صوت', 'صوتي', 'سماعه', 'سماعات', 'مكبر', 'ميكروفون', 'مايك', 'مكسر', 'speaker', 'sound', 'audio', 'microphone', 'mic', 'amplifier', 'subwoofer'],
  },
  headphones: { stems: ['headphone', 'earphone', 'earbud', 'headset'], personal: true },
  lighting: { stems: ['اضاء', 'انار', 'اضواء', 'ضوء', 'لمبه', 'لمبات', 'كشاف', 'ثريا', 'light', 'lamp', 'spotlight', 'chandelier'] },
  tent: { stems: ['خيمه', 'خيم', 'مظله', 'مظلات', 'tent', 'marquee', 'canopy', 'gazebo'] },
  stage: { stems: ['منصه', 'مسرح', 'كوشه', 'stage', 'platform', 'podium'] },
  decor: { stems: ['ديكور', 'زينه', 'زينات', 'بالون', 'ورد', 'زهور', 'شموع', 'شمعه', 'decor', 'decoration', 'balloon', 'flower', 'centerpiece', 'candle'] },
  backdrop: { stems: ['خلفيه', 'backdrop', 'photo wall', 'photobooth'] },
  screen: { stems: ['شاشه', 'شاشات', 'بروجكتر', 'بروجيكتور', 'جهاز عرض', 'screen', 'display', 'projector', 'tv'] },
  climate: { stems: ['مكيف', 'تكييف', 'تبريد', 'مروحه', 'مراوح', 'دفايه', 'تدفئه', 'heater', 'cooler', 'fan', 'air conditioner', 'ac unit'] },
  tableware: { stems: ['صحون', 'صحن', 'اطباق', 'كاسات', 'كاس', 'اكواب', 'ملاعق', 'plate', 'cup', 'glass', 'cutlery', 'tableware'] },
  linen: { stems: ['مفرش', 'مفارش', 'شراشف', 'غطاء كرسي', 'tablecloth', 'linen', 'chair cover'] },
  computing: {
    stems: ['لابتوب', 'كمبيوتر', 'حاسوب', 'حاسب', 'ماوس', 'فاره', 'كيبورد', 'لوحه مفاتيح', 'laptop', 'computer', 'mouse', 'keyboard', 'tablet', 'мышь', 'мыши', 'ноутбук', 'клавиатур'],
    personal: true,
  },
  photography: { stems: ['مصور', 'تصوير', 'فوتوغراف', 'فيديوغراف', 'photographer', 'photography', 'videographer', 'videography'], service: true },
  catering: { stems: ['تموين', 'ضيافه', 'بوفيه', 'طعام', 'كيترينج', 'catering', 'buffet', 'food'], service: true },
  music: { stems: ['دي جي', 'فرقه', 'مطرب', 'عازف', 'dj', 'band', 'singer', 'musician'], service: true },
  venue: { stems: ['قاعه', 'قاعات', 'صاله', 'venue', 'hall', 'ballroom'], service: true },
};

const ORDER = Object.keys(TYPES) as ItemType[];

/** كلمات النص بعد foldText، بلا «ال» وحروف الجر الملتصقة بها. */
function wordsOf(text: string): string[] {
  return foldText(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map((w) => w.replace(/^(?:و|ب|ل|ف|ك)?ال(?=\p{L}{2})/u, ''));
}

/** مواضع كل نوع في النص (فهرس الكلمة)، والعبارات متعددة الكلمات تُطابق كما هي. */
function hits(text: string): { type: ItemType; at: number; len: number }[] {
  const words = wordsOf(text);
  const joined = words.join(' ');
  const out: { type: ItemType; at: number; len: number }[] = [];
  for (const type of ORDER) {
    for (const stem of TYPES[type].stems) {
      if (stem.includes(' ')) {
        const i = joined.indexOf(stem);
        if (i >= 0) out.push({ type, at: joined.slice(0, i).split(' ').length - 1, len: stem.length });
        continue;
      }
      // الكلمات القصيرة (tv, mic, fan, ورد) تُطابق كاملة لا كبداية: «fan» ليست «fancy» و«ورد» ليست «وردي».
      const exact = stem.length <= 3;
      words.forEach((w, i) => {
        if (exact ? w === stem || w === `${stem}s` : w.startsWith(stem)) out.push({ type, at: i, len: stem.length });
        // كلمة تخلط العربية باللاتينية («لaptop» في الكتالوج): الجزء اللاتيني آخر الكلمة المعروفة.
        const latin = /[\u0600-\u06FF]/.test(w) ? w.replace(/[^a-z]/g, '') : '';
        if (latin.length >= 4 && stem.length >= 5 && /^[a-z]+$/.test(stem) && stem.endsWith(latin)) {
          out.push({ type, at: i, len: stem.length });
        }
      });
    }
  }
  return out;
}

/** كل الأنواع المذكورة في نص أو كلمات طلب (ما يريده العميل). */
export function requestedTypes(words: string | string[]): Set<ItemType> {
  const text = Array.isArray(words) ? words.join(' | ') : words;
  const found = new Set(hits(text).map((h) => h.type));
  // «سماعات رأس» / headphones: نوع شخصي، لا صوت فعالية.
  if (isHeadphones(text)) {
    found.delete('sound');
    found.add('headphones');
  }
  return found;
}

function isHeadphones(text: string): boolean {
  const t = foldText(text);
  return /headphone|earphone|earbud|headset|over-ear|سماع(?:ه|ات) (?:ال)?راس/.test(t);
}

/**
 * نوع منتج أو خدمة من اسمها (ثم كلماتها المفتاحية إن لم يحسم الاسم): الاسم العربي يبدأ
 * بالاسم الأساسي («إضاءة مسرح» = إضاءة)، والإنجليزي ينتهي به («Stage lighting» = إضاءة).
 */
export function itemTypeOf(name: string, keywords: string[] = []): ItemType | null {
  if (isHeadphones(name)) return 'headphones';
  const fromName = headType(name);
  if (fromName) return fromName;
  if (isHeadphones(keywords.join(' '))) return 'headphones';
  for (const k of keywords) {
    const t = headType(k);
    if (t) return t;
  }
  return null;
}

function headType(text: string): ItemType | null {
  const h = hits(text);
  if (!h.length) return null;
  const arabicHead = /^[\s\d\p{P}]*[؀-ۿ]/u.test(text);
  // نفس الكلمة بأكثر من نوع (tablecloth / table): الأطول أدق.
  h.sort((a, b) => (arabicHead ? a.at - b.at : b.at - a.at) || b.len - a.len);
  return h[0].type;
}

export function isServiceType(t: ItemType | null): boolean {
  return !!t && !!TYPES[t].service;
}

export function isPersonalType(t: ItemType | null): boolean {
  return !!t && !!TYPES[t].personal;
}

/**
 * هل يناسب بندٌ نوعُه itemType طلباً أنواعه wanted؟
 * - الطلب يذكر أنواعاً: يجب أن يكون نوع البند منها (والمجهول يُرفض إن وُجد بديل معروف النوع).
 * - الطلب بلا نوع (مثلاً «ديكور بسيط» بلا كلمة نوع معروفة): يُرفض فقط ما هو جهاز شخصي.
 */
export function typeFits(itemType: ItemType | null, wanted: Set<ItemType>): boolean | 'unknown' {
  if (!wanted.size) return !isPersonalType(itemType);
  if (!itemType) return 'unknown';
  return wanted.has(itemType);
}

/** الأنواع المطلوبة التي هي خدمات أشخاص فقط (مصوّر، تموين…): لا يحلّ منتج محلها. */
export function onlyServiceTypes(wanted: Set<ItemType>): boolean {
  return wanted.size > 0 && [...wanted].every((t) => TYPES[t].service);
}
