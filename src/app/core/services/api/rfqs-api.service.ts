import { Injectable } from '@angular/core';
import { environment } from '../../../../environments/environment';
import { Rfq } from '../../models';
import { BaseApiService } from './base-api.service';

/** المورد 14: rfqs. المسؤول: العضو 7. */
@Injectable({ providedIn: 'root' })
export class RfqsApiService extends BaseApiService<Rfq> {
  protected readonly url = environment.api.rfqs;
}
