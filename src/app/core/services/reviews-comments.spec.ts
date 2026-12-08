import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Comment, Order, Review } from '../models';
import { buildCommentTree, CommentService, toggleLikeIn } from './comment.service';
import { isDuplicateReview, ratingSummary, ReviewService, reviewTargetsOf } from './review.service';

const api = environment.api;

const order: Order = {
  id: 'o1',
  customerId: 'u1',
  companyId: 'c1',
  items: [
    { productId: 'p1', name: 'كرسي', quantity: 2, unitPrice: 5 },
    { productId: 'p2', name: 'طاولة', quantity: 1, unitPrice: 20 },
  ],
  addressId: 'a1',
  deliveryFee: 0,
  totalCost: 30,
  status: 'Completed',
  paidAt: '2026-01-01T00:00:00Z',
  createdAt: '2026-01-01T00:00:00Z',
} as Order;

const review = (over: Partial<Review>): Review => ({
  id: 'x',
  customerId: 'u1',
  targetType: 'product',
  targetId: 'p1',
  sourceType: 'order',
  sourceId: 'o1',
  rating: 5,
  comment: '',
  createdAt: '2026-01-01T00:00:00Z',
  ...over,
});

describe('review rules [الدليل §8 + ملحق §12.1]', () => {
  it('lets the customer review every product in the order and the business', () => {
    expect(reviewTargetsOf('order', order).map((t) => `${t.targetType}:${t.targetId}`)).toEqual([
      'product:p1',
      'product:p2',
      'business:c1',
    ]);
  });

  it('allows the same product again on a different request, but not twice on one', () => {
    const existing = [review({})];
    const target = { targetType: 'product' as const, targetId: 'p1' };
    expect(isDuplicateReview(existing, 'u1', target, 'o1')).toBe(true);
    expect(isDuplicateReview(existing, 'u1', target, 'o2')).toBe(false);
  });

  it('averages to one decimal', () => {
    expect(ratingSummary([{ rating: 5 }, { rating: 4 }, { rating: 4 }])).toEqual({
      avg: 4.3,
      count: 3,
    });
    expect(ratingSummary([])).toEqual({ avg: 0, count: 0 });
  });
});

describe('comment rules', () => {
  const c = (id: string, createdAt: string, parentId?: string): Comment => ({
    id,
    userId: 'u',
    userName: 'n',
    targetType: 'product',
    targetId: 'p1',
    parentId,
    text: id,
    likes: [],
    createdAt,
  });

  it('shows newest comments first with their replies in time order', () => {
    const tree = buildCommentTree([
      c('a', '2026-01-01T01:00:00Z'),
      c('b', '2026-01-02T01:00:00Z'),
      c('a2', '2026-01-03T01:00:00Z', 'a'),
      c('a1', '2026-01-02T05:00:00Z', 'a'),
    ]);
    expect(tree.map((n) => [n.comment.id, n.replies.map((r) => r.id)])).toEqual([
      ['b', []],
      ['a', ['a1', 'a2']],
    ]);
  });

  it('toggles a like on and off', () => {
    expect(toggleLikeIn(['x'], 'u')).toEqual(['x', 'u']);
    expect(toggleLikeIn(['x', 'u'], 'u')).toEqual(['x']);
    expect(toggleLikeIn(undefined, 'u')).toEqual(['u']);
  });
});

describe('ReviewService + CommentService (HTTP)', () => {
  let reviews: ReviewService;
  let comments: CommentService;
  let http: HttpTestingController;
  const flushGet = (url: string, body: object) =>
    http
      .match((r) => r.method === 'GET' && r.url === url)
      .forEach((r: TestRequest) => r.flush(body));

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    reviews = TestBed.inject(ReviewService);
    comments = TestBed.inject(CommentService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('saves the review and recomputes the product rating from all reviews', async () => {
    const result = firstValueFrom(
      reviews.create('u1', 'order', 'o1', { targetType: 'product', targetId: 'p1' }, 3, ' جيد '),
    );
    flushGet(`${api.orders}/o1`, order);
    flushGet(api.reviews, []);
    const post = http.expectOne({ method: 'POST', url: api.reviews });
    expect(post.request.body).toMatchObject({
      sourceId: 'o1',
      sourceType: 'order',
      rating: 3,
      comment: 'جيد',
    });
    post.flush({ id: 'r9', ...post.request.body });

    flushGet(api.reviews, [review({ rating: 5, sourceId: 'o0' }), review({ id: 'r9', rating: 3 })]);
    flushGet(`${api.products}/p1`, { id: 'p1', name: 'كرسي', ratingAvg: 5, ratingCount: 1 });
    const put = http.expectOne({ method: 'PUT', url: `${api.products}/p1` });
    expect(put.request.body).toMatchObject({ ratingAvg: 4, ratingCount: 2, name: 'كرسي' });
    put.flush(put.request.body);
    expect((await result).id).toBe('r9');
  });

  it('refuses a review on a request that is not completed', async () => {
    const result = firstValueFrom(
      reviews.create('u1', 'order', 'o1', { targetType: 'product', targetId: 'p1' }, 5, ''),
    );
    flushGet(`${api.orders}/o1`, { ...order, status: 'Delivered' });
    await expect(result).rejects.toThrow('NOT_ALLOWED');
    http.expectNone({ method: 'POST' });
  });

  it('refuses a second review of the same item on the same request', async () => {
    const result = firstValueFrom(
      reviews.create('u1', 'order', 'o1', { targetType: 'product', targetId: 'p1' }, 5, ''),
    );
    flushGet(`${api.orders}/o1`, order);
    flushGet(api.reviews, [review({})]);
    await expect(result).rejects.toThrow('ALREADY_REVIEWED');
    http.expectNone({ method: 'POST' });
  });

  it('toggles a like on the server copy, keeping likes added by others meanwhile', async () => {
    const result = firstValueFrom(comments.toggleLike('c1', 'me'));
    flushGet(`${api.comments}/c1`, { id: 'c1', likes: ['other'] });
    const put = http.expectOne({ method: 'PUT', url: `${api.comments}/c1` });
    expect(put.request.body.likes).toEqual(['other', 'me']);
    put.flush(put.request.body);
    await result;
  });
});
