import { Injectable } from '@angular/core';
import { environment } from '../../../../environments/environment';
import { Delivery } from '../../models';
import { BaseApiService } from './base-api.service';

/** المورد 15: deliveries (مهام التوصيل والاستلام). */
@Injectable({ providedIn: 'root' })
export class DeliveriesApiService extends BaseApiService<Delivery> {
  protected readonly url = environment.api.deliveries;
}
