import { Injectable } from '@angular/core';
import { environment } from '../../../../environments/environment';
import { Rental } from '../../models';
import { BaseApiService } from './base-api.service';

/** المورد 6: rentals. المسؤول: العضو 3. */
@Injectable({ providedIn: 'root' })
export class RentalsApiService extends BaseApiService<Rental> {
  protected readonly url = environment.api.rentals;
}
