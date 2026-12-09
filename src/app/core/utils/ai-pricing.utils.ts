import {
  addDays,
  daysInclusive,
  parseLocalDate,
  toLocalDateString,
  todayLocal,
} from './date.utils';
import { roundMoney } from './money.utils';

export interface PricingObservation {
  date: string;
  units: number;
  durationDays?: number;
}
function isValidDate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && toLocalDateString(parseLocalDate(value)) === value;
}
export interface PricingAdvice {
  base: number;
  suggested: number;
  low: number;
  median: number;
  high: number;
  sampleCount: number;
  historyCount: number;
  recentUnits: number;
  previousUnits: number;
  trend: number | null;
  seasonal: number | null;
  occupancy: number | null;
  adjustment: number;
  averageRentalDays: number | null;
  durationAdjustment: number;
}
/** توصية تفسيرية محدودة ±20%، وليست تنبؤًا بالسوق. لا تُختلق موسمية عند قلة البيانات. */
export function advisePrice(
  prices: number[],
  currentPrice: number,
  observations: PricingObservation[],
  occupancy: number | null = null,
  today = todayLocal(),
  rentalDays?: number,
): PricingAdvice | null {
  const values = prices.filter((p) => Number.isFinite(p) && p > 0).sort((a, b) => a - b);
  const median = values.length
    ? (values[Math.floor((values.length - 1) / 2)] + values[Math.ceil((values.length - 1) / 2)]) / 2
    : 0;
  const base = Number.isFinite(currentPrice) && currentPrice > 0 ? currentPrice : median;
  if (!(base > 0) || !isValidDate(today)) return null;
  const history = observations.filter(
    (o) => isValidDate(o.date) && o.date <= today && Number.isFinite(o.units) && o.units > 0,
  );
  const recentStart = addDays(today, -29),
    previousStart = addDays(today, -59);
  const recentUnits = history.filter((o) => o.date >= recentStart).reduce((s, o) => s + o.units, 0);
  const previousUnits = history
    .filter((o) => o.date >= previousStart && o.date < recentStart)
    .reduce((s, o) => s + o.units, 0);
  const clamp = (v: number) => Math.max(-1, Math.min(1, v));
  const trend =
    previousUnits >= 3 && recentUnits >= 3
      ? clamp((recentUnits - previousUnits) / previousUnits)
      : null;
  const [year, month] = today.split('-').map(Number);
  const completeYear = history.filter(
    (o) =>
      o.date >= `${year - 1}-${String(month).padStart(2, '0')}-01` &&
      o.date < `${year}-${String(month).padStart(2, '0')}-01`,
  );
  const sameMonth = completeYear
    .filter((o) => Number(o.date.slice(5, 7)) === month)
    .reduce((s, o) => s + o.units, 0);
  const monthlyAverage = completeYear.reduce((s, o) => s + o.units, 0) / 12;
  const span = completeYear.length
    ? daysInclusive(completeYear.map((o) => o.date).sort()[0], today)
    : 0;
  const seasonal =
    completeYear.length >= 12 && sameMonth >= 3 && span >= 300 && monthlyAverage > 0
      ? clamp((sameMonth - monthlyAverage) / monthlyAverage)
      : null;
  const utilization =
    occupancy !== null && Number.isFinite(occupancy) ? Math.max(0, Math.min(1, occupancy)) : null;
  const durationRecords = history.filter(
    (o) => Number.isInteger(o.durationDays) && o.durationDays! >= 1 && o.durationDays! <= 365,
  );
  const averageRentalDays =
    rentalDays !== undefined && durationRecords.length >= 3
      ? durationRecords.reduce((sum, o) => sum + o.durationDays! * o.units, 0) /
        durationRecords.reduce((sum, o) => sum + o.units, 0)
      : null;
  const durationAdjustment =
    averageRentalDays !== null &&
    Number.isInteger(rentalDays) &&
    rentalDays! >= 1 &&
    rentalDays! <= 365
      ? clamp((averageRentalDays - rentalDays!) / averageRentalDays) * 0.05
      : 0;
  const adjustment = Math.max(
    -0.2,
    Math.min(
      0.2,
      durationAdjustment +
        (values.length ? clamp((median - base) / base) * 0.05 : 0) +
        (trend ?? 0) * 0.1 +
        (seasonal ?? 0) * 0.05 +
        (utilization === null ? 0 : (utilization - 0.5) * 0.1),
    ),
  );
  return {
    base: roundMoney(base),
    suggested: Math.max(0.01, roundMoney(base * (1 + adjustment))),
    low: values[0] ?? base,
    median: roundMoney(median || base),
    high: values.at(-1) ?? base,
    sampleCount: values.length,
    historyCount: history.length,
    recentUnits,
    previousUnits,
    trend,
    seasonal,
    occupancy: utilization,
    adjustment,
    averageRentalDays,
    durationAdjustment,
  };
}
