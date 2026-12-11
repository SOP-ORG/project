/** رسائل الدردشة العامة التي يرد عليها المساعد مباشرة بلا بحث. */
export type SmallTalk = 'greeting' | 'howAreYou' | 'thanks' | 'bye';

const PATTERNS: [SmallTalk, RegExp][] = [
  [
    'howAreYou',
    /^(كيفك|كيف حالك|كيف الحال|شلونك|شو اخبارك|شو أخبارك|كيفكم|how are you|how r u|how's it going|hows it going)$/,
  ],
  [
    'thanks',
    /^(شكرا|شكراً|شكرا لك|شكرا جزيلا|يسلمو|يسلموا|مشكور|يعطيك العافية|thanks|thank you|thx|ty|thanks a lot|many thanks)$/,
  ],
  [
    'bye',
    /^(مع السلامة|باي|الى اللقاء|إلى اللقاء|سلام|bye|goodbye|good bye|see you|see ya)$/,
  ],
  [
    'greeting',
    /^(مرحبا|مرحباً|مرحبتين|اهلا|أهلا|اهلاً|أهلاً|اهلين|أهلين|هلا|هلا والله|هاي|السلام عليكم|سلام عليكم|صباح الخير|مساء الخير|صباحو|hi|hello|hey|hiya|yo|good morning|good evening|good afternoon|greetings|salam)$/,
  ],
];

/**
 * يتعرّف على التحية والشكر والوداع في رسالة قصيرة، فيرد المساعد فوراً دون نموذج.
 * «مرحبا، كيفك؟» = كيف حالك (يُختار الأقوى). رسالة فيها طلب فعلي لا تُعدّ دردشة.
 */
export function detectSmallTalk(text: string): SmallTalk | null {
  const parts = text
    .toLowerCase()
    .replace(/[ً-ْ]/g, '')
    .split(/[،,.!؟?\n]+|\s+و(?=\s)|\s+and\s+/)
    .map((p) => p.replace(/\s+/g, ' ').replace(/[^\p{L}\p{N}' ]/gu, '').trim())
    .filter(Boolean);
  if (!parts.length || parts.length > 3) return null;
  let found: SmallTalk | null = null;
  for (const part of parts) {
    const hit = PATTERNS.find(([, re]) => re.test(part))?.[0];
    if (!hit) return null;
    // كيف حالك أقوى من مرحبا، والشكر أقوى من التحية
    if (!found || PATTERNS.findIndex(([k]) => k === hit) < PATTERNS.findIndex(([k]) => k === found))
      found = hit;
  }
  return found;
}

/** أزرار الإجراءات السريعة تحت رد المساعد. */
export type QuickActionId = 'party' | 'rent' | 'track' | 'pay' | 'tools' | 'cart';

export interface QuickAction {
  id: QuickActionId;
  icon: string;
  /** صفحة يفتحها الزر؛ بدونها يُرسَل نص ai.assistant.quick.<id>.prompt كرسالة بلغة الرد. */
  link?: string;
}

const ACTION_ICONS: Record<QuickActionId, string> = {
  party: 'celebration',
  rent: 'chair',
  track: 'local_shipping',
  pay: 'payments',
  tools: 'auto_awesome',
  cart: 'shopping_cart',
};

/** الإجراءات المناسبة لنوع الرد. أدوات الذكاء الاصطناعي للعميل المسجّل فقط. */
export function quickActionIds(kind: SmallTalk | 'welcome', customer: boolean): QuickActionId[] {
  if (kind === 'bye') return [];
  const ids: QuickActionId[] = ['party', 'rent', 'track', 'pay'];
  if (customer) ids.push('tools');
  return ids;
}

export function buildQuickActions(ids: QuickActionId[]): QuickAction[] {
  return ids.map((id) => ({
    id,
    icon: ACTION_ICONS[id],
    ...(id === 'tools' ? { link: '/ai' } : id === 'cart' ? { link: '/cart' } : {}),
  }));
}
