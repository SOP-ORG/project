import { inject, Pipe, PipeTransform } from '@angular/core';
import { LanguageService } from '../../core/services/language.service';

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 31_536_000],
  ['month', 2_592_000],
  ['week', 604_800],
  ['day', 86_400],
  ['hour', 3_600],
  ['minute', 60],
  ['second', 1],
];

/** «منذ 5 دقائق» للرسائل والتعليقات والإشعارات، حسب اللغة. */
@Pipe({ name: 'timeAgo', pure: false })
export class TimeAgoPipe implements PipeTransform {
  private readonly language = inject(LanguageService);

  transform(iso: string | null | undefined, now: Date = new Date()): string {
    if (!iso) return '';
    const seconds = Math.round((Date.parse(iso) - now.getTime()) / 1000);
    const rtf = new Intl.RelativeTimeFormat(this.language.locale(), { numeric: 'auto' });
    for (const [unit, size] of UNITS) {
      if (Math.abs(seconds) >= size || unit === 'second') {
        return rtf.format(Math.round(seconds / size), unit);
      }
    }
    return '';
  }
}
