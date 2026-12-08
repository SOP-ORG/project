import { Injectable } from '@angular/core';
import { environment } from '../../../../environments/environment';
import { EventPlan } from '../../models';
import { BaseApiService } from './base-api.service';

/** المورد 8: events. المسؤول: العضو 4. */
@Injectable({ providedIn: 'root' })
export class EventsApiService extends BaseApiService<EventPlan> {
  protected readonly url = environment.api.events;
}
