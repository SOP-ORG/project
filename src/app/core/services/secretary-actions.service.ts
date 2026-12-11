import { inject, Injectable } from '@angular/core';
import { forkJoin, map, Observable, of, switchMap } from 'rxjs';
import { Package, Product, RequestKind, ServiceItem, User } from '../models';
import { NamedItem } from '../utils/secretary.utils';
import { AccountAdminService } from './account-admin.service';
import { ListingService } from './listing.service';
import { PackageService } from './package.service';
import { ORDER_PAYMENT_HOURS, RequestFlowService } from './request-flow.service';
import { StatsService } from './stats.service';

export type SecretaryRole = 'Company' | 'ServiceProvider' | 'Admin';

/** عنصر يملكه المستخدم ويمكن حذفه: منتج، خدمة أو باقة. */
export interface OwnedItem extends NamedItem {
  type: 'product' | 'service' | 'package';
  ref: Product | ServiceItem | Package;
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
    return p.type === 'business'
      ? this.accounts.approve(p.user!)
      : this.flow.approve(p.kind!, p.id, ORDER_PAYMENT_HOURS);
  }

  reject(p: PendingItem, reason: string): Observable<unknown> {
    return p.type === 'business'
      ? this.accounts.reject(p.user!, reason)
      : this.flow.reject(p.kind!, p.id, reason);
  }
}

/** عنوان مقروء للطلب: أول بند فيه، أو رقمه المختصر. */
function requestTitle(r: unknown): string {
  const x = r as { items?: { name?: string; productName?: string }[]; serviceName?: string; productName?: string; id: string };
  return x.items?.[0]?.name ?? x.items?.[0]?.productName ?? x.serviceName ?? x.productName ?? `#${x.id}`;
}
