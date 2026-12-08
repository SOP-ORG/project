import { inject, Pipe, PipeTransform } from '@angular/core';
import { parseLocalDate } from '../../core/utils/date.utils';
import { LanguageService } from '../../core/services/language.service';

type DateStyle = 'date' | 'dateTime' | 'long';

const OPTIONS: Record<DateStyle, Intl.DateTimeFormatOptions> = {
  date: { year: 'numeric', month: 'short', day: 'numeric' },
  dateTime: { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' },
  long: { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' },
};

/**
 * ينسّق التاريخ حسب اللغة المختارة.
 * يقبل 'YYYY-MM-DD' (يُقرأ بتوقيت الجهاز) أو ISO كاملة.
 */
@Pipe({ name: 'localDate', pure: false })
export class LocalDatePipe implements PipeTransform {
  private readonly language = inject(LanguageService);

  transform(value: string | null | undefined, style: DateStyle = 'date'): string {
    if (!value) return '';
    const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? parseLocalDate(value) : new Date(value);
    return new Intl.DateTimeFormat(this.language.locale(), OPTIONS[style]).format(date);
  }
}
