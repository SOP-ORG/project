import { Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { Router } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { catchError, forkJoin, of } from 'rxjs';
import { Booking, Category, Product, ServiceItem, User } from '../../../core/models';
import {
  CategoriesApiService,
  ProductsApiService,
  ServicesApiService,
  UsersApiService,
} from '../../../core/services/api';
import { LanguageService } from '../../../core/services/language.service';
import { businessNames, StatsService } from '../../../core/services/stats.service';
import { localDayOf } from '../../../core/utils/date.utils';
import {
  effectiveStatus,
  KindedRequest,
  netAmount,
  StatusBucket,
  statusBucket,
} from '../../../core/utils/stats.utils';
import {
  DataTableComponent,
  TableColumn,
} from '../../../shared/components/data-table/data-table.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';

export type AdminListKind = 'products' | 'services' | 'orders' | 'bookings';
type Row = Record<string, unknown> & { id: string; link?: unknown[]; bucket?: StatusBucket };
type BucketFilter = StatusBucket | 'all';

const BUCKETS: BucketFilter[] = [
  'all',
  'pending',
  'active',
  'completed',
  'rejected',
  'expired',
  'cancelled',
];

function serviceLink(s: ServiceItem): unknown[] {
  const base = s.type === 'venue' ? '/venues' : s.type === 'catering' ? '/catering' : '/services';
  return [base, s.id];
}

/**
 * قوائم الأدمن للقراءة: المنتجات، الخدمات، الطلبات والتأجيرات، الحجوزات.
 * صفحة واحدة تقرأ النوع من data.kind في المسار. بحث وترتيب وصفحات من DataTable،
 * وفلتر حالة للطلبات. الضغط على منتج أو خدمة يفتح صفحته العامة.
 * [الدليل: صفحات الأدمن 54–58] لا تعديل من هنا: الإشراف على المحتوى في /admin/moderation،
 * وتعليق الحساب المخالف في /admin/users.
 */
@Component({
  selector: 'app-admin-list-page',
  imports: [MatButtonToggleModule, TranslatePipe, DataTableComponent, EmptyStateComponent],
  template: `
    <header class="head">
      <h2>{{ 'sidebar.' + kind() | translate }} ({{ visibleRows().length }})</h2>
      @if (isRequests()) {
        <mat-button-toggle-group [value]="bucket()" (change)="bucket.set($event.value)">
          @for (b of buckets; track b) {
            <mat-button-toggle [value]="b">{{
              (b === 'all' ? 'common.all' : 'reports.bucket.' + b) | translate
            }}</mat-button-toggle>
          }
        </mat-button-toggle-group>
      }
    </header>
    @if (loaded()) {
      <app-data-table
        [columns]="columns()"
        [rows]="visibleRows()"
        [pageSize]="15"
        emptyMessage="common.empty"
        (rowClick)="open($event)"
      />
    } @else if (failed()) {
      <app-empty-state icon="cloud_off" message="errors.generic" />
    }
  `,
  styleUrl: '../../owner/owner-list.scss',
})
export class AdminListPage implements OnInit {
  private readonly translate = inject(TranslateService);
  private readonly language = inject(LanguageService);
  private readonly router = inject(Router);
  private readonly stats = inject(StatsService);
  private readonly usersApi = inject(UsersApiService);
  private readonly productsApi = inject(ProductsApiService);
  private readonly servicesApi = inject(ServicesApiService);
  private readonly categoriesApi = inject(CategoriesApiService);

  /** من data.kind في المسار. */
  readonly kind = input.required<AdminListKind>();

  protected readonly buckets = BUCKETS;
  protected readonly bucket = signal<BucketFilter>('all');
  private readonly rows = signal<Row[]>([]);
  protected readonly loaded = signal(false);
  protected readonly failed = signal(false);

  protected readonly isRequests = computed(
    () => this.kind() === 'orders' || this.kind() === 'bookings',
  );
  protected readonly visibleRows = computed(() =>
    this.bucket() === 'all' ? this.rows() : this.rows().filter((r) => r.bucket === this.bucket()),
  );

  protected readonly columns = computed<TableColumn<Row>[]>(() => {
    const t = (k: string) => this.translate.instant(k);
    switch (this.kind()) {
      case 'products':
        return [
          { key: 'name', header: t('listing.name') },
          { key: 'owner', header: t('reports.colBusiness') },
          { key: 'category', header: t('listing.category') },
          { key: 'offer', header: t('adminLists.offer') },
          { key: 'price', header: t('reports.colTotal'), numeric: true },
          { key: 'stock', header: t('adminLists.stock'), numeric: true },
          { key: 'rating', header: t('reports.rating'), numeric: true },
        ];
      case 'services':
        return [
          { key: 'name', header: t('listing.name') },
          { key: 'owner', header: t('reports.colBusiness') },
          { key: 'type', header: t('reports.colKind') },
          { key: 'price', header: t('reports.colTotal'), numeric: true },
          { key: 'rating', header: t('reports.rating'), numeric: true },
        ];
      default:
        return [
          { key: 'id', header: '#' },
          { key: 'kind', header: t('reports.colKind') },
          { key: 'customer', header: t('adminLists.customer') },
          { key: 'owner', header: t('reports.colBusiness') },
          { key: 'status', header: t('reports.colStatus') },
          { key: 'total', header: t('reports.colTotal'), numeric: true },
          { key: 'date', header: t('reports.colDate') },
        ];
    }
  });

  ngOnInit(): void {
    const done = (rows: Row[]) => {
      this.rows.set(rows);
      this.loaded.set(true);
    };
    const fail = () => this.failed.set(true);
    const kind = this.kind();
    if (kind === 'products' || kind === 'services') {
      forkJoin({
        users: this.usersApi.getAll().pipe(catchError(() => of([] as User[]))),
        categories: this.categoriesApi.getAll().pipe(catchError(() => of([] as Category[]))),
        products: kind === 'products' ? this.productsApi.getAll() : of([] as Product[]),
        services: kind === 'services' ? this.servicesApi.getAll() : of([] as ServiceItem[]),
      }).subscribe({
        next: ({ users, categories, products, services }) => {
          const names = businessNames(users);
          const cats = new Map(categories.map((c) => [c.id, c]));
          const catName = (id: string) => {
            const c = cats.get(id);
            return c ? (this.language.lang() === 'en' ? c.nameEn : c.nameAr) : id;
          };
          done(
            kind === 'products'
              ? products.map((p) => ({
                  id: p.id,
                  link: ['/products', p.id],
                  name: p.name,
                  owner: names.get(p.companyId) ?? p.companyId,
                  category: catName(p.categoryId),
                  offer: this.translate.instant('offer.' + p.offerType),
                  price: p.salePrice ?? p.dailyPrice ?? 0,
                  stock: p.totalQuantity - p.soldQuantity,
                  rating: p.ratingAvg ?? 0,
                }))
              : services.map((s) => ({
                  id: s.id,
                  link: serviceLink(s),
                  name: s.name,
                  owner: names.get(s.providerId) ?? s.providerId,
                  type: this.translate.instant(`catalog.${s.type}Title`),
                  price: s.basePrice,
                  rating: s.ratingAvg ?? 0,
                })),
          );
        },
        error: fail,
      });
      return;
    }
    this.stats.platformData().subscribe({
      next: ({ users, requests }) => {
        const owners = businessNames(users);
        const people = new Map(users.map((u) => [u.id, u.fullName]));
        const wanted = requests.filter((x: KindedRequest) =>
          kind === 'bookings' ? x.kind === 'booking' : x.kind !== 'booking',
        );
        done(
          wanted
            .map((x): Row => {
              const ownerId =
                x.kind === 'booking'
                  ? (x.r as Booking).providerId
                  : (x.r as { companyId: string }).companyId;
              return {
                id: x.r.id,
                kind: this.translate.instant(`events.kind.${x.kind}`),
                customer: people.get(x.r.customerId) ?? x.r.customerId,
                owner: owners.get(ownerId) ?? ownerId,
                status: this.translate.instant(`status.${effectiveStatus(x.r)}`),
                bucket: statusBucket(effectiveStatus(x.r)),
                total: netAmount(x),
                date: localDayOf(x.r.createdAt),
              };
            })
            .sort((a, b) => String(b['date']).localeCompare(String(a['date']))),
        );
      },
      error: fail,
    });
  }

  protected open(row: Row): void {
    if (row.link) void this.router.navigate(row.link);
  }
}
