import { inject, Injectable } from '@angular/core';
import { forkJoin, map, Observable } from 'rxjs';
import { Category, Product, ServiceItem, ServiceType, User } from '../models';
import { hasDeliveryCompanies } from '../utils/delivery.utils';
import {
  CategoriesApiService,
  ProductsApiService,
  ServicesApiService,
  UsersApiService,
} from './api';

export interface Catalog<T> {
  items: T[];
  owners: Map<string, User>;
  categories: Category[];
}

/**
 * القوائم العامة: تعرض فقط عناصر الشركات والمزوّدين المعتمدين. [ملحق §3.1]
 * (الحساب المعلّق أو قيد المراجعة تختفي عناصره من التصفّح.)
 */
@Injectable({ providedIn: 'root' })
export class CatalogService {
  private readonly usersApi = inject(UsersApiService);
  private readonly productsApi = inject(ProductsApiService);
  private readonly servicesApi = inject(ServicesApiService);
  private readonly categoriesApi = inject(CategoriesApiService);

  /** الشركات والمزوّدون المعتمدون، مفهرسون بالمعرّف. */
  approvedOwners(): Observable<Map<string, User>> {
    return this.usersApi
      .getAll({ status: 'Approved' })
      .pipe(
        map(
          (users) =>
            new Map(
              users
                .filter((u) => u.role === 'Company' || u.role === 'ServiceProvider')
                .map((u) => [u.id, u]),
            ),
        ),
      );
  }

  products(): Observable<Catalog<Product>> {
    return forkJoin({
      items: this.productsApi.getAll(),
      owners: this.approvedOwners(),
      categories: this.categoriesApi.getAll({ appliesTo: 'product' }),
    }).pipe(
      map((c) => ({
        ...c,
        // منتج بلا شركات توصيل لا يُعرض: لا يمكن توصيله. المنتجات القديمة تعود بعد اختيار شركات.
        items: c.items.filter((p) => c.owners.has(p.companyId) && hasDeliveryCompanies(p)),
      })),
    );
  }

  services(type: ServiceType): Observable<Catalog<ServiceItem>> {
    return forkJoin({
      items: this.servicesApi.getAll({ type }),
      owners: this.approvedOwners(),
      categories: this.categoriesApi.getAll({ appliesTo: type }),
    }).pipe(map((c) => ({ ...c, items: c.items.filter((s) => c.owners.has(s.providerId)) })));
  }
}

/** بحث نصي بسيط في الاسم والوصف والكلمات المفتاحية (بدون حساسية لحالة الأحرف). */
export function matchesText(text: string, ...fields: (string | string[] | undefined)[]): boolean {
  const q = text.trim().toLowerCase();
  if (!q) return true;
  return fields.some((f) => (Array.isArray(f) ? f.join(' ') : (f ?? '')).toLowerCase().includes(q));
}
