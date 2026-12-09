// أدوات التواريخ. التواريخ بدون وقت 'YYYY-MM-DD'، والأوقات 'HH:mm'، والتاريخ مع الوقت ISO كاملة.
// «اليوم» يُحسب بتوقيت الجهاز، لا من toISOString() التي تعطي تاريخ UTC. [ملحق §5.4]

const pad = (n: number) => String(n).padStart(2, '0');

/** يحوّل Date إلى 'YYYY-MM-DD' بتوقيت الجهاز. */
export function toLocalDateString(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * اليوم المحلي 'YYYY-MM-DD' لقيمة مخزّنة: إن كانت تاريخاً بلا وقت تُعاد كما هي،
 * وإن كانت ISO كاملة تُحوَّل إلى يوم الجهاز (لا يوم UTC).
 */
export function localDayOf(value: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : toLocalDateString(new Date(value));
}

/** تاريخ اليوم 'YYYY-MM-DD' بتوقيت الجهاز. */
export function todayLocal(now: Date = new Date()): string {
  return toLocalDateString(now);
}

/** يحلل 'YYYY-MM-DD' كبداية ذلك اليوم بتوقيت الجهاز. */
export function parseLocalDate(date: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** يضيف أياماً إلى تاريخ 'YYYY-MM-DD' ويعيد 'YYYY-MM-DD'. */
export function addDays(date: string, days: number): string {
  const d = parseLocalDate(date);
  d.setDate(d.getDate() + days);
  return toLocalDateString(d);
}

/** عدد الأيام شاملاً اليومين: من 1 إلى 3 = 3 أيام. */
export function daysInclusive(start: string, end: string): number {
  const ms = parseLocalDate(end).getTime() - parseLocalDate(start).getTime();
  return Math.round(ms / 86_400_000) + 1;
}

/** كل التواريخ من start إلى end شاملة. */
export function eachDate(start: string, end: string): string[] {
  const out: string[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) out.push(d);
  return out;
}

/** يدمج تاريخاً ووقتاً 'HH:mm' في Date بتوقيت الجهاز. */
export function combineDateTime(date: string, time: string): Date {
  const d = parseLocalDate(date);
  const [h, m] = time.split(':').map(Number);
  d.setHours(h, m, 0, 0);
  return d;
}

/** يحوّل 'HH:mm' إلى دقائق منذ منتصف الليل. */
export function timeToMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

/** لحظة البداية للحجز: date + startTime. [ملحق §2] */
export function bookingStartMoment(b: { date: string; startTime: string }): Date {
  return combineDateTime(b.date, b.startTime);
}

/** لحظة البداية للتأجير: بداية يوم startDate بتوقيت الجهاز. [ملحق §2] */
export function rentalStartMoment(r: { startDate: string }): Date {
  return parseLocalDate(r.startDate);
}

/** الساعات بين لحظتين (قد تكون سالبة إذا مضت). */
export function hoursUntil(moment: Date, now: Date = new Date()): number {
  return (moment.getTime() - now.getTime()) / 3_600_000;
}

/** الوقت الحالي بصيغة ISO كاملة (لحقول createdAt و paidAt وغيرها). */
export function nowIso(now: Date = new Date()): string {
  return now.toISOString();
}
