import { Injectable } from '@angular/core';
import { environment } from '../../../../environments/environment';
import { Comment } from '../../models';
import { BaseApiService } from './base-api.service';

/** المورد 10: comments. المسؤول: العضو 5. */
@Injectable({ providedIn: 'root' })
export class CommentsApiService extends BaseApiService<Comment> {
  protected readonly url = environment.api.comments;
}
