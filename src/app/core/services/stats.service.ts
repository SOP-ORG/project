import { inject, Injectable } from '@angular/core';
import { catchError, forkJoin, map, Observable, of, switchMap } from 'rxjs';
import { Booking, Order, Product, Rental, Review, ServiceItem, User, Delivery } from '../models';
import { silentContext } from '../http/http-context';
import {
  BusinessStats,
  businessStats,
  KindedRequest,
  revenueByMonth,
  topItems,
  TopItem,
} from '../utils/stats.utils';
import {
  itemCounts,
  isSupplierReview,
  onTimeDeliveryRate,
  SupplierDirectory,
  requestOwner,
  SupplierScore,
  supplierScore,
  supplierScores,
} from '../utils/supplier-score.utils';
import {
  BookingsApiService,
  DeliveriesApiService,
  OrdersApiService,
  ProductsApiService,
  RentalsApiService,
  ReviewsApiService,
  ServicesApiService,
  UsersApiService,
} from './api';

const SILENT = { context: silentContext() };

/** معرّف المالك (الشركة أو المزوّد) للطلب. */
export function ownerOf(req: KindedRequest): string {
  return requestOwner(req);
}

/** اسم العمل لكل حساب تجاري. */
export function businessNames(users: User[]): Map<string, string> {
  return new Map(users.filter((u) => u.business).map((u) => [u.id, u.business!.name] as const));
}

export interface BusinessOverview {
  requests: KindedRequest[];
  stats: BusinessStats;
  revenueMonthly: { month: string; total: number }[];
  quality: number;
  ratingAvg: number;
  ratingCount: number;
  topItems: TopItem[];
}

export interface PlatformOverview {
  requests: KindedRequest[];
  businessNames: Map<string, string>;
  /** تواريخ إنشاء الحسابات، لرسم الاتجاه الشهري. */
  userDates: string[];
  businessDates: string[];
  users: number;
  pendingBusinesses: number;
  totalRequests: number;
  revenue: number;
  revenueMonthly: { month: string; total: number }[];
  topBusinesses: TopItem[];
}

/**
 * إحصاءات اللوحات والتقارير. قراءة فقط: لا كتابة على MockAPI ولا انتقالات حالة.
 * كل المنطق في stats.utils (مغطى باختبارات)، وهذه الخدمة تجلب وتركّب.
 * [الدليل: StatsService، الميزة 29]
 */
@Injectable({ providedIn: 'root' })
export class StatsService {
  private readonly ordersApi = inject(OrdersApiService);
  private readonly rentalsApi = inject(RentalsApiService);
  private readonly bookingsApi = inject(BookingsApiService);
  private readonly productsApi = inject(ProductsApiService);
  private readonly servicesApi = inject(ServicesApiService);
  private readonly reviewsApi = inject(ReviewsApiService);
  private readonly usersApi = inject(UsersApiService);
  private readonly deliveriesApi = inject(DeliveriesApiService);

  /** درجة مورّد واحد لصفحته العامة. */
  supplierScoreOf(user: User): Observable<SupplierScore> {
    return forkJoin({
      items: this.businessItems(user),
      requests: this.businessRequests(user),
      deliveries: this.businessDeliveries(user),
    }).pipe(
      switchMap(({ items, requests, deliveries }) =>
        this.businessReviews(user, new Set(items.map((i) => i.id))).pipe(
          map((reviews) => {
            const avg = reviews.length
              ? reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length
              : 0;
            const punctual = onTimeDeliveryRate(requests, deliveries);
            return supplierScore(businessStats(requests), avg, reviews.length, punctual);
          }),
        ),
      ),
    );
  }

  /** درجات كل المورّدين المذكورين (لقائمة الشركات). قراءة فقط؛ أي مورد يفشل يُعامل كفارغ. */
  supplierScores(ownerIds: string[]): Observable<Map<string, SupplierScore>> {
    return this.supplierDirectory(ownerIds).pipe(map((d) => d.scores));
  }

  /** درجات المورّدين وعدد عناصر كل منهم (لقائمة الشركات). */
  supplierDirectory(ownerIds: string[]): Observable<SupplierDirectory> {
    const all = <T>(src: Observable<T[]>) => src.pipe(catchError(() => of([] as T[])));
    return forkJoin({
      orders: all(this.ordersApi.getAll(undefined, SILENT)),
      rentals: all(this.rentalsApi.getAll(undefined, SILENT)),
      bookings: all(this.bookingsApi.getAll(undefined, SILENT)),
      reviews: all(this.reviewsApi.getAll(undefined, SILENT)),
      products: all(this.productsApi.getAll(undefined, SILENT)),
      services: all(this.servicesApi.getAll(undefined, SILENT)),
      deliveries: all(this.deliveriesApi.getAll(undefined, SILENT)),
    }).pipe(
      map(({ orders, rentals, bookings, reviews, products, services, deliveries }) => {
        const requests: KindedRequest[] = [
          ...orders.map((r): KindedRequest => ({ kind: 'order', r })),
          ...rentals.map((r): KindedRequest => ({ kind: 'rental', r })),
          ...bookings.map((r): KindedRequest => ({ kind: 'booking', r })),
        ];
        const itemOwner = new Map<string, string>([
          ...products.map((p) => [p.id, p.companyId] as [string, string]),
          ...services.map((x) => [x.id, x.providerId] as [string, string]),
        ]);
        return {
          scores: supplierScores(ownerIds, requests, reviews, itemOwner, new Date(), deliveries),
          itemCounts: itemCounts(products, services),
        };
      }),
    );
  }

  /** طلبات العمل الموحّدة حسب الدور: الشركة = شراء+تأجير، المزوّد = حجوزات. */
  businessRequests(user: User): Observable<KindedRequest[]> {
    if (user.role === 'Company') {
      return forkJoin([
        this.ordersApi.getAll({ companyId: user.id }, SILENT).pipe(catchError(() => of([]))),
        this.rentalsApi.getAll({ companyId: user.id }, SILENT).pipe(catchError(() => of([]))),
      ]).pipe(
        map(([orders, rentals]) => [
          ...orders.map((r): KindedRequest => ({ kind: 'order', r })),
          ...rentals.map((r): KindedRequest => ({ kind: 'rental', r })),
        ]),
      );
    }
    return this.bookingsApi.getAll({ providerId: user.id }, SILENT).pipe(
      catchError(() => of([])),
      map((bookings) => bookings.map((r): KindedRequest => ({ kind: 'booking', r }))),
    );
  }

  /** عناصر العمل (منتجات الشركة أو خدمات المزوّد). */
  businessItems(user: User): Observable<(Product | ServiceItem)[]> {
    return user.role === 'Company'
      ? this.productsApi.getAll({ companyId: user.id }, SILENT).pipe(catchError(() => of([])))
      : this.servicesApi.getAll({ providerId: user.id }, SILENT).pipe(catchError(() => of([])));
  }

  /** تسليمات المورّد، لحساب الالتزام بالموعد. */
  private businessDeliveries(user: User): Observable<Delivery[]> {
    if (user.role !== 'Company') return of([]);
    return this.deliveriesApi.getAll({ ownerId: user.id }, SILENT).pipe(
      catchError(() => of([])),
      // فلتر MockAPI جزئي، فنطابق المعرّف تماماً.
      map((list) => list.filter((d) => d.ownerId === user.id)),
    );
  }

  /** تقييمات تخص عناصر العمل أو ملفه التجاري. */
  private businessReviews(user: User, itemIds: Set<string>): Observable<Review[]> {
    return this.reviewsApi.getAll(undefined, SILENT).pipe(
      catchError(() => of([])),
      map((reviews) =>
        reviews.filter((rv) =>
          isSupplierReview(rv, user.id, user.role === 'Company' ? 'product' : 'service', itemIds),
        ),
      ),
    );
  }

  overview(user: User): Observable<BusinessOverview> {
    return forkJoin({
      items: this.businessItems(user),
      requests: this.businessRequests(user),
      deliveries: this.businessDeliveries(user),
    }).pipe(
      switchMap(({ items, requests, deliveries }) => {
        const ids = new Set(items.map((i) => i.id));
        return this.businessReviews(user, ids).pipe(
          map((reviews) => this.composeOverview(items, requests, reviews, deliveries)),
        );
      }),
    );
  }

  private composeOverview(
    items: (Product | ServiceItem)[],
    requests: KindedRequest[],
    reviews: Review[],
    deliveries: Delivery[],
  ): BusinessOverview {
    const stats = businessStats(requests);
    const ratingCount = reviews.length;
    const ratingAvg =
      ratingCount > 0 ? reviews.reduce((sum, r) => sum + r.rating, 0) / ratingCount : 0;
    // نفس الدالة التي تعرض الدرجة للعملاء، فلا يختلف الرقمان.
    const punctual = onTimeDeliveryRate(requests, deliveries);
    const quality = supplierScore(stats, ratingAvg, ratingCount, punctual).score;
    const names = new Map(items.map((i) => [i.id, i.name]));
    const itemRows = requests.flatMap((req) => this.itemRows(req, names));
    return {
      requests,
      stats,
      revenueMonthly: revenueByMonth(requests),
      quality,
      ratingAvg: Math.round(ratingAvg * 10) / 10,
      ratingCount,
      topItems: topItems(itemRows),
    };
  }

  /** صفوف العناصر لحساب الأكثر طلباً: بنود الشراء بكمياتها، والتأجير والحجز عنصر واحد لكل طلب. */
  private itemRows(
    { kind, r }: KindedRequest,
    names: Map<string, string>,
  ): { id: string; name: string; count: number }[] {
    if (kind === 'order') {
      return (r as Order).items.map((it) => ({
        id: it.productId,
        name: names.get(it.productId) ?? it.name,
        count: it.quantity,
      }));
    }
    if (kind === 'rental') {
      const x = r as Rental;
      return [{ id: x.productId, name: names.get(x.productId) ?? x.productId, count: x.quantity }];
    }
    const b = r as Booking;
    return [{ id: b.serviceId, name: names.get(b.serviceId) ?? b.serviceId, count: 1 }];
  }

  /** كل المستخدمين وكل الطلبات (للأدمن). قراءة فقط. */
  platformData(): Observable<{ users: User[]; requests: KindedRequest[] }> {
    return forkJoin({
      users: this.usersApi.getAll(undefined, SILENT).pipe(catchError(() => of([]))),
      orders: this.ordersApi.getAll(undefined, SILENT).pipe(catchError(() => of([]))),
      rentals: this.rentalsApi.getAll(undefined, SILENT).pipe(catchError(() => of([]))),
      bookings: this.bookingsApi.getAll(undefined, SILENT).pipe(catchError(() => of([]))),
    }).pipe(
      map(({ users, orders, rentals, bookings }) => ({
        users,
        requests: [
          ...orders.map((r): KindedRequest => ({ kind: 'order', r })),
          ...rentals.map((r): KindedRequest => ({ kind: 'rental', r })),
          ...bookings.map((r): KindedRequest => ({ kind: 'booking', r })),
        ],
      })),
    );
  }

  /** نظرة عامة لمنصّة الأدمن. */
  platformOverview(): Observable<PlatformOverview> {
    return this.platformData().pipe(
      map(({ users, requests }) => {
        const stats = businessStats(requests);
        const names = businessNames(users);
        const bizRows = requests.map((req) => {
          const id = ownerOf(req);
          return { id, name: names.get(id) ?? id, count: 1 };
        });
        return {
          requests,
          businessNames: names,
          userDates: users.map((u) => u.createdAt),
          businessDates: users.filter((u) => u.business).map((u) => u.createdAt),
          users: users.length,
          pendingBusinesses: users.filter((u) => u.business && u.status === 'Pending').length,
          totalRequests: requests.length,
          revenue: stats.revenue,
          revenueMonthly: revenueByMonth(requests),
          topBusinesses: topItems(bizRows),
        };
      }),
    );
  }
}
