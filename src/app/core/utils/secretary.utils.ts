import { foldText } from './text.utils';

/** أرقام الموجز: كلها محسوبة من بيانات الحساب، لا من النموذج. */
export interface BriefingData {
  role: 'Company' | 'ServiceProvider' | 'Admin';
  name: string;
  hour: number;
  /** طلبات تنتظر قرار المالك. */
  pending: number;
  /** طلبات جارية (مؤكدة/مدفوعة/قيد التنفيذ). */
  active: number;
  /** طلبات عروض أسعار مفتوحة لم يقدّم عليها بعد. */
  openRfqs?: number;
  /** حسابات أعمال تنتظر الموافقة (للأدمن). */
  pendingBusinesses?: number;
  /** نقص طلبه العملاء ولم يجدوه (للأدمن). */
  missing?: string[];
  unread: number;
  /** عمر أقدم طلب ينتظر القرار بالأيام (للتنبيه إلى ما تأخر). */
  oldestPendingDays?: number;
  /** طلبات/حجوزات تبدأ اليوم أو غداً، وتأجيرات ينتهي موعد إرجاعها اليوم أو غداً. */
  startsSoon?: number;
  endsSoon?: number;
  /** الأرقام في آخر موجز، للمقارنة «منذ آخر مرة». */
  previous?: { pending: number; at: string } | null;
}

export interface BriefingLine {
  key: string;
  params?: Record<string, unknown>;
  link?: string;
  /** urgent: يحتاج قراراً أو تحرّكاً اليوم. info: للعلم. */
  tone: 'urgent' | 'info' | 'plain';
  icon: string;
}

export type PluralCategory = 'zero' | 'one' | 'two' | 'few' | 'many' | 'other';

/** فئة الجمع في اللغة (العربية: مفرد، مثنى، قلة 3-10، كثرة 11-99). */
export function pluralCategory(n: number, lang: 'ar' | 'en'): PluralCategory {
  return new Intl.PluralRules(lang === 'ar' ? 'ar' : 'en').select(n) as PluralCategory;
}

/**
 * مفتاح الترجمة المجموعة لسطر الموجز، مثل secretary.plural.pending.two.
 * بدونه كانت الجملة تقول «1 طلبات»: العربية تحتاج صيغاً مختلفة للمفرد والمثنى والقلة والكثرة.
 */
export function pluralKey(key: string, n: number, lang: 'ar' | 'en'): string {
  return `secretary.plural.${key.replace(/^secretary\./, '')}.${pluralCategory(n, lang)}`;
}

/** سطور الموجز بالترتيب: تحية، ما تغيّر، الأهم أولاً (المتأخر والمستعجل)، ثم الباقي، ثم الخاتمة. */
export function buildBriefing(d: BriefingData): BriefingLine[] {
  const base = d.role === 'Admin' ? '/admin' : d.role === 'Company' ? '/company' : '/provider';
  const ordersLink =
    d.role === 'Admin' ? '/admin/orders' : d.role === 'Company' ? '/company/orders' : '/provider/bookings';
  const lines: BriefingLine[] = [
    {
      key: `secretary.greet.${d.hour < 12 ? 'morning' : d.hour < 18 ? 'afternoon' : 'evening'}`,
      params: { name: d.name },
      tone: 'plain',
      icon: d.hour < 12 ? 'wb_sunny' : d.hour < 18 ? 'waving_hand' : 'nights_stay',
    },
  ];
  if (d.previous) {
    const diff = d.pending - d.previous.pending;
    lines.push(
      diff > 0
        ? { key: 'secretary.sinceMore', params: { n: diff }, tone: 'info', icon: 'update' }
        : { key: 'secretary.sinceSame', tone: 'plain', icon: 'update' },
    );
  }
  let work = 0;
  if (d.pending) {
    work++;
    lines.push({ key: 'secretary.pending', params: { n: d.pending }, link: ordersLink, tone: 'urgent', icon: 'pending_actions' });
    if ((d.oldestPendingDays ?? 0) >= 1)
      lines.push({ key: 'secretary.oldest', params: { n: d.oldestPendingDays }, tone: 'urgent', icon: 'hourglass_top' });
  }
  if (d.startsSoon) {
    work++;
    lines.push({ key: 'secretary.startsSoon', params: { n: d.startsSoon }, link: ordersLink, tone: 'urgent', icon: 'event_upcoming' });
  }
  if (d.endsSoon) lines.push({ key: 'secretary.endsSoon', params: { n: d.endsSoon }, link: ordersLink, tone: 'info', icon: 'assignment_return' });
  if (d.openRfqs) {
    work++;
    lines.push({ key: 'secretary.rfqs', params: { n: d.openRfqs }, link: `${base}/rfqs`, tone: 'info', icon: 'request_quote' });
  }
  if (d.pendingBusinesses) {
    work++;
    lines.push({ key: 'secretary.businesses', params: { n: d.pendingBusinesses }, link: '/admin/businesses', tone: 'urgent', icon: 'storefront' });
  }
  if (d.missing?.length) {
    work++;
    lines.push({
      key: 'secretary.missing',
      params: { n: d.missing.length, items: d.missing.slice(0, 3).join('، ') },
      link: '/admin/products',
      tone: 'info',
      icon: 'search_off',
    });
  }
  if (d.active) lines.push({ key: 'secretary.active', params: { n: d.active }, tone: 'plain', icon: 'local_shipping' });
  if (d.unread) lines.push({ key: 'secretary.unread', params: { n: d.unread }, tone: 'plain', icon: 'notifications' });
  lines.push({ key: work ? 'secretary.outroWork' : 'secretary.outroFree', tone: 'plain', icon: work ? 'support_agent' : 'check_circle' });
  return lines;
}

/** عدد الأمور التي تنتظر السكرتيرة قراراً أو تحرّكاً (شارة الأيقونة). */
export function attentionCount(d: Pick<BriefingData, 'pending' | 'openRfqs' | 'pendingBusinesses' | 'missing' | 'startsSoon'>): number {
  return d.pending + (d.openRfqs ?? 0) + (d.pendingBusinesses ?? 0) + (d.missing?.length ? 1 : 0) + (d.startsSoon ?? 0);
}

export type SecretaryCommand =
  | { kind: 'brief' }
  | { kind: 'stop' }
  | { kind: 'thanks' }
  | { kind: 'hello' }
  | { kind: 'help' }
  | { kind: 'go'; path: string };

/** أمر صوتي/مكتوب → موجز، إيقاف، شكر، تحية، مساعدة، أو رابط من القائمة الجانبية. */
export function matchCommand(
  text: string,
  links: { path: string; label: string; aliases?: string }[],
): SecretaryCommand | null {
  const t = foldText(text);
  if (/(موجز|ملخص|شو عندي|ايش عندي|شو في|brief|summary|what.?s new|what is new|update me|what do i have)/.test(t)) {
    return { kind: 'brief' };
  }
  if (/^(اسكتي|اسكت|وقف|وقفي|كفايه|بس كفايه|توقف|توقفي|stop|quiet|enough|be quiet)(\s|$)/.test(t)) return { kind: 'stop' };
  if (/(شكرا|يسلمو|يعطيك العافيه|thank|thanks)/.test(t)) return { kind: 'thanks' };
  if (/(شو بتقدري|شو بتعملي|ساعديني|مساعده|ايش تقدري|what can you do|\bhelp\b)/.test(t)) return { kind: 'help' };
  let best: { path: string; score: number } | null = null;
  for (const l of links) {
    const label = foldText(l.label);
    if (!label) continue;
    const words = label.split(/\s+/).filter((w) => w.length > 2);
    const alias = foldText(l.aliases ?? '').split(/\s+/).filter((w) => w.length > 2);
    const hits = t.includes(label)
      ? 100
      : Math.max(words.filter((w) => t.includes(w)).length, alias.filter((w) => t.includes(w)).length);
    if (hits && (!best || hits > best.score)) best = { path: l.path, score: hits };
  }
  if (best) return { kind: 'go', path: best.path };
  if (/^(مرحبا|اهلا|هلا|السلام عليكم|صباح الخير|مساء الخير|hi|hello|hey|good (morning|evening|afternoon))(\s|$)/.test(t)) return { kind: 'hello' };
  return null;
}

const EMOJI = /[\p{Extended_Pictographic}\u200d\uFE0F]/gu;

/** النص كما يُنطق: بلا رموز تعبيرية (تُقرأ كأسماء) ولا علامات تنسيق. */
export function spokenText(text: string): string {
  return text.replace(EMOJI, '').replace(/[•#*›]/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * يقسم نصاً إلى جمل بلغة كل جملة، لأن اسم نشاط عربي داخل جملة إنجليزية (أو العكس) يُقرأ بصوت
 * اللغة الخطأ فيتشوّه. الجملة التي يغلب عليها العربي تُقرأ بصوت عربي، والباقي بصوت اللغة المطلوبة.
 */
export function speechParts(text: string, lang: 'ar' | 'en'): { text: string; lang: 'ar' | 'en' }[] {
  return spokenText(text)
    .split(/(?<=[.!؟?،:])\s+/)
    .map((s) => s.trim())
    .filter((s) => /[\p{L}\p{N}]/u.test(s))
    .map((s) => {
      const ar = (s.match(/[\u0600-\u06FF]/g) ?? []).length;
      const latin = (s.match(/[A-Za-z]/g) ?? []).length;
      const sentenceLang = ar > latin ? ('ar' as const) : latin > ar ? ('en' as const) : lang;
      return { text: readAloud(s, sentenceLang), lang: sentenceLang };
    });
}

/**
 * ما لا يُنطق جيداً كما هو: «JOD 4,522» و«35%» والفواصل الرمزية. نحوّلها لكلام يُنطق بلغة الجملة
 * (دينار، بالمئة)، فلا يقرأ الصوت «جي أو دي» ولا يتجاوز الرمز.
 */
export function readAloud(text: string, lang: 'ar' | 'en'): string {
  const ar = lang === 'ar';
  const dinar = ar ? 'دينار' : 'dinars';
  const comma = ar ? '، ' : ', ';
  return text
    .replace(/\b(?:JOD|JD)\s*(\d[\d,.]*)/gi, `$1 ${dinar}`)
    .replace(/(\d[\d,.]*)\s*(?:JOD|JD|د\.[أا])/gi, `$1 ${dinar}`)
    .replace(/(\d)\s*%/g, ar ? '$1 بالمئة' : '$1 percent')
    .replace(/\s+[·•|—–]\s+/g, comma)
    .replace(/\s+-\s+/g, comma)
    .replace(/\s+/g, ' ')
    .trim();
}

export interface TimedRequest {
  status: string;
  createdAt?: string;
  startDate?: string;
  endDate?: string;
  /** تاريخ الحجز (للخدمات). */
  date?: string;
}

const DAY = 86_400_000;

function midnight(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

function daysFromToday(iso: string | undefined, now: Date): number | null {
  if (!iso) return null;
  const t = Date.parse(iso.length <= 10 ? `${iso}T00:00:00` : iso);
  return Number.isFinite(t) ? Math.round((midnight(new Date(t)) - midnight(now)) / DAY) : null;
}

/** ما تأخر وما اقترب موعده: أقدم طلب منتظر بالأيام، وما يبدأ أو يجب إرجاعه اليوم أو غداً. */
export function requestTiming(
  requests: TimedRequest[],
  now = new Date(),
): { oldestPendingDays: number; startsSoon: number; endsSoon: number } {
  let oldest = 0;
  let starts = 0;
  let ends = 0;
  for (const r of requests) {
    if (r.status === 'Pending') {
      const age = daysFromToday(r.createdAt, now);
      if (age !== null) oldest = Math.max(oldest, -age);
    }
    if (r.status === 'Confirmed' || r.status === 'AwaitingPayment') {
      const start = daysFromToday(r.startDate ?? r.date, now);
      if (start === 0 || start === 1) starts++;
    }
    if (r.status === 'Confirmed' || r.status === 'Delivered') {
      const end = daysFromToday(r.endDate, now);
      if (end === 0 || end === 1) ends++;
    }
  }
  return { oldestPendingDays: oldest, startsSoon: starts, endsSoon: ends };
}

/** «نعم/لا» على سؤال تأكيد: عربي وإنجليزي. */
export function matchConfirm(text: string): 'yes' | 'no' | null {
  const t = foldText(text).replace(/[.!؟?]/g, '').trim();
  if (/^(نعم|ايوه|ايوا|اي|اكيد|تمام|موافق|موافقه|اوك|اوكي|طبعا|نفذ|نفذي|احذف|yes|yeah|yep|sure|ok|okay|confirm|do it|go ahead)(\s|$)/.test(t)) return 'yes';
  if (/^(لا|لأ|الغ[يىا]|الغاء|ما بدي|بلاش|لا تنفذ|اوقف|no|nope|cancel|stop|never mind|dont)(\s|$)/.test(t)) return 'no';
  return null;
}

export interface NamedItem {
  id: string;
  name: string;
}

/**
 * أقرب عنصر باسم قاله المستخدم («احذف الكرسي الذهبي»): كل كلمة من كلامه تطابق جزءاً من الاسم
 * (بلا «ال» وبلا تشكيل). إن تعادل أكثر من عنصر في أعلى درجة نعيدها كلها ليُطلب التوضيح.
 */
export function bestMatches<T extends NamedItem>(query: string, items: T[]): T[] {
  const words = foldText(query)
    .split(/\s+/)
    .map((w) => w.replace(/^ال/, ''))
    .filter((w) => w.length > 1);
  if (!words.length) return [];
  let top = 0;
  const scored = items.map((item) => {
    const name = foldText(item.name).replace(/(^|\s)ال/g, '$1');
    const score = words.filter((w) => name.includes(w)).length;
    top = Math.max(top, score);
    return { item, score };
  });
  if (top === 0 || top < Math.ceil(words.length / 2)) return [];
  return scored.filter((s) => s.score === top).map((s) => s.item);
}

/** طلبات جارية: مقبولة ولم تنتهِ بعد. */
const ACTIVE_STATUSES = ['AwaitingPayment', 'Confirmed', 'Delivered', 'EarlyReturnRequested'];

/** ما ينتظر قراراً أو جارٍ الآن، محسوباً من طلبات الحساب كما هي بالمنصة. */
export function workloadFrom(
  requests: { r: TimedRequest }[],
  now = new Date(),
): { pending: number; active: number; oldestPendingDays: number; startsSoon: number; endsSoon: number } {
  return {
    pending: requests.filter((x) => x.r.status === 'Pending').length,
    active: requests.filter((x) => ACTIVE_STATUSES.includes(x.r.status)).length,
    ...requestTiming(
      requests.map((x) => x.r),
      now,
    ),
  };
}

/**
 * طلبات عروض الأسعار التي ما زال بإمكان هذا العمل التقديم عليها: مفتوحة، لم ينتهِ موعدها،
 * ولم يقدّم عليها عرضاً بعد (المنتهية موعداً تُغلق عند القراءة لكن نتحقق هنا أيضاً).
 */
export function openRfqCount(
  rfqs: { status: string; deadline: string; quotes: { businessId: string }[] }[],
  businessId: string,
  today: string,
): number {
  return rfqs.filter(
    (r) => r.status === 'Open' && r.deadline.slice(0, 10) >= today && !r.quotes.some((q) => q.businessId === businessId),
  ).length;
}

/** الاسم بلغة الواجهة من «balloon / بالون»، ويُبقي الاسم كما هو إن كانت لغة واحدة. */
export function pickItemName(raw: string, lang: 'ar' | 'en'): string {
  const parts = raw.split(/\s*[/|]\s*/).map((p) => p.trim()).filter(Boolean);
  const arabic = (p: string) => /[\u0600-\u06FF]/.test(p);
  return (lang === 'ar' ? parts.find(arabic) : parts.find((p) => !arabic(p))) ?? parts[0] ?? '';
}

/**
 * الأشياء التي طلبها العملاء ولم تُوجد: كل بلاغ يحمل عدة عناصر مفصولة بفاصلة، وكل عنصر قد يأتي
 * بلغتين («balloon / بالون»). نفصلها ونوحّد اللغة ونحذف المكرر.
 */
export function missingNames(params: (string | undefined)[], lang: 'ar' | 'en'): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const p of params) {
    for (const raw of (p ?? '').split(/[،,؛;]/)) {
      const name = pickItemName(raw, lang);
      const key = foldText(name);
      if (name && !seen.has(key)) {
        seen.add(key);
        out.push(name);
      }
    }
  }
  return out;
}

/**
 * «لا تحذف»، «ما ترفض»، «don't delete»: نفي لأمر مؤثر. لا يُنفَّذ شيء ولا يُسأل تأكيد
 * (AI-SALES-UX 2026-12-11). يُفحص قبل تصنيف الأمر.
 */
export function isNegatedAction(text: string): boolean {
  const t = foldText(text);
  return /(?<!\p{L})(?:لا|ما|مش|بلاش|اوعك|اوعي)\s+(?:ت|تي)?(?:حذف|حذفي|احذف|امسح|مسح|تمسح|شيل|تشيل|رفض|ترفض|ترفضي|ارفض|قبل|تقبل|تقبلي|اقبل|وافق|توافق|حفظ|تحفظ)|(?<![a-z])(?:don'?t|do not|never|no need to)\s+(?:delete|remove|reject|accept|approve|save)/u.test(
    t,
  );
}

/**
 * طلب عرض لا تنفيذ: «اعرض الطلبات المرفوضة»، «show rejected orders». فيه حالة كصفة لا كفعل.
 */
export function isViewRequest(text: string): boolean {
  const t = foldText(text);
  return (
    /(?<!\p{L})(?:اعرض\p{L}*|ورين\p{L}*|ورجين\p{L}*|فرجين\p{L}*|شو|ايش|كم|افتح\p{L}*|عرض فقط|show|list|view|open|how many|what are)(?!\p{L})/u.test(t) &&
    /(?:ال)?(?:مرفوض|مقبول|محذوف|معلق|منتظر|ملغ[يا]|مكتمل|منتهي)\S*|(?<![a-z])(?:rejected|accepted|approved|deleted|pending|waiting|cancel+ed|completed|expired)(?![a-z])/u.test(t)
  );
}

/** سؤال عن معنى درجة المورّد وكيف تُحسب أو تتحسّن (لا أمر فتح صفحة). */
export function isScoreQuestion(text: string): boolean {
  const t = foldText(text);
  const about =
    /درجه (?:ال)?(?:مورد|مزود|شركه|جوده)|(?:supplier|vendor|seller|quality|provider) score|(?:supplier|provider) rating/u.test(t);
  const asks = /(?<!\p{L})(?:شو|ايش|كيف|ليش|اشرح\p{L}*|وضح\p{L}*|يعني|معني|كم|what|how|why|explain|mean\p{L}*|improve)(?!\p{L})/u.test(t);
  return about && asks;
}

/** الحالة المطلوبة في طلب العرض: «اعرض الطلبات المرفوضة» ← Rejected. */
export function statusOfView(text: string): string | null {
  const t = foldText(text);
  const rules: [RegExp, string][] = [
    [/(?:ال)?مرفوض|(?<![a-z])rejected(?![a-z])/u, 'Rejected'],
    [/(?:ال)?ملغ(?:ي|ا|اة)|(?<![a-z])cancel+ed(?![a-z])/u, 'Cancelled'],
    [/(?:ال)?منتهي(?:ه)?(?!\p{L})|(?<![a-z])expired(?![a-z])/u, 'Expired'],
    [/(?:ال)?(?:مقبول|مؤكد)\S*|(?<![a-z])(?:accepted|approved|confirmed)(?![a-z])/u, 'Confirmed'],
    [/(?:ال)?(?:معلق|منتظر)\S*|(?<![a-z])(?:pending|waiting)(?![a-z])/u, 'Pending'],
    [/(?:ال)?مكتمل\S*|(?<![a-z])completed(?![a-z])/u, 'Completed'],
  ];
  return rules.find(([re]) => re.test(t))?.[1] ?? null;
}

/** صفحات الطلبات التي تقبل ?status=. */
export function acceptsStatus(path: string): boolean {
  return /\/(?:orders|rentals|bookings)(?:$|[/?])/.test(path);
}

export type TargetResolution<T> =
  | { kind: 'one'; item: T }
  | { kind: 'ambiguous'; items: T[] }
  | { kind: 'none' }
  | { kind: 'needTarget'; items: T[] };

/**
 * الهدف الدقيق لأمر مؤثر: اسم يطابق عنصراً واحداً، أو توضيح. لا نختار «الأول» عشوائياً:
 * بلا اسم وأكثر من عنصر = اسأل أيّها؛ اسم يطابق أكثر من واحد = اسأل بينها؛ لا تطابق = غير موجود.
 */
export function resolveTarget<T extends NamedItem>(target: string | null | undefined, items: T[]): TargetResolution<T> {
  if (!items.length) return { kind: 'none' };
  const name = (target ?? '').trim();
  if (!name) return items.length === 1 ? { kind: 'one', item: items[0] } : { kind: 'needTarget', items: items.slice(0, 4) };
  const hits = bestMatches(name, items);
  if (!hits.length) return { kind: 'none' };
  return hits.length === 1 ? { kind: 'one', item: hits[0] } : { kind: 'ambiguous', items: hits.slice(0, 4) };
}

/** سياق سؤال التأكيد: «نعم» بعد تغيّر الصفحة أو الحساب لا تُنفّذ الهدف القديم. */
export interface ConfirmContext {
  url: string;
  userId: string;
  at: number;
}

/** صلاحية التأكيد: نفس الصفحة والحساب، وخلال دقيقتين. */
export function confirmStillValid(c: ConfirmContext, now: { url: string; userId: string | null; at: number }): boolean {
  // المسار بلا ?query أو #: تغيير فلتر في نفس الصفحة لا يُبطل السؤال، والانتقال لصفحة أخرى يبطله.
  const path = (u: string) => u.split(/[?#]/)[0];
  return path(c.url) === path(now.url) && c.userId === now.userId && now.at - c.at <= 120_000;
}

/** «أقدم طلب» / «آخر طلب»: محدِّد صريح بالتاريخ، لا اختيار عشوائي. */
export function orderSelector(target: string | null | undefined): 'oldest' | 'newest' | null {
  const t = foldText(target ?? '');
  if (/(?<!\p{L})(?:اقدم|الاقدم|اول|oldest|first|earliest)(?!\p{L})/u.test(t)) return 'oldest';
  if (/(?<!\p{L})(?:احدث|الاحدث|اخر|الاخير|newest|latest|last|most recent)(?!\p{L})/u.test(t)) return 'newest';
  return null;
}

/** أنواع التصنيف في المنصة. */
export type CategoryKind = 'product' | 'service' | 'venue' | 'catering';

const KIND_WORDS: [CategoryKind, RegExp][] = [
  ['venue', /(^|\s)(?:لل|ل|ب|ال)?(venue|venues|hall|halls|قاعه|قاعات|مكان|اماكن)(\s|$)/],
  ['catering', /(^|\s)(?:لل|ل|ب|ال)?(catering|food|تموين|طعام|ضيافه|اكل)(\s|$)/],
  ['service', /(^|\s)(?:لل|ل|ب|ال)?(service|services|خدمه|خدمات)(\s|$)/],
  ['product', /(^|\s)(?:لل|ل|ب|ال)?(product|products|equipment|منتج|منتجات|معدات|معده|بضاعه)(\s|$)/],
];

/** نوع التصنيف من أول نص يذكره («للقاعات»، «تصنيف خدمات»)، أو null إن لم يُذكر. */
export function categoryKindOf(...texts: (string | null | undefined)[]): CategoryKind | null {
  for (const t of texts) {
    const f = foldText(t);
    if (!f) continue;
    for (const [kind, re] of KIND_WORDS) if (re.test(f)) return kind;
  }
  return null;
}

/**
 * اسم التصنيف بالعربية والإنجليزية من «بالونات | balloons». لو ذُكرت لغة واحدة تُستعمل للاثنتين
 * (الصفحة تشترط الاسمين)، وأطول من 60 حرفاً أو فارغ = null.
 */
export function parseCategoryName(target: string | null | undefined): { nameAr: string; nameEn: string } | null {
  const parts = (target ?? '')
    .split(/\s*[|/،,؛;]\s*/)
    .map((p) => p.trim().replace(/^["'«“]+|["'»”]+$/g, '').trim())
    .filter(Boolean);
  if (!parts.length) return null;
  const ar = parts.find((p) => /[\u0600-\u06FF]/.test(p));
  const en = parts.find((p) => /[A-Za-z]/.test(p));
  const nameAr = ar ?? en ?? parts[0];
  const nameEn = en ?? ar ?? parts[0];
  return nameAr.length > 60 || nameEn.length > 60 ? null : { nameAr, nameEn };
}

/** هل يوجد تصنيف بنفس الاسم (بأي لغة) ونفس النوع؟ */
export function categoryExists(
  list: { nameAr: string; nameEn: string; appliesTo: string }[],
  name: { nameAr: string; nameEn: string },
  kind: CategoryKind,
): boolean {
  const ar = foldText(name.nameAr);
  const en = foldText(name.nameEn);
  return list.some((c) => c.appliesTo === kind && (foldText(c.nameAr) === ar || foldText(c.nameEn) === en));
}

/** هل يُعلَّق الحساب؟ المعتمد فقط، والمعلّق أو غير المعتمد له رد مختلف. */
export function suspendVerdict(status: string): 'ok' | 'already' | 'notApproved' {
  return status === 'Approved' ? 'ok' : status === 'Suspended' ? 'already' : 'notApproved';
}

/** اسم الحساب كما قاله المستخدم بلا كلمات عامة («حساب شركة X» ← X)، فتطابق اسم النشاط نفسه. */
export function accountQuery(target: string | null | undefined): string {
  const generic = /(^|\s)(حساب|حسابات|شركه|شركة|مزود|مزوّد|عميل|مستخدم|account|company|provider|customer|user)(?=\s|$)/g;
  const q = foldText(target).replace(generic, ' ').replace(/\s+/g, ' ').trim();
  return q || (target ?? '').trim();
}
