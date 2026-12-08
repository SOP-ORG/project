import { effect, Injectable, signal } from '@angular/core';
import { convertFromJod, CURRENCIES, CurrencyCode } from '../utils/currency.utils';
import { roundMoney } from '../utils/money.utils';

const STORAGE_KEY = 'currency';

/** العملة المختارة للعرض. كل الأسعار مخزّنة بالدينار، والتحويل للعرض فقط. */
@Injectable({ providedIn: 'root' })
export class CurrencyService {
  readonly currencies = CURRENCIES;
  readonly currency = signal<CurrencyCode>(readStoredCurrency());

  constructor() {
    effect(() => localStorage.setItem(STORAGE_KEY, this.currency()));
  }

  setCurrency(code: CurrencyCode): void {
    this.currency.set(code);
  }

  /** يحوّل مبلغاً بالدينار إلى العملة المختارة، مقرّباً إلى منزلتين. */
  convert(amountJod: number): number {
    return roundMoney(convertFromJod(amountJod, this.currency()));
  }
}

function readStoredCurrency(): CurrencyCode {
  const stored = localStorage.getItem(STORAGE_KEY) as CurrencyCode | null;
  return stored && CURRENCIES.includes(stored) ? stored : 'JOD';
}
