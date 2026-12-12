import { Pipe, PipeTransform } from '@angular/core';
import { cityLabel } from '../../core/utils/delivery.utils';

/**
 * Stored city (Arabic name) → translation key. Chain with translate:
 * `{{ a.city | cityName | translate }}`. Unknown values pass through unchanged.
 */
@Pipe({ name: 'cityName' })
export class CityNamePipe implements PipeTransform {
  transform(city: string | null | undefined): string {
    return cityLabel(city);
  }
}
