import { Injectable } from '@angular/core';
import { environment } from '../../../../environments/environment';
import { Package } from '../../models';
import { BaseApiService } from './base-api.service';

/** المورد 13: packages. المسؤول: العضو 7. */
@Injectable({ providedIn: 'root' })
export class PackagesApiService extends BaseApiService<Package> {
  protected readonly url = environment.api.packages;
}
