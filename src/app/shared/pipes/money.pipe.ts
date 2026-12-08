import { inject, Pipe, PipeTransform } from '@angular/core';
import { CurrencyService } from '../../core/services/currency.service';
import { LanguageService } from '../../core/services/language.service';

/**
 * يحوّل مبلغاً من الدينار إلى العملة المختارة وينسّقه حسب اللغة، بمنزلتين عشريتين.
 * {{ 60 | money }} ← JOD 60.00 أو $84.60.
 * pure: false حتى يتغير فوراً عند تغيير العملة أو اللغة.
 */
@Pipe({ name: 'money', pure: false })
export class MoneyPipe implements PipeTransform {
  private readonly currency = inject(CurrencyService);
  private readonly language = inject(LanguageService);

  transform(amountJod: number | null | undefined): string {
    if (amountJod == null || Number.isNaN(amountJod)) return '';
    return new Intl.NumberFormat(this.language.locale(), {
      style: 'currency',
      currency: this.currency.currency(),
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(this.currency.convert(amountJod));
  }
}
