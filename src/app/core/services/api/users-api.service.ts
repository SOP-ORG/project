import { Injectable } from '@angular/core';
import { environment } from '../../../../environments/environment';
import { User } from '../../models';
import { BaseApiService } from './base-api.service';

/** المورد 1: users. المسؤول: العضو 1. */
@Injectable({ providedIn: 'root' })
export class UsersApiService extends BaseApiService<User> {
  protected readonly url = environment.api.users;
}
