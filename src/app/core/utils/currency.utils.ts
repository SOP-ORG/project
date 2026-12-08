/** أسعار تقريبية ثابتة لأغراض العرض فقط. كل الأسعار مخزّنة بالدينار الأردني. */
export const RATES_FROM_JOD = { JOD: 1, USD: 1.41, EUR: 1.3, SAR: 5.29, AED: 5.18 } as const;

export type CurrencyCode = keyof typeof RATES_FROM_JOD;

export const CURRENCIES = Object.keys(RATES_FROM_JOD) as CurrencyCode[];

export function convertFromJod(amountJod: number, currency: CurrencyCode): number {
  return amountJod * RATES_FROM_JOD[currency];
}
