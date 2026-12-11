/**
 * مساعد الدعم (الميزة 14).
 * النموذج لا يكتب الجواب: يصنّف السؤال إلى مواضيع معروفة فقط، والجواب نصّ ثابت بالعربية والإنجليزية
 * مبني على ثوابت النظام نفسها. هكذا لا تُخترع سياسات ولا نسب، وتبقى اللغة سليمة.
 * (جرّبنا جواباً حرّاً من النموذج فاختلطت اللغات وأجاب عن أسئلة خارج المنصة.)
 */

/** الثوابت الحقيقية للنظام، تُمرَّر من الخدمة حتى تبقى النصوص متزامنة مع الكود. */
export interface SupportConstants {
  orderPaymentHours: number;
  acceptHours: number;
  autoCompleteDays: number;
  changePaymentHours: number;
  minPaymentWindowHours: number;
  damagePercent: { minor: number; moderate: number; severe: number };
}

/** معاملات نصوص ai.support.topic.* . */
export function supportParams(c: SupportConstants): Record<string, number> {
  return {
    orderHours: c.orderPaymentHours,
    acceptHours: c.acceptHours,
    days: c.autoCompleteDays,
    changeHours: c.changePaymentHours,
    minHours: c.minPaymentWindowHours,
    minor: c.damagePercent.minor,
    moderate: c.damagePercent.moderate,
    severe: c.damagePercent.severe,
  };
}

/** المواضع التي يعرفها المساعد. other = خارج المنصة أو غير مغطّى. status = حالة طلبات العميل نفسه. */
export const SUPPORT_TOPICS = [
  'status',
  'paymentTest',
  'orderPayment',
  'approval',
  'paymentDeadline',
  'cancellation',
  'delivery',
  'deliveryNoAccept',
  'lateReturn',
  'damageDeposit',
  'bookingChange',
  'completion',
  'reviews',
  'statuses',
  'other',
] as const;
export type SupportTopic = (typeof SUPPORT_TOPICS)[number];

/** وصف كل موضع للنموذج المصنِّف (بالإنجليزية). */
export const TOPIC_HINTS: Record<SupportTopic, string> = {
  status: 'where is my order/rental/booking, what is its status, did my payment go through',
  paymentTest: 'is the payment real, is money charged, payment methods',
  orderPayment: 'how buying works, when and how long to pay for an order, why an order expired',
  approval: 'why a rental/booking/package/quote request is waiting, how company approval works',
  paymentDeadline:
    'payment deadline after approval, why a request expired or ended, what happens if I do not pay in time',
  cancellation: 'cancel an order/rental/booking, refund when cancelling, cancel after paying',
  delivery:
    'delivery: choosing a delivery company, delivery fee, tracking, delivery worker, location',
  deliveryNoAccept: 'what if no delivery company accepts, delivery fee refund',
  lateReturn: 'returning rented items late, late fee, how the deposit is returned',
  damageDeposit: 'damaged rented item, deposit deduction percentages',
  bookingChange: 'change a booking: more hours, number of guests, date',
  completion: 'when a booking or order becomes completed (finished successfully)',
  reviews: 'when and how I can write a review or rating',
  statuses:
    'what a status means (Pending, AwaitingPayment, Confirmed, Delivered, Returned, Completed...)',
  other: 'anything not about this platform, or not covered by the topics above',
};

/** الصفحات التي يوجّه إليها كل موضع (حتى 3). */
export const TOPIC_LINKS: Record<SupportTopic, readonly SupportLinkKey[]> = {
  status: ['orders', 'rentals', 'bookings'],
  paymentTest: ['orders'],
  orderPayment: ['orders', 'cart'],
  approval: ['rentals', 'bookings'],
  paymentDeadline: ['orders', 'rentals', 'bookings'],
  cancellation: ['orders', 'messages'],
  delivery: ['orders'],
  deliveryNoAccept: ['orders'],
  lateReturn: ['rentals'],
  damageDeposit: ['rentals'],
  bookingChange: ['bookings', 'messages'],
  completion: ['bookings', 'orders'],
  reviews: ['orders', 'rentals', 'bookings'],
  statuses: ['orders'],
  other: ['contact'],
};

/** مفاتيح الصفحات ومسارها الفعلي. */
export const SUPPORT_LINKS = {
  orders: '/me/orders',
  rentals: '/me/rentals',
  bookings: '/me/bookings',
  messages: '/me/messages',
  cart: '/cart',
  contact: '/contact',
} as const;
export type SupportLinkKey = keyof typeof SUPPORT_LINKS;

export interface SupportLink {
  key: SupportLinkKey;
  to: string;
  /** رابط إلى طلب محدد (صفحة تفاصيله) بدل القائمة. */
  request?: { kind: RequestBrief['kind']; id: string };
}

const MAX_TOPICS = 2;

/**
 * ينظّف تصنيف النموذج: مواضع معروفة فقط، بلا تكرار، حتى اثنين.
 * other لا يُدمج مع غيره (إن وُجد موضع حقيقي نتجاهل other)، وإن لم يبقَ شيء فالنتيجة other.
 */
export function normalizeTopics(raw: unknown): SupportTopic[] {
  const known = new Set<string>(SUPPORT_TOPICS);
  const list = Array.isArray(raw) ? raw.map((t) => String(t)) : [];
  const topics = [...new Set(list)].filter((t): t is SupportTopic => known.has(t));
  const real = topics.filter((t) => t !== 'other').slice(0, MAX_TOPICS);
  return real.length ? real : ['other'];
}

/**
 * «طلبي متأخر / ما وصل» سؤال عن حالة الطلب والتوصيل، لا عن غرامة إرجاع المعدات.
 * النموذج المحلي كان يصنّفه lateReturn لأن كلمة «متأخر» تطابق وصفه، فيجيب بغرامة لا تخص العميل.
 * قاعدة صريحة قبل النموذج: إن ذكر العميل طلبه/توصيله مع تأخير ولم يذكر إرجاعاً، فالموضع status + delivery.
 */
export function forcedSupportTopics(message: string): SupportTopic[] | null {
  const t = message
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه');
  const returning = /ارجاع|ارجعت|رجعت|ارجع|اعاده|return(?:ing|ed)? (?:the|my|it|them|items)|give back/.test(t);
  const lateOrder =
    /(?:طلب\S*|توصيل\S*|شحن\S*|بضاع\S*|اغراض\S*|معدات\S*|حجز\S*).{0,25}(?:متاخر|تاخر|اتاخر|لسا ما وصل|ما وصل|مو واصل|ما اجا|لسا ما اجا|ما استلمت)|(?:متاخر|تاخر|ما وصل|ما اجا).{0,25}(?:طلب|توصيل|شحن)|(?:my |the )?(?:order|delivery|package|booking)\b.{0,30}(?:late|delayed|hasn'?t (?:arrived|come)|not (?:arrived|here)|never arrived)|(?:late|delayed).{0,20}(?:order|delivery)|where is my (?:order|delivery)|وين طلبي/.test(t);
  return lateOrder && !returning ? ['status', 'delivery'] : null;
}

/** روابط الجواب: مجموع روابط المواضع بلا تكرار، حتى 3. */
export function linksFor(topics: SupportTopic[], max = 3): SupportLink[] {
  const keys = [...new Set(topics.flatMap((t) => TOPIC_LINKS[t]))].slice(0, max);
  return keys.map((key) => ({ key, to: SUPPORT_LINKS[key] }));
}

/** ملخص طلب للعميل (حالته فقط) لجواب «أين طلبي؟». */
export interface RequestBrief {
  kind: 'order' | 'rental' | 'booking';
  id: string;
  status: string;
  createdAt?: string;
  paymentDeadline?: string;
}

export function briefOf(
  kind: RequestBrief['kind'],
  items: { id: string; status: string; createdAt?: string; paymentDeadline?: string }[],
  limit = 3,
): RequestBrief[] {
  return [...items]
    .sort((a, b) => String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')))
    .slice(0, limit)
    .map((x) => ({
      kind,
      id: x.id,
      status: x.status,
      ...(x.createdAt ? { createdAt: x.createdAt } : {}),
      ...(x.paymentDeadline ? { paymentDeadline: x.paymentDeadline } : {}),
    }));
}

const KIND_LIST: Record<RequestBrief['kind'], SupportLinkKey> = {
  order: 'orders',
  rental: 'rentals',
  booking: 'bookings',
};

/** روابط صفحات تفاصيل الطلبات في جواب «أين طلبي؟»: الأحدث أولاً، حتى 3. */
export function requestLinks(requests: RequestBrief[], max = 3): SupportLink[] {
  return [...requests]
    .sort((a, b) => String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')))
    .slice(0, max)
    .map((r) => ({
      key: KIND_LIST[r.kind],
      to: `${SUPPORT_LINKS[KIND_LIST[r.kind]]}/${r.id}`,
      request: { kind: r.kind, id: r.id },
    }));
}
