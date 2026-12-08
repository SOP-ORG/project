import { Injectable } from '@angular/core';
import { environment } from '../../../../environments/environment';
import { Order } from '../../models';
import { BaseApiService } from './base-api.service';

/** المورد 5: orders. المسؤول: العضو 3. */
@Injectable({ providedIn: 'root' })
export class OrdersApiService extends BaseApiService<Order> {
  protected readonly url = environment.api.orders;
}
