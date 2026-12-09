import { inject, Injectable } from '@angular/core';
import { catchError, forkJoin, map, Observable, of, switchMap } from 'rxjs';
import { Comment, Review } from '../models';
import { CommentsApiService, ReviewsApiService } from './api';
import { ReviewService } from './review.service';

/** معرّف التعليق وكل الردود تحته (بأي عمق). */
export function commentThreadIds(
  list: Pick<Comment, 'id' | 'parentId'>[],
  rootId: string,
): string[] {
  const ids = [rootId];
  for (let i = 0; i < ids.length; i++) {
    for (const c of list) {
      if (c.parentId === ids[i] && !ids.includes(c.id)) ids.push(c.id);
    }
  }
  return ids;
}

/**
 * الإشراف على المحتوى (الأدمن): حذف التقييمات والتعليقات المسيئة.
 * حذف التقييم يعيد حساب متوسط التقييم المخزّن على المنتج أو الخدمة. [ملحق §12.1]
 * حذف التعليق يحذف ردوده معه حتى لا تبقى ردود يتيمة.
 */
@Injectable({ providedIn: 'root' })
export class ModerationService {
  private readonly reviewsApi = inject(ReviewsApiService);
  private readonly commentsApi = inject(CommentsApiService);
  private readonly reviewService = inject(ReviewService);

  reviews(): Observable<Review[]> {
    return this.reviewsApi
      .getAll()
      .pipe(map((list) => [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt))));
  }

  comments(): Observable<Comment[]> {
    return this.commentsApi
      .getAll()
      .pipe(map((list) => [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt))));
  }

  deleteReview(review: Review): Observable<void> {
    return this.reviewsApi.delete(review.id).pipe(
      switchMap(() =>
        // التقييم حُذف؛ فشل إعادة الحساب لا يعيده، فلا نُفشل العملية كلها
        this.reviewService
          .recompute(review.targetType, review.targetId)
          .pipe(catchError(() => of(null))),
      ),
      map(() => undefined),
    );
  }

  /** يحذف التعليق وردوده، ويعيد المعرّفات المحذوفة. */
  deleteComment(comment: Comment, all: Comment[]): Observable<string[]> {
    const ids = commentThreadIds(all, comment.id);
    return forkJoin(ids.map((id) => this.commentsApi.delete(id))).pipe(map(() => ids));
  }
}
