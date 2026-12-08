import { Injectable } from '@angular/core';
import { environment } from '../../../../environments/environment';
import { ServiceItem } from '../../models';
import { BaseApiService } from './base-api.service';

/** المورد 4: services. المسؤول: العضو 2. */
@Injectable({ providedIn: 'root' })
export class ServicesApiService extends BaseApiService<ServiceItem> {
  protected readonly url = environment.api.services;
}
