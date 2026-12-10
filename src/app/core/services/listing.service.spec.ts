import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { FormControl, FormGroup } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  availableRangeValidator,
  offerPricesValidator,
} from '../../features/company/products/product-form.page';
import {
  serviceTypeValidator,
  splitList,
} from '../../features/provider/services/service-form.page';
import { Order, Product, Rental } from '../models';
import { FlowError } from '../utils/request.utils';
import { inventoryRow, ListingService, newQrCode, ProductInput } from './listing.service';

const api = environment.api;
const now = new Date(2026, 5, 10, 12); // 2026-06-10

const product: Product = {
  id: 'p1',
  companyId: 'c1',
  categoryId: 'cat1',
  name: 'كرسي',
  description: 'كرسي قابل للطي',
  images: [],
  offerType: 'both',
  salePrice: 10,
  dailyPrice: 2,
  deposit: 5,
  deliveryCompanyIds: ['d1'],
  earlyReturnFeePercent: 20,
  totalQuantity: 10,
  soldQuantity: 1,
  condition: 'New',
  specifications: [],
  keywords: [],
  qrCode: 'P-C1-X',
  ratingAvg: 0,
  ratingCount: 0,
  createdAt: '2026-01-01T00:00:00Z',
} as Product;

const rental = (over: Partial<Rental>): Rental =>
  ({
    id: 'r1',
    customerId: 'u1',
    companyId: 'c1',
    productId: 'p1',
    quantity: 3,
    startDate: '2026-06-09',
    endDate: '2026-06-11',
    status: 'Confirmed',
    paidAt: '2026-06-01T00:00:00Z',
    createdAt: '2026-06-01T00:00:00Z',
    ...over,
  }) as Rental;

describe('listing helpers [الدليل: InventoryPage + ملحق §5]', () => {
  it('makes an upper-case QR code tied to the company', () => {
    const code = newQrCode('c1', () => 0.5);
    expect(code.startsWith('P-C1-')).toBe(true);
    expect(code).toBe(code.toUpperCase());
  });

  it('counts rented-today, reserved-for-sale and flags low stock', () => {
    const order = {
      id: 'o1',
      companyId: 'c1',
      items: [{ productId: 'p1', name: 'كرسي', quantity: 2, unitPrice: 10 }],
      status: 'AwaitingPayment',
      paymentDeadline: '2026-06-11T00:00:00Z',
      createdAt: '2026-06-09T00:00:00Z',
    } as Order;
    const row = inventoryRow(
      product,
      [rental({}), rental({ id: 'r2', status: 'Pending', quantity: 4 })],
      [order],
      now,
    );
    expect(row.rentedToday).toBe(3); // Pending لا يحجز
    expect(row.reservedForSale).toBe(2);
    expect(row.availableToday).toBe(10 - 1 - 2 - 3);
    expect(row.availableForSale).toBe(4);
    expect(row.low).toBe(false);

    const low = inventoryRow({ ...product, soldQuantity: 6 }, [rental({})], [], now);
    expect(low.availableForSale).toBe(1);
    expect(low.low).toBe(true);
  });

  it('does not report the whole stock as rented outside the availability window', () => {
    const row = inventoryRow({ ...product, availableTo: '2026-06-01' }, [], [], now);
    expect(row.rentedToday).toBe(0);
    expect(row.availableToday).toBe(0);
  });
});

describe('listing form validators', () => {
  const productGroup = (v: Record<string, unknown>) =>
    new FormGroup(
      Object.fromEntries(
        [
          'offerType',
          'salePrice',
          'dailyPrice',
          'weeklyPrice',
          'monthlyPrice',
          'lateFeePerDay',
          'availableFrom',
          'availableTo',
        ].map((k) => [k, new FormControl(v[k] ?? null)]),
      ),
    );

  it('requires the prices that match the offer type', () => {
    expect(offerPricesValidator(productGroup({ offerType: 'sale', salePrice: 10 }))).toBeNull();
    expect(offerPricesValidator(productGroup({ offerType: 'rent' }))).toEqual({
      rentRequired: true,
      lateFeeRequired: true,
    });
    // سعر أسبوعي أو شهري وحده يكفي، وغرامة التأخير صفر مسموحة.
    expect(
      offerPricesValidator(productGroup({ offerType: 'rent', monthlyPrice: 90, lateFeePerDay: 0 })),
    ).toBeNull();
    expect(
      offerPricesValidator(productGroup({ offerType: 'both', dailyPrice: 2, lateFeePerDay: 3 })),
    ).toEqual({
      saleRequired: true,
    });
  });

  it('rejects an availability window that ends before it starts', () => {
    expect(
      availableRangeValidator(
        productGroup({ availableFrom: '2026-06-10', availableTo: '2026-06-01' }),
      ),
    ).toEqual({
      availableRange: true,
    });
    expect(
      availableRangeValidator(productGroup({ availableFrom: '2026-06-01', availableTo: '' })),
    ).toBeNull();
  });

  it('requires venue capacity, catering minimum and a working day', () => {
    const group = (v: Record<string, unknown>) =>
      new FormGroup({
        type: new FormControl(v['type']),
        maxGuests: new FormControl(v['maxGuests'] ?? null),
        minOrder: new FormControl(v['minOrder'] ?? null),
        workingDays: new FormControl(v['workingDays'] ?? [1]),
      });
    expect(serviceTypeValidator(group({ type: 'service' }))).toBeNull();
    expect(serviceTypeValidator(group({ type: 'venue' }))).toEqual({ maxGuestsRequired: true });
    expect(serviceTypeValidator(group({ type: 'venue', maxGuests: 200 }))).toBeNull();
    expect(serviceTypeValidator(group({ type: 'catering', minOrder: 0, workingDays: [] }))).toEqual(
      {
        minOrderRequired: true,
        noWorkingDays: true,
      },
    );
  });

  it('splits Arabic and English comma lists', () => {
    expect(splitList(' واي فاي، مواقف ,  ,مسرح ')).toEqual(['واي فاي', 'مواقف', 'مسرح']);
  });
});

describe('ListingService (HTTP)', () => {
  let service: ListingService;
  let http: HttpTestingController;
  const flushGet = (url: string, body: object) =>
    http
      .match((r) => r.method === 'GET' && r.url === url)
      .forEach((r: TestRequest) => r.flush(body));

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    service = TestBed.inject(ListingService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('refuses a quantity below what is already sold', async () => {
    const result = firstValueFrom(
      service.updateProduct('p1', 'c1', { ...product, totalQuantity: 3 } as ProductInput),
    ).catch((e: unknown) => e);
    flushGet(`${api.products}/p1`, { ...product, soldQuantity: 5 });
    expect(((await result) as FlowError).code).toBe('QUANTITY_BELOW_SOLD');
  });

  it("refuses to edit another company's product", async () => {
    const result = firstValueFrom(service.updateProduct('p1', 'c2', product as ProductInput)).catch(
      (e: unknown) => e,
    );
    flushGet(`${api.products}/p1`, product);
    expect(((await result) as FlowError).code).toBe('NOT_ALLOWED');
  });

  it('keeps system fields when saving an edit', async () => {
    const result = firstValueFrom(
      service.updateProduct('p1', 'c1', { ...product, name: 'جديد' } as ProductInput),
    );
    flushGet(`${api.products}/p1`, product);
    const put = http.expectOne({ method: 'PUT', url: `${api.products}/p1` });
    expect(put.request.body).toMatchObject({
      name: 'جديد',
      qrCode: 'P-C1-X',
      soldQuantity: 1,
      companyId: 'c1',
    });
    put.flush(put.request.body);
    await result;
  });

  it('refuses to delete a product with an open rental', async () => {
    const result = firstValueFrom(service.deleteProduct(product)).catch((e: unknown) => e);
    flushGet(api.orders, []);
    flushGet(api.rentals, [rental({ status: 'Confirmed' })]);
    expect(((await result) as FlowError).code).toBe('HAS_OPEN_REQUESTS');
  });

  it('deletes a product whose requests are all finished', async () => {
    const result = firstValueFrom(service.deleteProduct(product));
    flushGet(api.orders, []);
    flushGet(api.rentals, [rental({ status: 'Completed' })]);
    http.expectOne({ method: 'DELETE', url: `${api.products}/p1` }).flush(product);
    expect((await result).id).toBe('p1');
  });
});
