import { Product } from '../models';
import { dailyRateOf } from '../services/pricing.service';

/** وحدات سعر التأجير التي يختارها المالك. */
export type RentUnit = 'daily' | 'weekly' | 'monthly';
export const RENT_UNITS: readonly RentUnit[] = ['daily', 'weekly', 'monthly'];

export const RENT_UNIT_FIELD = {
  daily: 'dailyPrice',
  weekly: 'weeklyPrice',
  monthly: 'monthlyPrice',
} as const satisfies Record<RentUnit, keyof Product>;

/** مفتاح ترجمة الوحدة بجانب السعر: لليوم، للأسبوع، للشهر. */
export const RENT_UNIT_LABEL: Record<RentUnit, string> = {
  daily: 'price.perDay',
  weekly: 'price.perWeek',
  monthly: 'price.perMonth',
};

type RentPrices = Pick<Product, 'offerType' | 'dailyPrice' | 'weeklyPrice' | 'monthlyPrice'>;

/** أسعار التأجير التي حددها المالك، من الأصغر للأكبر. */
export function rentRates(p: RentPrices): { unit: RentUnit; amount: number; label: string }[] {
  if (p.offerType === 'sale') return [];
  return RENT_UNITS.flatMap((unit) => {
    const amount = p[RENT_UNIT_FIELD[unit]];
    return amount && amount > 0 ? [{ unit, amount, label: RENT_UNIT_LABEL[unit] }] : [];
  });
}

/** سعر العرض المختصر في البطاقات: أصغر وحدة تأجير متاحة. */
export function rentDisplay(p: RentPrices): { amount: number; unit: string } | null {
  const first = rentRates(p)[0];
  return first ? { amount: first.amount, unit: first.label } : null;
}

/** هل يمكن تأجير المنتج؟ يكفي سعر يومي أو أسبوعي أو شهري. */
export function canRent(p: RentPrices): boolean {
  return p.offerType !== 'sale' && dailyRateOf(p) > 0;
}

/** سعر يوم تقريبي للترتيب والمقارنة (اليومي، أو الأسبوعي ÷ 7، أو الشهري ÷ 30). null إن لا يؤجَّر. */
export function rentDailyRate(p: RentPrices): number | null {
  return canRent(p) ? dailyRateOf(p) : null;
}
