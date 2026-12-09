import { inject, Injectable } from '@angular/core';
import { forkJoin, map, Observable, switchMap, throwError } from 'rxjs';
import { Order, Product, Rental, ServiceItem } from '../models';
import { nowIso, todayLocal } from '../utils/date.utils';
import { FlowError } from '../utils/request.utils';
import { holdsCapacity, isOpen } from '../utils/status.utils';
import {
  BookingsApiService,
  OrdersApiService,
  ProductsApiService,
  RentalsApiService,
  ServicesApiService,
} from './api';
import {
  availableForPeriod,
  availableForSale,
  effectiveRentalEnd,
  pendingSaleQty,
} from './availability.service';

/** حقول يحددها النظام لا النموذج. */
type SystemFields =
  'id' | 'companyId' | 'soldQuantity' | 'qrCode' | 'ratingAvg' | 'ratingCount' | 'createdAt';
export type ProductInput = Omit<Product, SystemFields>;
export type ServiceInput = Omit<
  ServiceItem,
  'id' | 'providerId' | 'ratingAvg' | 'ratingCount' | 'createdAt'
>;

/** رمز QR فريد للمنتج: يُطبع على المعدات ويُمسح عند التسليم والإرجاع. */
export function newQrCode(companyId: string, random: () => number = Math.random): string {
  return `P-${companyId}-${Date.now().toString(36)}${Math.floor(random() * 1e6).toString(36)}`.toUpperCase();
}

export interface InventoryRow {
  product: Product;
  /** مستأجر الآن (تأجيرات حاجزة تغطي اليوم). */
  rentedToday: number;
  /** محجوز لطلبات شراء لم تُدفع بعد. */
  reservedForSale: number;
  availableToday: number;
  availableForSale: number;
  /** تنبيه: أقل من 20% من الكمية متاح للبيع. */
  low: boolean;
}

/** صف المخزون لمنتج واحد بنفس دوال التوفّر المستخدمة في الطلبات. [الدليل §3 + ملحق §5] */
export function inventoryRow(
  p: Product,
  rentals: Rental[],
  orders: Order[],
  now: Date = new Date(),
): InventoryRow {
  const today = todayLocal(now);
  const reservedForSale = pendingSaleQty(p.id, orders, now);
  // يُحسب من التأجيرات نفسها، لا بالطرح، حتى لا تظهر الكمية كلها مؤجَّرة خارج فترة التوفّر.
  const rentedToday = rentals
    .filter((r) => r.productId === p.id && holdsCapacity(r, now))
    .filter((r) => r.startDate <= today && today <= effectiveRentalEnd(r, today))
    .reduce((sum, r) => sum + r.quantity, 0);
  const availableToday =
    p.offerType === 'sale' ? 0 : availableForPeriod(p, rentals, orders, today, today, { now });
  const forSale = availableForSale(p, rentals, orders, { now });
  return {
    product: p,
    rentedToday,
    reservedForSale,
    availableToday,
    availableForSale: forSale,
    low: p.totalQuantity > 0 && forSale / p.totalQuantity < 0.2,
  };
}

/**
 * إدارة منتجات الشركة وخدمات المزوّد: إنشاء وتعديل وحذف ومخزون.
 * الحذف مرفوض إن كان على العنصر طلب مفتوح، حتى لا تنكسر الطلبات القائمة.
 */
@Injectable({ providedIn: 'root' })
export class ListingService {
  private readonly productsApi = inject(ProductsApiService);
  private readonly servicesApi = inject(ServicesApiService);
  private readonly ordersApi = inject(OrdersApiService);
  private readonly rentalsApi = inject(RentalsApiService);
  private readonly bookingsApi = inject(BookingsApiService);

  // ===== المنتجات =====

  myProducts(companyId: string): Observable<Product[]> {
    return this.productsApi
      .getAll({ companyId })
      .pipe(map((list) => [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt))));
  }

  createProduct(companyId: string, input: ProductInput): Observable<Product> {
    if (!input.deliveryCompanyIds?.length) {
      return throwError(() => new FlowError('NO_DELIVERY_COMPANY'));
    }
    return this.productsApi.create({
      ...input,
      companyId,
      soldQuantity: 0,
      qrCode: newQrCode(companyId),
      ratingAvg: 0,
      ratingCount: 0,
      createdAt: nowIso(),
    });
  }

  /** التعديل يحافظ على حقول النظام، ولا يقبل كمية أقل من المباع. */
  updateProduct(id: string, companyId: string, input: ProductInput): Observable<Product> {
    if (!input.deliveryCompanyIds?.length) {
      return throwError(() => new FlowError('NO_DELIVERY_COMPANY'));
    }
    return this.productsApi.patch(id, input, (current) => {
      if (current.companyId !== companyId) throw new FlowError('NOT_ALLOWED');
      if (input.totalQuantity < current.soldQuantity) throw new FlowError('QUANTITY_BELOW_SOLD');
    });
  }

  deleteProduct(p: Product): Observable<Product> {
    return forkJoin({
      orders: this.ordersApi.getAll({ companyId: p.companyId }),
      rentals: this.rentalsApi.getAll({ productId: p.id }),
    }).pipe(
      switchMap(({ orders, rentals }) => {
        const busy =
          orders.some((o) => isOpen(o) && o.items.some((i) => i.productId === p.id)) ||
          rentals.some((r) => isOpen(r));
        return busy
          ? throwError(() => new FlowError('HAS_OPEN_REQUESTS'))
          : this.productsApi.delete(p.id);
      }),
    );
  }

  inventory(companyId: string, now: Date = new Date()): Observable<InventoryRow[]> {
    return forkJoin({
      products: this.myProducts(companyId),
      orders: this.ordersApi.getAll({ companyId }),
      rentals: this.rentalsApi.getAll({ companyId }),
    }).pipe(
      map(({ products, orders, rentals }) =>
        products.map((p) => inventoryRow(p, rentals, orders, now)),
      ),
    );
  }

  // ===== الخدمات =====

  myServices(providerId: string): Observable<ServiceItem[]> {
    return this.servicesApi
      .getAll({ providerId })
      .pipe(map((list) => [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt))));
  }

  createService(providerId: string, input: ServiceInput): Observable<ServiceItem> {
    return this.servicesApi.create({
      ...input,
      providerId,
      ratingAvg: 0,
      ratingCount: 0,
      createdAt: nowIso(),
    });
  }

  updateService(id: string, providerId: string, input: ServiceInput): Observable<ServiceItem> {
    return this.servicesApi.patch(id, input, (current) => {
      if (current.providerId !== providerId) throw new FlowError('NOT_ALLOWED');
    });
  }

  deleteService(s: ServiceItem): Observable<ServiceItem> {
    return this.bookingsApi
      .getAll({ serviceId: s.id })
      .pipe(
        switchMap((bookings) =>
          bookings.some((b) => isOpen(b))
            ? throwError(() => new FlowError('HAS_OPEN_REQUESTS'))
            : this.servicesApi.delete(s.id),
        ),
      );
  }
}
