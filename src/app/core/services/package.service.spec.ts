import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { FormArray, FormControl, FormGroup } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  packagePriceValidator,
  uniqueItemsValidator,
} from '../../features/owner/packages/package-form.page';
import { Package, Product, Rental, ServiceItem } from '../models';
import { addDays, todayLocal } from '../utils/date.utils';
import { sumMoney } from '../utils/money.utils';
import { FlowError } from '../utils/request.utils';
import {
  splitDeliveryFee,
  bundleStatus,
  companyItemsValue,
  PackageService,
  packageKind,
  quoteRentPackage,
  quoteSalePackage,
  quoteServicePackage,
} from './package.service';
import { RequestFlowService } from './request-flow.service';

const api = environment.api;

const product = (over: Partial<Product>): Product =>
  ({
    id: 'p1',
    companyId: 'c1',
    name: 'كرسي',
    offerType: 'both',
    salePrice: 10,
    dailyPrice: 2,
    deposit: 5,
    deliveryCompanyIds: ['d1'],
    earlyReturnFeePercent: 20,
    totalQuantity: 100,
    soldQuantity: 0,
    ...over,
  }) as Product;

const chairs = product({});
const tables = product({
  id: 'p2',
  name: 'طاولة',
  salePrice: 40,
  dailyPrice: 8,
  deposit: 20,
  deliveryCompanyIds: ['d1'],
});

const companyPkg = (over: Partial<Package>): Package => ({
  id: 'k1',
  ownerId: 'c1',
  ownerRole: 'Company',
  offerType: 'sale',
  name: 'باقة زفاف',
  description: 'كراسي وطاولات',
  images: [],
  eventType: 'Wedding',
  attendees: 100,
  items: [
    { itemType: 'product', itemId: 'p1', name: 'كرسي', quantity: 10 },
    { itemType: 'product', itemId: 'p2', name: 'طاولة', quantity: 3 },
  ],
  price: 200,
  active: true,
  createdAt: '2026-01-01T00:00:00Z',
  ...over,
});

const service = (over: Partial<ServiceItem>): ServiceItem =>
  ({
    id: 's1',
    providerId: 'v1',
    type: 'service',
    name: 'تصوير',
    pricingModel: 'perBooking',
    basePrice: 300,
    capacity: 1,
    tiers: [],
    coveredAreas: [],
    workingDays: [0, 1, 2, 3, 4, 5, 6],
    openTime: '08:00',
    closeTime: '23:00',
    paymentDeadlineHours: 24,
    ...over,
  }) as ServiceItem;

describe('package pricing [ملحق §9]', () => {
  it('maps each package type to its request kind', () => {
    expect(packageKind({ ownerRole: 'Company', offerType: 'sale' })).toBe('order');
    expect(packageKind({ ownerRole: 'Company', offerType: 'rent' })).toBe('rental');
    expect(packageKind({ ownerRole: 'ServiceProvider' })).toBe('booking');
  });

  it('values company items by sale or daily price', () => {
    expect(companyItemsValue(companyPkg({}), [chairs, tables])).toBe(10 * 10 + 3 * 40);
    expect(companyItemsValue(companyPkg({ offerType: 'rent' }), [chairs, tables])).toBe(
      10 * 2 + 3 * 8,
    );
  });

  it('splits a sale package price by item value, with one delivery fee', () => {
    const q = quoteSalePackage(companyPkg({}), [chairs, tables], { deliveryFee: 7, setup: false });
    expect(q.normal).toEqual([100, 120]);
    expect(sumMoney(q.shares)).toBe(200);
    expect(q.shares[0]).toBeCloseTo(90.91, 2);
    expect(q.deliveryFee).toBe(7); // رسم الشركة المختارة، مرة واحدة
    expect(q.total).toBe(207);
    expect(q.saving).toBe(20);
  });

  it('puts the rounding difference on the last item so the total is exact', () => {
    const pkg = companyPkg({
      price: 100,
      items: [
        { itemType: 'product', itemId: 'p1', name: 'a', quantity: 1 },
        { itemType: 'product', itemId: 'p1', name: 'b', quantity: 1 },
        { itemType: 'product', itemId: 'p1', name: 'c', quantity: 1 },
      ],
    });
    const q = quoteSalePackage(pkg, [chairs]);
    expect(q.shares).toEqual([33.33, 33.33, 33.34]);
  });

  it('applies the daily ratio to the weekly/daily rental cost and keeps the full deposit', () => {
    // ratio = 33 ÷ (10×2 + 3×8 = 44) = 0.75، لمدة يومين.
    const pkg = companyPkg({ offerType: 'rent', price: 33 });
    const q = quoteRentPackage(pkg, [chairs, tables], '2026-06-10', '2026-06-11', {
      deliveryFee: 7,
      setup: false,
    });
    expect(q.normal).toEqual([40, 48]);
    expect(sumMoney(q.shares)).toBe(66);
    expect(q.deposit).toBe(10 * 5 + 3 * 20);
    expect(q.deliveryFee).toBe(7);
    expect(q.total).toBe(66 + 110 + 7);
  });

  it('spreads a provider package total over the normal service costs', () => {
    const pkg = companyPkg({
      ownerId: 'v1',
      ownerRole: 'ServiceProvider',
      offerType: undefined,
      price: 500,
      items: [
        { itemType: 'service', itemId: 's1', name: 'تصوير', quantity: 1 },
        { itemType: 'service', itemId: 's2', name: 'ضيافة', quantity: 1 },
      ],
    });
    const services = [service({}), service({ id: 's2', pricingModel: 'perPerson', basePrice: 5 })];
    const q = quoteServicePackage(pkg, services, {
      startTime: '18:00',
      endTime: '22:00',
      guests: 60,
    });
    expect(q.normal).toEqual([300, 300]);
    expect(q.shares).toEqual([250, 250]);
    expect(q.saving).toBe(100);
  });

  it('charges one delivery fee per bundle, on the first request', () => {
    expect(splitDeliveryFee(7, 3)).toEqual([7, 0, 0]);
  });

  it('shows the slowest status, or the failure that ended the bundle', () => {
    expect(bundleStatus(['Confirmed', 'Delivered', 'Returned'])).toBe('Confirmed');
    expect(bundleStatus(['Completed', 'Completed'])).toBe('Completed');
    expect(bundleStatus(['Rejected', 'Rejected'])).toBe('Rejected');
  });
});

describe('package form validators', () => {
  it('refuses a company package priced above its items', () => {
    const group = new FormGroup({ price: new FormControl(250) });
    expect(packagePriceValidator(() => 220)(group)).toEqual({ priceTooHigh: { max: 220 } });
    expect(packagePriceValidator(() => null)(group)).toBeNull();
  });

  it('refuses the same item twice', () => {
    const items = new FormArray([
      new FormGroup({ itemId: new FormControl('p1') }),
      new FormGroup({ itemId: new FormControl('p1') }),
    ]);
    expect(uniqueItemsValidator(items)).toEqual({ duplicateItem: true });
  });
});

describe('bundles over HTTP [ملحق §9]', () => {
  let flow: RequestFlowService;
  let packages: PackageService;
  let http: HttpTestingController;
  const flushGet = (url: string, body: object) =>
    http
      .match((r) => r.method === 'GET' && r.url === url)
      .forEach((r: TestRequest) => r.flush(body));
  const flushPut = (url: string) => {
    const put = http.expectOne({ method: 'PUT', url });
    put.flush(put.request.body);
    return put.request.body;
  };

  const start = addDays(todayLocal(), 5);
  const rental = (id: string, over: Partial<Rental> = {}): Rental =>
    ({
      id,
      customerId: 'u1',
      companyId: 'c1',
      productId: id === 'r1' ? 'p1' : 'p2',
      startDate: start,
      endDate: addDays(start, 1),
      quantity: 1,
      rentalCost: 10,
      deposit: 5,
      deliveryCandidateIds: ['d1'],
      deliveryCity: 'عمّان',
      deliveryFee: 0,
      setupFee: 0,
      totalCost: 15,
      addressId: 'a1',
      status: 'Pending',
      bundleId: 'B-1',
      packageId: 'k1',
      createdAt: '2026-01-01T00:00:00Z',
      ...over,
    }) as Rental;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    flow = TestBed.inject(RequestFlowService);
    packages = TestBed.inject(PackageService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('rejects every request of the bundle and notifies the customer once', async () => {
    const result = firstValueFrom(flow.reject('rental', 'r1', 'غير متوفر'));
    flushGet(`${api.rentals}/r1`, rental('r1'));
    flushGet(api.rentals, [rental('r1'), rental('r2')]);
    flushGet(`${api.rentals}/r1`, rental('r1'));
    expect(flushPut(`${api.rentals}/r1`).status).toBe('Rejected');
    flushGet(`${api.rentals}/r2`, rental('r2'));
    expect(flushPut(`${api.rentals}/r2`).rejectReason).toBe('غير متوفر');
    http.expectOne({ method: 'POST', url: api.notifications }).flush({ id: 'n1' });
    expect((await result).id).toBe('r1');
  });

  it('writes nothing when one request of the bundle can no longer move', async () => {
    const result = firstValueFrom(flow.cancelByCustomer('rental', 'r1'));
    flushGet(`${api.rentals}/r1`, rental('r1'));
    flushGet(api.rentals, [rental('r1'), rental('r2', { status: 'Confirmed' })]);
    await expect(result).rejects.toThrow('INVALID_TRANSITION');
    http.expectNone({ method: 'PUT' });
  });

  it('saves one signature into every rental contract of the bundle [§7.1]', async () => {
    const awaiting = (id: string) =>
      rental(id, { status: 'AwaitingPayment', contract: { terms: 'شروط' } });
    const result = firstValueFrom(flow.signContract('r2', 'sig'));
    flushGet(`${api.rentals}/r2`, awaiting('r2'));
    flushGet(api.rentals, [awaiting('r1'), awaiting('r2')]);
    flushGet(`${api.rentals}/r1`, awaiting('r1'));
    expect(flushPut(`${api.rentals}/r1`).contract.customerSignature).toBe('sig');
    flushGet(`${api.rentals}/r2`, awaiting('r2'));
    expect(flushPut(`${api.rentals}/r2`).contract.customerSignature).toBe('sig');
    expect((await result).id).toBe('r2');
  });

  it('refuses more guests than the package allows before creating anything', async () => {
    const pkg = companyPkg({
      ownerId: 'v1',
      ownerRole: 'ServiceProvider',
      offerType: undefined,
      attendees: 50,
      items: [{ itemType: 'service', itemId: 's1', name: 'تصوير', quantity: 1 }],
    });
    const result = firstValueFrom(
      packages.request(pkg, 'u1', {
        date: start,
        startTime: '18:00',
        endTime: '20:00',
        guests: 80,
      }),
    ).catch((e: unknown) => e);
    flushGet(`${api.services}/s1`, service({}));
    expect(((await result) as FlowError).code).toBe('INVALID_GUESTS');
    http.expectNone({ method: 'POST' });
  });

  it('creates linked rentals with the package share and cancels them if one fails', async () => {
    const pkg = companyPkg({ offerType: 'rent', price: 33 });
    const result = firstValueFrom(
      packages.request(pkg, 'u1', {
        startDate: start,
        endDate: addDays(start, 1),
        addressId: 'a1',
        deliveryCandidateIds: ['d1'],
        deliveryCity: 'عمّان',
        deliveryFee: 7,
      }),
    ).catch((e: unknown) => e);
    flushGet(`${api.products}/p1`, chairs);
    flushGet(`${api.products}/p2`, tables);
    flushGet(api.orders, []);
    flushGet(api.rentals, []);

    const first = http.expectOne({ method: 'POST', url: api.rentals });
    expect(first.request.body).toMatchObject({
      bundleId: expect.stringMatching(/^B-/),
      packageId: 'k1',
      deliveryFee: 7,
    });
    expect(first.request.body.rentalCost).toBe(30);
    first.flush({ id: 'r1', ...first.request.body });

    const second = http.expectOne({ method: 'POST', url: api.rentals });
    expect(second.request.body.bundleId).toBe(first.request.body.bundleId);
    expect(second.request.body.deliveryFee).toBe(0);
    second.flush('fail', { status: 500, statusText: 'Server Error' });

    // التراجع: الطلب الأول يُلغى حتى لا تبقى باقة ناقصة.
    flushGet(`${api.rentals}/r1`, { id: 'r1', ...first.request.body });
    expect(flushPut(`${api.rentals}/r1`)).toMatchObject({
      status: 'Cancelled',
      cancelReason: 'bundleFailed',
    });
    expect(await result).toBeTruthy();
  });
});
