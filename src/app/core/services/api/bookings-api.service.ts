import { Injectable } from '@angular/core';
import { environment } from '../../../../environments/environment';
import { Booking } from '../../models';
import { BaseApiService } from './base-api.service';

/** المورد 7: bookings. المسؤول: العضو 4. */
@Injectable({ providedIn: 'root' })
export class BookingsApiService extends BaseApiService<Booking> {
  protected readonly url = environment.api.bookings;
}
