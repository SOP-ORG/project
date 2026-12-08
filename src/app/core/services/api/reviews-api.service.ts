import { Injectable } from '@angular/core';
import { environment } from '../../../../environments/environment';
import { Review } from '../../models';
import { BaseApiService } from './base-api.service';

/** المورد 9: reviews. المسؤول: العضو 5. */
@Injectable({ providedIn: 'root' })
export class ReviewsApiService extends BaseApiService<Review> {
  protected readonly url = environment.api.reviews;
}
