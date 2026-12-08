import { Injectable } from '@angular/core';
import { environment } from '../../../../environments/environment';
import { Message } from '../../models';
import { BaseApiService } from './base-api.service';

/** المورد 11: messages. المسؤول: العضو 6. */
@Injectable({ providedIn: 'root' })
export class MessagesApiService extends BaseApiService<Message> {
  protected readonly url = environment.api.messages;
}
