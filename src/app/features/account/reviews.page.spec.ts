import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { of, throwError } from 'rxjs';
import { Review } from '../../core/models';
import {
  PackagesApiService,
  ProductsApiService,
  ServicesApiService,
  UsersApiService,
} from '../../core/services/api';
import { AuthService } from '../../core/services/auth.service';
import { ReviewService } from '../../core/services/review.service';
import { ToastService } from '../../core/services/toast.service';
import { MyReviewsPage } from './reviews.page';

const review = (over: Partial<Review>): Review => ({
  id: 'r',
  customerId: 'u1',
  targetType: 'product',
  targetId: 'p1',
  sourceType: 'order',
  sourceId: 'o1',
  rating: 4,
  comment: 'جيد',
  createdAt: '2026-01-01T00:00:00Z',
  ...over,
});

const mine = [
  review({ id: 'r1', rating: 5, comment: 'ممتاز' }),
  review({ id: 'r2', targetType: 'service', targetId: 's1', rating: 3 }),
  review({ id: 'r3', targetType: 'business', targetId: 'c1', rating: 4, comment: '' }),
  review({ id: 'r4', targetId: 'gone', rating: 2 }),
];

function setup(opts: { reviews?: Review[]; confirm?: boolean; updateFails?: boolean } = {}) {
  const calls = { update: [] as unknown[][], remove: [] as unknown[][], toasts: [] as string[] };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideTranslateService(),
      { provide: AuthService, useValue: { currentUser: () => ({ id: 'u1' }) } },
      {
        provide: ReviewService,
        useValue: {
          mine: () => of(opts.reviews ?? mine),
          update: (id: string, uid: string, rating: number, comment: string) => {
            calls.update.push([id, uid, rating, comment]);
            return opts.updateFails
              ? throwError(() => new Error('x'))
              : of(review({ id, rating, comment }));
          },
          remove: (id: string, uid: string) => {
            calls.remove.push([id, uid]);
            return of(review({ id }));
          },
        },
      },
      {
        provide: ProductsApiService,
        useValue: { getAll: () => of([{ id: 'p1', name: 'كرسي', images: ['c.jpg'] }]) },
      },
      {
        provide: ServicesApiService,
        useValue: { getAll: () => of([{ id: 's1', name: 'قاعة', type: 'venue', images: [] }]) },
      },
      { provide: PackagesApiService, useValue: { getAll: () => of([]) } },
      {
        provide: UsersApiService,
        useValue: { getById: () => of({ id: 'c1', fullName: 'x', business: { name: 'شركة' } }) },
      },
      {
        provide: ToastService,
        useValue: {
          success: (k: string) => calls.toasts.push(k),
          error: (k: string) => calls.toasts.push(k),
        },
      },
      {
        provide: MatDialog,
        useValue: { open: () => ({ afterClosed: () => of(opts.confirm ?? true) }) },
      },
    ],
  });
  const fixture = TestBed.createComponent(MyReviewsPage);
  fixture.detectChanges();
  const el: HTMLElement = fixture.nativeElement;
  return { fixture, el, calls };
}

const names = (el: HTMLElement) =>
  [...el.querySelectorAll('.card .name')].map((n) => n.textContent!.trim());

describe('My reviews page', () => {
  it('lists every review with the reviewed item name and link, and type counts', () => {
    const { el } = setup();
    expect(names(el)).toEqual(['كرسي', 'قاعة', 'شركة', 'myReviews.unavailable']);
    const links = [...el.querySelectorAll<HTMLAnchorElement>('a.name')].map((a) =>
      a.getAttribute('href'),
    );
    expect(links).toEqual(['/products/p1', '/venues/s1', '/businesses/c1']);
    // الكل + منتجات + خدمات + شركات (لا باقات)
    expect(el.querySelectorAll('mat-button-toggle').length).toBe(4);
    expect(el.querySelector('.summary')!.textContent).toContain('3.5');
    expect(el.textContent).toContain('myReviews.noComment');
  });

  it('filters by type', () => {
    const { fixture, el } = setup();
    const toggles = el.querySelectorAll<HTMLElement>('mat-button-toggle button');
    toggles[2].click(); // services
    fixture.detectChanges();
    expect(names(el)).toEqual(['قاعة']);
  });

  it('edits a review and shows the new stars and comment', async () => {
    const { fixture, el, calls } = setup();
    el.querySelector<HTMLButtonElement>('.card .actions button')!.click();
    fixture.detectChanges();
    await fixture.whenStable(); // ngModel يكتب القيمة بعد دورة
    const textarea = el.querySelector('textarea')!;
    expect(textarea.value).toBe('ممتاز');
    textarea.value = 'تغيّر رأيي';
    textarea.dispatchEvent(new Event('input'));
    el.querySelectorAll<HTMLButtonElement>('app-star-rating button')[1].click(); // نجمتان
    fixture.detectChanges();
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    expect(calls.update).toEqual([['r1', 'u1', 2, 'تغيّر رأيي']]);
    expect(el.querySelector('textarea')).toBeNull();
    expect(el.querySelector('.card .comment')!.textContent).toContain('تغيّر رأيي');
    expect(calls.toasts).toEqual(['myReviews.updated']);
  });

  it('keeps the editor open when saving fails', () => {
    const { fixture, el, calls } = setup({ updateFails: true });
    el.querySelector<HTMLButtonElement>('.card .actions button')!.click();
    fixture.detectChanges();
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    expect(el.querySelector('textarea')).not.toBeNull();
    expect(calls.toasts).toEqual(['errors.generic']);
  });

  it('deletes only after confirmation', () => {
    const cancelled = setup({ confirm: false });
    cancelled.el.querySelector<HTMLButtonElement>('.card .danger')!.click();
    cancelled.fixture.detectChanges();
    expect(cancelled.calls.remove).toEqual([]);
    expect(names(cancelled.el).length).toBe(4);
    TestBed.resetTestingModule();

    const { fixture, el, calls } = setup();
    el.querySelector<HTMLButtonElement>('.card .danger')!.click();
    fixture.detectChanges();
    expect(calls.remove).toEqual([['r1', 'u1']]);
    expect(names(el)).toEqual(['قاعة', 'شركة', 'myReviews.unavailable']);
    expect(calls.toasts).toEqual(['myReviews.deleted']);
  });

  it('shows an empty state with a link to orders when there are no reviews', () => {
    const { el } = setup({ reviews: [] });
    expect(el.querySelector('app-empty-state')).not.toBeNull();
    expect(el.querySelector('a[href="/me/orders"]')).not.toBeNull();
  });
});
