import { inject, Injectable, signal } from '@angular/core';
import { forkJoin, map, Observable, of, switchMap, tap, throwError } from 'rxjs';
import { Category, Package, Product, RequestKind, ServiceItem, User } from '../models';
import { FlowError } from '../utils/request.utils';
import { NamedItem } from '../utils/secretary.utils';
import { AccountAdminService } from './account-admin.service';
import { ListingService } from './listing.service';
import { CategoriesApiService, UsersApiService } from './api';
import { PackageService } from './package.service';
import { ORDER_PAYMENT_HOURS, RequestFlowService } from './request-flow.service';
import { StatsService } from './stats.service';

export type SecretaryRole = 'Company' | 'ServiceProvider' | 'Admin';

/** عنصر يملكه المستخدم ويمكن حذفه: منتج، خدمة أو باقة. */
export interface OwnedItem extends NamedItem {
  type: 'product' | 'service' | 'package';
  ref: Product | ServiceItem | Package;
}

/** حساب (غير أدمن) يمكن للأدمن تعليقه. */
export interface AccountItem extends NamedItem {
  user: User;
}

/** شيء ينتظر قراراً: طلب (شراء/تأجير/حجز) أو حساب عمل جديد (للأدمن). */
export interface PendingItem extends NamedItem {
  type: 'request' | 'business';
  kind?: RequestKind;
  user?: User;
  createdAt: string;
}

/** صفحات «إنشاء» لكل دور: تفتح نموذجاً فارغاً تملؤه السكرتيرة مما قاله المستخدم. */
export const CREATE_PAGES: Record<SecretaryRole, { path: string; what: string }[]> = {
  Company: [
    { path: '/company/products/new', what: 'a new product (sale or rental equipment)' },
    { path: '/company/packages/new', what: 'a new package' },
  ],
  ServiceProvider: [
    { path: '/provider/services/new', what: 'a new service' },
    { path: '/provider/packages/new', what: 'a new package' },
  ],
  Admin: [],
};

/**
 * ما تنفّذه السكرتيرة فعلياً عبر خدمات المنصة نفسها (بنفس قواعدها وفحوصاتها): حذف منتج/خدمة/باقة،
 * قبول أو رفض طلب، واعتماد أو رفض حساب عمل. كل الأفعال المؤثرة تمرّ بسؤال تأكيد قبل التنفيذ.
 */
@Injectable({ providedIn: 'root' })
export class SecretaryActionsService {
  private readonly listing = inject(ListingService);
  private readonly packages = inject(PackageService);
  private readonly flow = inject(RequestFlowService);
  private readonly stats = inject(StatsService);
  private readonly accounts = inject(AccountAdminService);
  private readonly usersApi = inject(UsersApiService);
  private readonly categoriesApi = inject(CategoriesApiService);

  /** يزيد بعد كل فعل ينفّذه السكرتير، فتعيد صفحات الأدمن المفتوحة تحميل قوائمها دون ريفرش. */
  readonly changed = signal(0);
  private bump = () => this.changed.update((n) => n + 1);

  /** منتجاتي/خدماتي وباقاتي. */
  ownedItems(user: User, role: SecretaryRole): Observable<OwnedItem[]> {
    if (role === 'Admin') return of([]);
    const mainItems$: Observable<OwnedItem[]> =
      role === 'Company'
        ? this.listing
            .myProducts(user.id)
            .pipe(map((list) => list.map((p) => ({ id: p.id, name: p.name, type: 'product' as const, ref: p }))))
        : this.listing
            .myServices(user.id)
            .pipe(map((list) => list.map((s) => ({ id: s.id, name: s.name, type: 'service' as const, ref: s }))));
    const packages$: Observable<OwnedItem[]> = this.packages
      .mine(user.id)
      .pipe(map((list) => list.map((p) => ({ id: p.id, name: p.name, type: 'package' as const, ref: p }))));
    return forkJoin([mainItems$, packages$]).pipe(map(([a, b]) => [...a, ...b]));
  }

  remove(item: OwnedItem): Observable<unknown> {
    switch (item.type) {
      case 'product':
        return this.listing.deleteProduct(item.ref as Product);
      case 'service':
        return this.listing.deleteService(item.ref as ServiceItem);
      default:
        return this.packages.remove(item.ref as Package);
    }
  }

  /** ما ينتظر قراراً، الأقدم أولاً. الاسم يُعرض للمستخدم عند الاختيار بين عدة عناصر. */
  pending(user: User, role: SecretaryRole): Observable<PendingItem[]> {
    if (role === 'Admin') {
      return this.accounts.businesses().pipe(
        map((list) =>
          list
            .filter((u) => u.status === 'Pending')
            .map((u): PendingItem => ({
              id: u.id,
              name: u.business?.name || u.fullName,
              type: 'business',
              user: u,
              createdAt: u.createdAt,
            }))
            .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
        ),
      );
    }
    return this.stats.businessRequests(user).pipe(
      map((list) =>
        list
          .filter((x) => x.r.status === 'Pending')
          .map((x): PendingItem => ({
            id: x.r.id,
            name: requestTitle(x.r),
            type: 'request',
            kind: x.kind,
            createdAt: x.r.createdAt,
          }))
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
      ),
    );
  }

  approve(p: PendingItem): Observable<unknown> {
    const run$: Observable<unknown> =
      p.type === 'business'
        ? this.accounts.approve(p.user!)
        : this.flow.approve(p.kind!, p.id, ORDER_PAYMENT_HOURS);
    return run$.pipe(tap(this.bump));
  }

  reject(p: PendingItem, reason: string): Observable<unknown> {
    const run$: Observable<unknown> =
      p.type === 'business'
        ? this.accounts.reject(p.user!, reason)
        : this.flow.reject(p.kind!, p.id, reason);
    return run$.pipe(tap(this.bump));
  }

  /** كل الحسابات ما عدا الأدمن، باسم النشاط التجاري أو الاسم الشخصي. */
  accountList(): Observable<AccountItem[]> {
    return this.usersApi.getAll().pipe(
      map((list) =>
        list
          .filter((u) => u.role !== 'Admin')
          .map((u): AccountItem => ({ id: u.id, name: (u.business?.name || u.fullName || '').trim(), user: u }))
          .filter((a) => a.name),
      ),
    );
  }

  /** تعليق حساب بنفس قواعد صفحة الأدمن. يعيد قراءة الحساب أولاً: لا أدمن ولا غير المعتمد. */
  suspend(item: AccountItem): Observable<unknown> {
    return this.usersApi.getById(item.id).pipe(
      switchMap((u) => {
        if (u.role === 'Admin') return throwError(() => new FlowError('ADMIN_PROTECTED'));
        if (u.status !== 'Approved') return throwError(() => new FlowError('INVALID_TRANSITION'));
        return this.accounts.suspend(u);
      }),
      tap(this.bump),
    );
  }

  categoryList(): Observable<Category[]> {
    return this.categoriesApi.getAll();
  }

  addCategory(data: Pick<Category, 'nameAr' | 'nameEn' | 'appliesTo'>): Observable<Category> {
    return this.categoriesApi.create(data).pipe(tap(this.bump));
  }
}

/** عنوان مقروء للطلب: أول بند فيه، أو رقمه المختصر. */
function requestTitle(r: unknown): string {
  const x = r as { items?: { name?: string; productName?: string }[]; serviceName?: string; productName?: string; id: string };
  return x.items?.[0]?.name ?? x.items?.[0]?.productName ?? x.serviceName ?? x.productName ?? `#${x.id}`;
}
