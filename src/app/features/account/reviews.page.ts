import { Component, computed, effect, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { catchError, filter, forkJoin, map, Observable, of, switchMap } from 'rxjs';
import { Package, Product, Review, ServiceItem, User } from '../../core/models';
import {
  PackagesApiService,
  ProductsApiService,
  ServicesApiService,
  UsersApiService,
} from '../../core/services/api';
import { AuthService } from '../../core/services/auth.service';
import { ReviewService, ReviewTargetType } from '../../core/services/review.service';
import { ToastService } from '../../core/services/toast.service';
import { openConfirmDialog } from '../../shared/components/confirm-dialog/confirm-dialog.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { KitPagerComponent } from '../../shared/admin-kit/kit-pager.component';
import { StarRatingComponent } from '../../shared/components/star-rating/star-rating.component';
import { ImageFallbackDirective } from '../../shared/directives/image-fallback.directive';
import { LocalDatePipe } from '../../shared/pipes/local-date.pipe';

type TypeFilter = 'all' | ReviewTargetType;

/** ما يُعرض عن العنصر المُقيَّم. available = false: حُذف من المنصّة. */
interface TargetInfo {
  name: string;
  image?: string;
  link: unknown[] | null;
}

const COMMENT_MAX = 1000;

/**
 * تقييماتي: كل تقييمات العميل للمنتجات والخدمات والشركات والباقات، مع التعديل والحذف.
 * [الدليل: 40. My Reviews]
 */
@Component({
  selector: 'app-my-reviews-page',
  imports: [
    FormsModule,
    RouterLink,
    MatButtonModule,
    MatButtonToggleModule,
    MatIconModule,
    TranslatePipe,
    EmptyStateComponent,
    KitPagerComponent,
    StarRatingComponent,
    ImageFallbackDirective,
    LocalDatePipe,
  ],
  templateUrl: './reviews.page.html',
  styleUrl: './reviews.page.scss',
})
export class MyReviewsPage implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly reviewService = inject(ReviewService);
  private readonly productsApi = inject(ProductsApiService);
  private readonly servicesApi = inject(ServicesApiService);
  private readonly packagesApi = inject(PackagesApiService);
  private readonly usersApi = inject(UsersApiService);
  private readonly toast = inject(ToastService);
  private readonly dialog = inject(MatDialog);

  protected readonly commentMax = COMMENT_MAX;
  protected readonly types: TypeFilter[] = ['all', 'product', 'service', 'business', 'package'];
  protected readonly typeFilter = signal<TypeFilter>('all');
  protected readonly pageSize = 6;
  protected readonly page = signal(1);

  protected readonly reviews = signal<Review[]>([]);
  private readonly targets = signal<Map<string, TargetInfo>>(new Map());
  protected readonly loaded = signal(false);
  protected readonly failed = signal(false);

  /** التقييم قيد التعديل ونسخته المؤقتة. */
  protected readonly editingId = signal<string | null>(null);
  protected readonly draftRating = signal(0);
  protected readonly draftComment = signal('');
  protected readonly busyId = signal<string | null>(null);

  protected readonly counts = computed(() => {
    const c: Record<TypeFilter, number> = {
      all: 0,
      product: 0,
      service: 0,
      business: 0,
      package: 0,
    };
    for (const r of this.reviews()) {
      c.all++;
      c[r.targetType]++;
    }
    return c;
  });

  protected readonly visible = computed(() => {
    const t = this.typeFilter();
    return t === 'all' ? this.reviews() : this.reviews().filter((r) => r.targetType === t);
  });
  protected readonly paged = computed(() => {
    const start = (this.page() - 1) * this.pageSize;
    return this.visible().slice(start, start + this.pageSize);
  });

  /** متوسط النجوم التي أعطاها العميل. */
  protected readonly averageGiven = computed(() => {
    const list = this.reviews();
    if (!list.length) return 0;
    return Math.round((list.reduce((s, r) => s + r.rating, 0) / list.length) * 10) / 10;
  });

  constructor() {
    effect(() => {
      this.visible();
      this.page.set(1);
    });
  }

  ngOnInit(): void {
    const user = this.auth.currentUser();
    if (!user) return;
    this.reviewService
      .mine(user.id)
      .pipe(
        switchMap((reviews) =>
          this.loadTargets(reviews).pipe(map((targets) => ({ reviews, targets }))),
        ),
      )
      .subscribe({
        next: ({ reviews, targets }) => {
          this.reviews.set(reviews);
          this.targets.set(targets);
          this.loaded.set(true);
        },
        error: () => this.failed.set(true),
      });
  }

  /** يجلب أسماء العناصر المُقيَّمة وصورها. فشل نوع لا يمنع عرض الباقي. */
  private loadTargets(reviews: Review[]): Observable<Map<string, TargetInfo>> {
    const ids = (t: ReviewTargetType) => [
      ...new Set(reviews.filter((r) => r.targetType === t).map((r) => r.targetId)),
    ];
    const list = <T>(needed: boolean, src: Observable<T[]>) =>
      needed ? src.pipe(catchError(() => of([] as T[]))) : of([] as T[]);
    const businessIds = ids('business');
    return forkJoin({
      products: list<Product>(ids('product').length > 0, this.productsApi.getAll()),
      services: list<ServiceItem>(ids('service').length > 0, this.servicesApi.getAll()),
      packages: list<Package>(ids('package').length > 0, this.packagesApi.getAll()),
      businesses: businessIds.length
        ? forkJoin(
            businessIds.map((id) =>
              this.usersApi.getById(id).pipe(catchError(() => of(null as User | null))),
            ),
          )
        : of([] as (User | null)[]),
    }).pipe(
      map(({ products, services, packages, businesses }) => {
        const m = new Map<string, TargetInfo>();
        for (const p of products) {
          m.set(`product:${p.id}`, { name: p.name, image: p.images[0], link: ['/products', p.id] });
        }
        for (const s of services) {
          const base =
            s.type === 'venue' ? '/venues' : s.type === 'catering' ? '/catering' : '/services';
          m.set(`service:${s.id}`, { name: s.name, image: s.images[0], link: [base, s.id] });
        }
        for (const k of packages) {
          m.set(`package:${k.id}`, { name: k.name, image: k.images[0], link: ['/packages', k.id] });
        }
        for (const u of businesses) {
          if (!u) continue;
          m.set(`business:${u.id}`, {
            name: u.business?.name ?? u.fullName,
            image: u.business?.logoUrl || u.business?.coverUrl,
            link: ['/businesses', u.id],
          });
        }
        return m;
      }),
    );
  }

  protected target(r: Review): TargetInfo | undefined {
    return this.targets().get(`${r.targetType}:${r.targetId}`);
  }

  protected startEdit(r: Review): void {
    this.editingId.set(r.id);
    this.draftRating.set(r.rating);
    this.draftComment.set(r.comment ?? '');
  }

  protected cancelEdit(): void {
    this.editingId.set(null);
  }

  protected save(r: Review): void {
    const user = this.auth.currentUser();
    const rating = this.draftRating();
    const comment = this.draftComment();
    if (!user || rating < 1 || rating > 5 || comment.length > COMMENT_MAX) return;
    this.busyId.set(r.id);
    this.reviewService.update(r.id, user.id, rating, comment).subscribe({
      next: (saved) => {
        this.reviews.update((list) => list.map((x) => (x.id === saved.id ? saved : x)));
        this.editingId.set(null);
        this.busyId.set(null);
        this.toast.success('myReviews.updated');
      },
      error: () => {
        this.busyId.set(null);
        this.toast.error('errors.generic');
      },
    });
  }

  protected remove(r: Review): void {
    const user = this.auth.currentUser();
    if (!user) return;
    openConfirmDialog(this.dialog, {
      title: 'myReviews.deleteTitle',
      message: 'myReviews.deleteMsg',
      params: { name: this.target(r)?.name ?? '' },
      confirmText: 'common.remove',
      danger: true,
    })
      .pipe(
        filter(Boolean),
        switchMap(() => {
          this.busyId.set(r.id);
          return this.reviewService.remove(r.id, user.id);
        }),
      )
      .subscribe({
        next: () => {
          this.reviews.update((list) => list.filter((x) => x.id !== r.id));
          if (this.editingId() === r.id) this.editingId.set(null);
          this.busyId.set(null);
          this.toast.success('myReviews.deleted');
        },
        error: () => {
          this.busyId.set(null);
          this.toast.error('errors.generic');
        },
      });
  }
}
