import { Injectable } from '@angular/core';
import { environment } from '../../../../environments/environment';
import { AppNotification } from '../../models';
import { BaseApiService } from './base-api.service';

/** المورد 12: notifications. المسؤول: العضو 6. */
@Injectable({ providedIn: 'root' })
export class NotificationsApiService extends BaseApiService<AppNotification> {
  protected readonly url = environment.api.notifications;
}
