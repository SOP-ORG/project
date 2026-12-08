import { Injectable } from '@angular/core';
import { environment } from '../../../../environments/environment';
import { Category } from '../../models';
import { BaseApiService } from './base-api.service';

/** المورد 2: categories. المسؤول: العضو 1. */
@Injectable({ providedIn: 'root' })
export class CategoriesApiService extends BaseApiService<Category> {
  protected readonly url = environment.api.categories;
}
