import { inject, Injectable } from '@angular/core';
import { catchError, map, Observable, of, switchMap, throwError } from 'rxjs';
import { Booking, Order, Rental, RequestKind, Review } from '../models';
import { nowIso } from '../utils/date.utils';
import { AnyRequest, FlowError, ownerIdOf } from '../utils/request.utils';
import {
  BaseApiService,
  BookingsApiService,
  OrdersApiService,
  ProductsApiService,
  RentalsApiService,
  ReviewsApiService,
  ServicesApiService,
} from './api';

export type ReviewTargetType = Review['targetType'];

export interface ReviewTarget {
  targetType: ReviewTargetType;
  targetId: string;
  /** اسم للعرض (اسم المنتج أو الخدمة)؛ النشاط التجاري يُعرض بمفتاح ترجمة. */
  name?: string;
}

export interface RatingSummary {
  avg: number;
  count: number;
}

/** المتوسط مقرّباً لمنزلة عشرية واحدة. */
export function ratingSummary(reviews: Pick<Review, 'rating'>[]): RatingSummary {
  if (!reviews.length) return { avg: 0, count: 0 };
  const sum = reviews.reduce((s, r) => s + r.rating, 0);
  return { avg: Math.round((sum / reviews.length) * 10) / 10, count: reviews.length };
}

/** ما يمكن تقييمه من طلب واحد: كل منتج أو الخدمة، ثم النشاط التجاري. [الدليل §8 + ملحق §12.1] */
export function reviewTargetsOf(kind: RequestKind, r: AnyRequest): ReviewTarget[] {
  const items: ReviewTarget[] =
    kind === 'order'
      ? [...new Map((r as Order).items.map((i) => [i.productId, i])).values()].map((i) => ({
          targetType: 'product' as const,
          targetId: i.productId,
          name: i.name,
        }))
      : kind === 'rental'
        ? [{ targetType: 'product', targetId: (r as Rental).productId }]
        : [{ targetType: 'service', targetId: (r as Booking).serviceId }];
  return [...items, { targetType: 'business', targetId: ownerIdOf(kind, r) }];
}

/** مفتاح منع التكرار: customerId + targetType + targetId + sourceId. [ملحق §12.1] */
export function isDuplicateReview(
  existing: Review[],
  customerId: string,
  target: ReviewTarget,
  sourceId: string,
): boolean {
  return existing.some(
    (r) =>
      r.customerId === customerId &&
      r.targetType === target.targetType &&
      r.targetId === target.targetId &&
      r.sourceId === sourceId,
  );
}

/**
 * التقييمات: متاحة فقط على طلب Completed للعميل نفسه، ومرة واحدة لكل عنصر في كل طلب.
 * بعد كل إضافة يُعاد حساب ratingAvg و ratingCount من كل التقييمات. [الدليل §8 + ملحق §12.1]
 */
@Injectable({ providedIn: 'root' })
export class ReviewService {
  private readonly api = inject(ReviewsApiService);
  private readonly ordersApi = inject(OrdersApiService);
  private readonly rentalsApi = inject(RentalsApiService);
  private readonly bookingsApi = inject(BookingsApiService);
  private readonly productsApi = inject(ProductsApiService);
  private readonly servicesApi = inject(ServicesApiService);

  forTarget(targetType: ReviewTargetType, targetId: string): Observable<Review[]> {
    return this.api
      .getAll({ targetType, targetId })
      .pipe(map((list) => [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt))));
  }

  /** تقييمات العميل على طلب واحد (لإخفاء ما قيّمه من قبل). */
  mineForSource(customerId: string, sourceId: string): Observable<Review[]> {
    return this.api.getAll({ customerId, sourceId });
  }

  /** كل تقييمات العميل، الأحدث أولاً. [الدليل: /me/reviews] */
  mine(customerId: string): Observable<Review[]> {
    return this.api
      .getAll({ customerId })
      .pipe(map((list) => [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt))));
  }

  /** تعديل تقييم العميل نفسه (النجوم والتعليق)، ثم إعادة حساب متوسط العنصر. */
  update(id: string, customerId: string, rating: number, comment: string): Observable<Review> {
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return throwError(() => new FlowError('INVALID_RATING'));
    }
    return this.api
      .patch(id, { rating, comment: comment.trim() }, (current) => {
        if (current.customerId !== customerId) throw new FlowError('NOT_ALLOWED');
      })
      .pipe(switchMap((review) => this.afterChange(review)));
  }

  /** حذف تقييم العميل نفسه، ثم إعادة حساب متوسط العنصر. */
  remove(id: string, customerId: string): Observable<Review> {
    return this.api.getById(id).pipe(
      switchMap((current) => {
        if (current.customerId !== customerId) throw new FlowError('NOT_ALLOWED');
        return this.api.delete(id).pipe(map(() => current));
      }),
      switchMap((review) => this.afterChange(review)),
    );
  }

  /** التغيير حُفظ حتى لو فشل تحديث المتوسط؛ يُصحَّح مع التغيير التالي. */
  private afterChange(review: Review): Observable<Review> {
    return this.recompute(review.targetType, review.targetId).pipe(
      catchError(() => of(null)),
      map(() => review),
    );
  }

  create(
    customerId: string,
    kind: RequestKind,
    sourceId: string,
    target: ReviewTarget,
    rating: number,
    comment: string,
  ): Observable<Review> {
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return throwError(() => new FlowError('INVALID_RATING'));
    }
    return this.requestApi(kind)
      .getById(sourceId)
      .pipe(
        switchMap((source) => {
          // إعادة القراءة: الطلب للعميل نفسه، ومكتمل، والعنصر جزء منه.
          const allowed =
            source.customerId === customerId &&
            source.status === 'Completed' &&
            reviewTargetsOf(kind, source).some(
              (t) => t.targetType === target.targetType && t.targetId === target.targetId,
            );
          if (!allowed) throw new FlowError('NOT_ALLOWED');
          return this.mineForSource(customerId, sourceId);
        }),
        switchMap((existing) => {
          if (isDuplicateReview(existing, customerId, target, sourceId)) {
            throw new FlowError('ALREADY_REVIEWED');
          }
          return this.api.create({
            customerId,
            targetType: target.targetType,
            targetId: target.targetId,
            sourceType: kind,
            sourceId,
            rating,
            comment: comment.trim(),
            createdAt: nowIso(),
          });
        }),
        switchMap((review) =>
          this.recompute(review.targetType, review.targetId).pipe(
            // التقييم حُفظ حتى لو فشل تحديث المتوسط؛ يُصحَّح مع التقييم التالي.
            catchError(() => of(null)),
            map(() => review),
          ),
        ),
      );
  }

  /**
   * يعيد حساب ratingAvg و ratingCount من كل التقييمات (بعد إضافة، أو حذف من الأدمن).
   * تقييم النشاط التجاري والباقة يُحسب عند العرض، فلا شيء يُخزَّن لهما. [ملحق §12.1]
   */
  recompute(targetType: ReviewTargetType, targetId: string): Observable<RatingSummary> {
    return this.api.getAll({ targetType, targetId }).pipe(
      map(ratingSummary),
      switchMap((s) => {
        const changes = { ratingAvg: s.avg, ratingCount: s.count };
        if (targetType === 'product') {
          return this.productsApi.patch(targetId, changes).pipe(map(() => s));
        }
        if (targetType === 'service') {
          return this.servicesApi.patch(targetId, changes).pipe(map(() => s));
        }
        return of(s);
      }),
    );
  }

  private requestApi(kind: RequestKind): BaseApiService<AnyRequest> {
    const apis = { order: this.ordersApi, rental: this.rentalsApi, booking: this.bookingsApi };
    return apis[kind] as unknown as BaseApiService<AnyRequest>;
  }
}
