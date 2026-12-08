import { Injectable } from '@angular/core';
import { environment } from '../../../../environments/environment';
import { Product } from '../../models';
import { BaseApiService } from './base-api.service';

/** المورد 3: products. المسؤول: العضو 2. */
@Injectable({ providedIn: 'root' })
export class ProductsApiService extends BaseApiService<Product> {
  protected readonly url = environment.api.products;
}
