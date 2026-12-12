import { inject, Injectable } from '@angular/core';
import {
  catchError,
  concatMap,
  forkJoin,
  from,
  map,
  Observable,
  of,
  switchMap,
  throwError,
  toArray,
} from 'rxjs';
import {
  Booking,
  Order,
  Package,
  Product,
  Rental,
  RequestKind,
  RequestLinks,
  RequestStatus,
  ServiceItem,
} from '../models';
import { nowIso } from '../utils/date.utils';
import { commonCompanyIds, setupCost } from '../utils/delivery.utils';
import { allocateProportionally, roundMoney, sumMoney } from '../utils/money.utils';
import { AnyRequest, FlowError, ownerLink } from '../utils/request.utils';
import {
  BookingsApiService,
  OrdersApiService,
  PackagesApiService,
  ProductsApiService,
  RentalsApiService,
  ServicesApiService,
} from './api';
import {
  availableForPeriod,
  availableForSale,
  isSlotAvailable,
  isWithinWorkingHours,
} from './availability.service';
import { NotificationService } from './notification.service';
import {
  calculateBookingCost,
  calculateRentalCost,
  dailyRateOf,
  pricingSnapshotOf,
} from './pricing.service';

// =====================================================================
// الباقات دون مورد جديد: طلب الباقة يتحول إلى طلبات عادية تحمل bundleId واحداً. [ملحق §9]
// شركة بيع → Order واحد. شركة تأجير → Rental لكل بند. مزوّد → Booking لكل خدمة.
// =====================================================================

export type PackageInput = Omit<Package, 'id' | 'ownerId' | 'ownerRole' | 'createdAt'>;

/** ما يدخله العميل في نموذج الباقة المباشر. */
export interface PackageRequestInput {
  addressId?: string; // شركة
  startDate?: string; // شركة تأجير
  endDate?: string;
  date?: string; // مزوّد
  startTime?: string;
  endTime?: string;
  guests?: number;
  location?: string;
  notes?: string;
  /** شركة التوصيل المختارة ورسمها لمدينة العنوان (لباقات الشركات). */
  deliveryCandidateIds?: string[];
  deliveryCity?: string;
  deliveryFee?: number;
  /** التركيب في باقة البيع اختياري. في التأجير إجباري ويُحتسب دائماً. */
  setup?: boolean;
}

/** ما يضاف إلى سعر البنود: رسم التوصيل (مرة للكتلة) واختيار التركيب. */
export interface BundleExtras {
  deliveryFee: number;
  setup: boolean;
}

const NO_EXTRAS: BundleExtras = { deliveryFee: 0, setup: false };

export interface PackageQuote {
  /** التكلفة العادية لكل بند قبل نسبة الباقة. */
  normal: number[];
  /** نصيب كل بند بعد نسبة الباقة (فرق التقريب على الأخير). */
  shares: number[];
  deposit: number;
  deliveryFee: number;
  /** رسم التركيب لكل بند (صفر إن لم يُطلب أو لا يحتاج). */
  setup: number[];
  total: number;
  /** ما يوفّره العميل مقارنة بطلب البنود منفردة. */
  saving: number;
}

/** نوع الطلب الذي تتحول إليه الباقة. */
export function packageKind(pkg: Pick<Package, 'ownerRole' | 'offerType'>): RequestKind {
  if (pkg.ownerRole === 'ServiceProvider') return 'booking';
  return pkg.offerType === 'rent' ? 'rental' : 'order';
}

/** مجموع أسعار البنود منفردة (بيع: salePrice، تأجير: dailyPrice). سقف سعر باقة الشركة. [ملحق §9] */
export function companyItemsValue(
  pkg: Pick<Package, 'items' | 'offerType'>,
  products: Product[],
): number {
  return sumMoney(
    pkg.items.map((i) => {
      const p = products.find((x) => x.id === i.itemId);
      const unit = pkg.offerType === 'rent' ? (p ? dailyRateOf(p) : 0) : p?.salePrice;
      return (unit ?? 0) * i.quantity;
    }),
  );
}

/** رسم التوصيل في الكتلة: رسم شركة التوصيل المختارة مرة واحدة، على أول طلب. [ملحق §4.3] */
export function splitDeliveryFee(fee: number, count: number): number[] {
  return Array.from({ length: count }, (_, i) => (i === 0 ? roundMoney(fee) : 0));
}

/** رسم تركيب كل بند: إجباري في التأجير، واختياري في البيع. */
function setupFees(
  items: Package['items'],
  products: Product[],
  rent: boolean,
  chosen: boolean,
): number[] {
  return items.map((i) =>
    rent || chosen ? setupCost(productOf(products, i.itemId).setupFee, i.quantity) : 0,
  );
}

/** سعر باقة الشركة بيعاً. */
export function quoteSalePackage(
  pkg: Package,
  products: Product[],
  extras: BundleExtras = NO_EXTRAS,
): PackageQuote {
  const normal = pkg.items.map((i) =>
    roundMoney((productOf(products, i.itemId).salePrice ?? 0) * i.quantity),
  );
  const shares = allocateProportionally(roundMoney(pkg.price), normal);
  return finish(normal, shares, 0, extras, setupFees(pkg.items, products, false, extras.setup));
}

/**
 * سعر باقة الشركة تأجيراً: النسبة = price ÷ مجموع (dailyPrice × الكمية)، وتُطبَّق على
 * تكلفة التأجير المحسوبة بالقاعدة الأسبوعية واليومية. التأمين كامل. [ملحق §9]
 */
export function quoteRentPackage(
  pkg: Package,
  products: Product[],
  start: string,
  end: string,
  extras: BundleExtras = NO_EXTRAS,
): PackageQuote {
  const costs = pkg.items.map((i) =>
    calculateRentalCost(pricingSnapshotOf(productOf(products, i.itemId)), start, end, i.quantity),
  );
  const normal = costs.map((c) => c.rentalCost);
  const ratio = ratioOf(pkg.price, companyItemsValue(pkg, products));
  const shares = allocateProportionally(roundMoney(sumMoney(normal) * ratio), normal);
  const deposit = sumMoney(costs.map((c) => c.deposit));
  return finish(normal, shares, deposit, extras, setupFees(pkg.items, products, true, true));
}

/** سعر باقة المزوّد: price هو الإجمالي، يوزَّع بنسبة التكاليف العادية للخدمات. [ملحق §9] */
export function quoteServicePackage(
  pkg: Package,
  services: ServiceItem[],
  choice: { startTime: string; endTime: string; guests: number },
): PackageQuote {
  const normal = pkg.items.map(
    (i) => calculateBookingCost(serviceOf(services, i.itemId), choice).total,
  );
  const shares = allocateProportionally(roundMoney(pkg.price), normal);
  return finish(
    normal,
    shares,
    0,
    NO_EXTRAS,
    normal.map(() => 0),
  );
}

/**
 * سعر متفق عليه (عرض RFQ): سعر البنود = السعر نفسه، يوزَّع بنسبة تكاليفها العادية. [ملحق §10]
 * التوصيل رسم واحد للكتلة كما في الباقات [ملحق §4.3]، والتأمين منفصل لأنه يعود للعميل.
 */
export function quoteExactSale(
  price: number,
  items: Package['items'],
  products: Product[],
  extras: BundleExtras = NO_EXTRAS,
): PackageQuote {
  const normal = items.map((i) =>
    roundMoney((productOf(products, i.itemId).salePrice ?? 0) * i.quantity),
  );
  return finish(
    normal,
    allocateProportionally(roundMoney(price), normal),
    0,
    extras,
    setupFees(items, products, false, extras.setup),
  );
}

export function quoteExactRent(
  price: number,
  items: Package['items'],
  products: Product[],
  start: string,
  end: string,
  extras: BundleExtras = NO_EXTRAS,
): PackageQuote {
  const costs = items.map((i) =>
    calculateRentalCost(pricingSnapshotOf(productOf(products, i.itemId)), start, end, i.quantity),
  );
  const normal = costs.map((c) => c.rentalCost);
  return finish(
    normal,
    allocateProportionally(roundMoney(price), normal),
    sumMoney(costs.map((c) => c.deposit)),
    extras,
    setupFees(items, products, true, true),
  );
}

/** خيارات إنشاء الكتلة: روابط الطلب (باقة أو RFQ)، و exact للسعر المتفق عليه. */
export interface BundleOptions {
  links: RequestLinks;
  /** سعر البنود مطابق لـ pkg.price (عرض RFQ)، بدل نسبة الباقة. */
  exact?: boolean;
}

/** ترتيب التقدّم: حالة الباقة المعروضة = أبطأ حالة بين طلباتها. [ملحق §9] */
const PROGRESS: RequestStatus[] = [
  'Pending',
  'AwaitingPayment',
  'Confirmed',
  'Delivered',
  'EarlyReturnRequested',
  'Returned',
  'Completed',
];

export function bundleStatus(statuses: RequestStatus[]): RequestStatus {
  // الرفض والإلغاء والانتهاء تشمل الكتلة كلها، فإن ظهر أحدها فهو حالة الباقة.
  const final = statuses.find((s) => !PROGRESS.includes(s));
  if (final) return final;
  return statuses.reduce(
    (slow, s) => (PROGRESS.indexOf(s) < PROGRESS.indexOf(slow) ? s : slow),
    'Completed',
  );
}

export function newBundleId(random: () => number = Math.random): string {
  return `B-${Date.now().toString(36)}${Math.floor(random() * 1e6).toString(36)}`.toUpperCase();
}

/** ما يضيفه العميل فوق سعر البنود: رسم الشركة المختارة واختيار التركيب. */
function extrasOf(input: PackageRequestInput): BundleExtras {
  return { deliveryFee: input.deliveryFee ?? 0, setup: !!input.setup };
}

function ratioOf(price: number, normalSum: number): number {
  return normalSum > 0 ? price / normalSum : 1;
}

function finish(
  normal: number[],
  shares: number[],
  deposit: number,
  extras: BundleExtras,
  setup: number[],
): PackageQuote {
  const sharesSum = sumMoney(shares);
  const deliveryFee = roundMoney(extras.deliveryFee);
  return {
    normal,
    shares,
    deposit,
    deliveryFee,
    setup,
    total: sumMoney([sharesSum, deposit, deliveryFee, sumMoney(setup)]),
    saving: Math.max(0, roundMoney(sumMoney(normal) - sharesSum)),
  };
}

function productOf(products: Product[], id: string): Product {
  const p = products.find((x) => x.id === id);
  if (!p) throw new FlowError('NOT_AVAILABLE');
  return p;
}

function serviceOf(services: ServiceItem[], id: string): ServiceItem {
  const s = services.find((x) => x.id === id);
  if (!s) throw new FlowError('NOT_AVAILABLE');
  return s;
}

/** الباقات: إدارة المالك، العرض العام، وتحويل طلب الباقة إلى طلبات كتلة واحدة. */
@Injectable({ providedIn: 'root' })
export class PackageService {
  private readonly packagesApi = inject(PackagesApiService);
  private readonly productsApi = inject(ProductsApiService);
  private readonly servicesApi = inject(ServicesApiService);
  private readonly ordersApi = inject(OrdersApiService);
  private readonly rentalsApi = inject(RentalsApiService);
  private readonly bookingsApi = inject(BookingsApiService);
  private readonly notifications = inject(NotificationService);

  // ---------- العرض ----------

  active(): Observable<Package[]> {
    return this.packagesApi.getAll().pipe(map((list) => sortNewest(list.filter((p) => p.active))));
  }

  mine(ownerId: string): Observable<Package[]> {
    return this.packagesApi.getAll({ ownerId }).pipe(map(sortNewest));
  }

  getById(id: string): Observable<Package> {
    return this.packagesApi.getById(id);
  }

  /** البنود الكاملة للباقة (منتجات أو خدمات). */
  itemsOf(pkg: Package): Observable<{ products: Product[]; services: ServiceItem[] }> {
    const ids = pkg.items.map((i) => i.itemId);
    const fetch = <T>(get: (id: string) => Observable<T>) =>
      ids.length ? forkJoin(ids.map((id) => get(id).pipe(catchError(() => of(null))))) : of([]);
    return pkg.ownerRole === 'ServiceProvider'
      ? fetch((id) => this.servicesApi.getById(id)).pipe(
          map((list) => ({ products: [], services: list.filter((s): s is ServiceItem => !!s) })),
        )
      : fetch((id) => this.productsApi.getById(id)).pipe(
          map((list) => ({ products: list.filter((p): p is Product => !!p), services: [] })),
        );
  }

  // ---------- المالك ----------

  create(
    ownerId: string,
    ownerRole: Package['ownerRole'],
    input: PackageInput,
  ): Observable<Package> {
    return this.validate(ownerId, ownerRole, input).pipe(
      switchMap(() =>
        this.packagesApi.create({ ...input, ownerId, ownerRole, createdAt: nowIso() }),
      ),
    );
  }

  update(
    id: string,
    ownerId: string,
    ownerRole: Package['ownerRole'],
    input: PackageInput,
  ): Observable<Package> {
    return this.validate(ownerId, ownerRole, input).pipe(
      switchMap(() =>
        this.packagesApi.patch(id, input, (current) => {
          if (current.ownerId !== ownerId) throw new FlowError('NOT_ALLOWED');
        }),
      ),
    );
  }

  /** الحذف مرفوض إن كان للباقة طلب مفتوح، والبديل إيقافها (active = false). */
  remove(pkg: Package): Observable<Package> {
    const kind = packageKind(pkg);
    const list$: Observable<AnyRequest[]> =
      kind === 'order'
        ? this.ordersApi.getAll({ packageId: pkg.id })
        : kind === 'rental'
          ? this.rentalsApi.getAll({ packageId: pkg.id })
          : this.bookingsApi.getAll({ packageId: pkg.id });
    return list$.pipe(
      switchMap((list) =>
        list.some((r) => !['Completed', 'Rejected', 'Expired', 'Cancelled'].includes(r.status))
          ? throwError(() => new FlowError('HAS_OPEN_REQUESTS'))
          : this.packagesApi.delete(pkg.id),
      ),
    );
  }

  /** البنود من عناصر المالك نفسه، وسعر باقة الشركة لا يتجاوز مجموع بنودها. [ملحق §9] */
  private validate(
    ownerId: string,
    ownerRole: Package['ownerRole'],
    input: PackageInput,
  ): Observable<void> {
    if (!input.items.length) return throwError(() => new FlowError('INVALID_PACKAGE'));
    return this.itemsOf({ ...input, ownerRole } as Package).pipe(
      map(({ products, services }) => {
        if (ownerRole === 'Company') {
          if (!input.offerType) throw new FlowError('INVALID_PACKAGE');
          const own = input.items.every((i) => {
            const p = products.find((x) => x.id === i.itemId);
            return (
              p &&
              p.companyId === ownerId &&
              (input.offerType === 'rent' ? p.offerType !== 'sale' : p.offerType !== 'rent')
            );
          });
          if (!own) throw new FlowError('INVALID_PACKAGE');
          if (input.price > companyItemsValue(input, products))
            throw new FlowError('PACKAGE_PRICE_TOO_HIGH');
        } else if (
          !input.items.every((i) =>
            services.some((s) => s.id === i.itemId && s.providerId === ownerId),
          )
        ) {
          throw new FlowError('INVALID_PACKAGE');
        }
      }),
    );
  }

  // ---------- العميل ----------

  /**
   * طلب الباقة: يحسب نصيب كل بند، يفحص التوفّر مبدئياً، ثم ينشئ الطلبات واحداً تلو الآخر
   * بنفس bundleId. لو فشل إنشاء أحدها يُلغى ما أُنشئ حتى لا تبقى باقة ناقصة. [ملحق §9]
   */
  request(
    pkg: Package,
    customerId: string,
    input: PackageRequestInput,
  ): Observable<{ kind: RequestKind; ids: string[] }> {
    if (!pkg.active) return throwError(() => new FlowError('NOT_AVAILABLE'));
    const kind = packageKind(pkg);
    return this.createBundle(pkg, customerId, input, {
      links: { packageId: pkg.id, bundleId: newBundleId() },
    }).pipe(
      switchMap((list) =>
        this.notifications
          .send(pkg.ownerId, 'RequestReceived', ownerLink(kind), {
            id: list[0].id,
            package: pkg.name,
          })
          .pipe(
            catchError(() => of(null)),
            map(() => ({ kind, ids: list.map((r) => r.id) })),
          ),
      ),
    );
  }

  /**
   * ينشئ طلبات الكتلة بحالة Pending واحداً تلو الآخر. لو فشل أحدها يُلغى ما أُنشئ.
   * يستخدمه طلب الباقة، وتحويل عرض RFQ إلى طلب (بعنصر "باقة" مؤقت غير محفوظ).
   */
  createBundle(
    pkg: Package,
    customerId: string,
    input: PackageRequestInput,
    opts: BundleOptions,
  ): Observable<AnyRequest[]> {
    const kind = packageKind(pkg);
    const createdAt = nowIso();

    const drafts$: Observable<Observable<AnyRequest>[]> = this.itemsOf(pkg).pipe(
      switchMap(({ products, services }) => {
        // طلبات الشركات تحتاج شركة توصيل مسموحة لكل منتجات الباقة. المنتج بلا شركات لا يُباع.
        if (kind !== 'booking') {
          const allowed = commonCompanyIds(products.map((p) => p.deliveryCompanyIds ?? []));
          if (!input.deliveryCandidateIds?.length || !input.deliveryCity) {
            return throwError(() => new FlowError('NO_DELIVERY_COMPANY'));
          }
          if (!input.deliveryCandidateIds.every((id) => allowed.includes(id))) {
            return throwError(() => new FlowError('DELIVERY_NOT_ALLOWED'));
          }
        }
        if (kind === 'order')
          return this.saleDrafts(pkg, products, customerId, input, opts, createdAt);
        if (kind === 'rental')
          return this.rentalDrafts(pkg, products, customerId, input, opts, createdAt);
        return this.bookingDrafts(pkg, services, customerId, input, opts, createdAt);
      }),
    );

    return drafts$.pipe(
      switchMap((drafts) => {
        const created: AnyRequest[] = [];
        return from(drafts).pipe(
          concatMap((d$) => d$.pipe(map((r) => (created.push(r), r)))),
          toArray(),
          catchError((err: unknown) =>
            this.rollback(kind, created).pipe(switchMap(() => throwError(() => err))),
          ),
        );
      }),
    );
  }

  private saleDrafts(
    pkg: Package,
    products: Product[],
    customerId: string,
    input: PackageRequestInput,
    opts: BundleOptions,
    createdAt: string,
  ): Observable<Observable<AnyRequest>[]> {
    if (!input.addressId) return throwError(() => new FlowError('INVALID_PACKAGE'));
    const extras = extrasOf(input);
    const quote = opts.exact
      ? quoteExactSale(pkg.price, pkg.items, products, extras)
      : quoteSalePackage(pkg, products, extras);
    return this.ordersApi.getAll({ companyId: pkg.ownerId }).pipe(
      map((orders) => {
        const ok = pkg.items.every((i) => {
          const p = productOf(products, i.itemId);
          return availableForSale(p, [], orders) >= i.quantity;
        });
        if (!ok) throw new FlowError('NOT_AVAILABLE');
        const order: Omit<Order, 'id'> = {
          ...opts.links,
          customerId,
          companyId: pkg.ownerId,
          items: pkg.items.map((i, k) => ({
            productId: i.itemId,
            name: i.name,
            quantity: i.quantity,
            unitPrice: roundMoney(quote.shares[k] / i.quantity),
            ...(quote.setup[k] > 0 ? { setupFee: productOf(products, i.itemId).setupFee } : {}),
          })),
          addressId: input.addressId!,
          deliveryCandidateIds: input.deliveryCandidateIds!,
          deliveryCity: input.deliveryCity!,
          deliveryFee: quote.deliveryFee,
          setupFee: sumMoney(quote.setup),
          totalCost: quote.total,
          status: 'Pending',
          createdAt,
        };
        return [this.ordersApi.create(order) as Observable<AnyRequest>];
      }),
    );
  }

  private rentalDrafts(
    pkg: Package,
    products: Product[],
    customerId: string,
    input: PackageRequestInput,
    opts: BundleOptions,
    createdAt: string,
  ): Observable<Observable<AnyRequest>[]> {
    const { startDate, endDate, addressId } = input;
    if (!startDate || !endDate || !addressId || endDate < startDate) {
      return throwError(() => new FlowError('INVALID_DATE'));
    }
    const extras = extrasOf(input);
    const quote = opts.exact
      ? quoteExactRent(pkg.price, pkg.items, products, startDate, endDate, extras)
      : quoteRentPackage(pkg, products, startDate, endDate, extras);
    const fees = splitDeliveryFee(quote.deliveryFee, pkg.items.length);
    return forkJoin({
      orders: this.ordersApi.getAll({ companyId: pkg.ownerId }),
      rentals: this.rentalsApi.getAll({ companyId: pkg.ownerId }),
    }).pipe(
      map(({ orders, rentals }) =>
        pkg.items.map((i, k) => {
          const p = productOf(products, i.itemId);
          if (availableForPeriod(p, rentals, orders, startDate, endDate) < i.quantity) {
            throw new FlowError('NOT_AVAILABLE');
          }
          const pricing = pricingSnapshotOf(p);
          const deposit = roundMoney(pricing.deposit * i.quantity);
          const rental: Omit<Rental, 'id'> = {
            ...opts.links,
            customerId,
            companyId: pkg.ownerId,
            productId: p.id,
            startDate,
            endDate,
            quantity: i.quantity,
            rentalCost: quote.shares[k],
            deposit,
            deliveryCandidateIds: input.deliveryCandidateIds!,
            deliveryCity: input.deliveryCity!,
            deliveryFee: fees[k],
            setupFee: quote.setup[k],
            totalCost: sumMoney([quote.shares[k], deposit, fees[k], quote.setup[k]]),
            addressId,
            status: 'Pending',
            pricing,
            createdAt,
          };
          return this.rentalsApi.create(rental) as Observable<AnyRequest>;
        }),
      ),
    );
  }

  private bookingDrafts(
    pkg: Package,
    services: ServiceItem[],
    customerId: string,
    input: PackageRequestInput,
    opts: BundleOptions,
    createdAt: string,
  ): Observable<Observable<AnyRequest>[]> {
    const { date, startTime, endTime } = input;
    const guests = Number(input.guests);
    if (!date || !startTime || !endTime) return throwError(() => new FlowError('INVALID_DATE'));
    // الضيوف لا يتجاوزون attendees في الباقة. [ملحق §9]
    if (!Number.isInteger(guests) || guests < 1 || guests > pkg.attendees) {
      return throwError(() => new FlowError('INVALID_GUESTS'));
    }
    const quote = quoteServicePackage(pkg, services, { startTime, endTime, guests });
    return forkJoin(pkg.items.map((i) => this.bookingsApi.getAll({ serviceId: i.itemId }))).pipe(
      map((lists) =>
        pkg.items.map((i, k) => {
          const s = serviceOf(services, i.itemId);
          if (!isWithinWorkingHours(s, date, startTime, endTime))
            throw new FlowError('OUTSIDE_HOURS');
          if (!isSlotAvailable(s, lists[k], date, startTime, endTime))
            throw new FlowError('NOT_AVAILABLE');
          const booking: Omit<Booking, 'id'> = {
            ...opts.links,
            customerId,
            providerId: pkg.ownerId,
            serviceId: s.id,
            serviceType: s.type,
            date,
            startTime,
            endTime,
            guests,
            unitPrice: calculateBookingCost(s, { startTime, endTime, guests }).unitPrice,
            location: input.location?.trim() || undefined,
            notes: input.notes?.trim() || undefined,
            totalCost: quote.shares[k],
            status: 'Pending',
            changes: [],
            createdAt,
          };
          return this.bookingsApi.create(booking) as Observable<AnyRequest>;
        }),
      ),
    );
  }

  /** يلغي طلبات كتلة لم يكتمل إنشاؤها (أو فشلت الخطوة التالية بعد إنشائها، كتحويل RFQ). */
  rollback(kind: RequestKind, created: AnyRequest[]): Observable<unknown> {
    if (!created.length) return of(null);
    const api =
      kind === 'order' ? this.ordersApi : kind === 'rental' ? this.rentalsApi : this.bookingsApi;
    return from(created).pipe(
      concatMap((r) =>
        (api as unknown as OrdersApiService)
          .patch(r.id, { status: 'Cancelled', cancelReason: 'bundleFailed' } as Partial<Order>)
          .pipe(catchError(() => of(null))),
      ),
      toArray(),
    );
  }
}

function sortNewest(list: Package[]): Package[] {
  return [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
