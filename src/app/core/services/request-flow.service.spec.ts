import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting, TestRequest } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Order, Rental } from '../models';
import { addDays, todayLocal } from '../utils/date.utils';
import { PaymentService } from './payment.service';
import { RequestFlowService } from './request-flow.service';

const api = environment.api;

describe('RequestFlowService + PaymentService (HTTP)', () => {
  let flow: RequestFlowService;
  let payments: PaymentService;
  let http: HttpTestingController;

  const start = addDays(todayLocal(), 5);
  const rental: Rental = {
    id: 'r1',
    customerId: 'u1',
    companyId: 'c1',
    productId: 'p1',
    startDate: start,
    endDate: addDays(start, 2),
    quantity: 6,
    rentalCost: 36,
    deposit: 30,
    deliveryFee: 10,
    totalCost: 76,
    addressId: 'a1',
    status: 'Pending',
    createdAt: new Date().toISOString(),
  };
  const product = { id: 'p1', companyId: 'c1', totalQuantity: 10, soldQuantity: 0 };

  /** يجيب على كل طلبات GET المعلّقة للرابط. */
  const flushGet = (url: string, body: object) =>
    http.match((r) => r.method === 'GET' && r.url === url).forEach((r: TestRequest) => r.flush(body));

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    flow = TestBed.inject(RequestFlowService);
    payments = TestBed.inject(PaymentService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('approves when available: re-reads, checks, saves the full record, notifies the customer', async () => {
    const result = firstValueFrom(flow.approve('rental', 'r1', 24));

    flushGet(`${api.rentals}/r1`, rental);
    flushGet(`${api.products}/p1`, product);
    flushGet(api.rentals, [rental, { ...rental, id: 'r2', quantity: 4, status: 'Confirmed' }]);
    flushGet(api.orders, []);
    // patch: قراءة جديدة ثم PUT بالسجل كاملاً
    flushGet(`${api.rentals}/r1`, rental);
    const put = http.expectOne({ method: 'PUT', url: `${api.rentals}/r1` });
    expect(put.request.body.status).toBe('AwaitingPayment');
    expect(put.request.body.productId).toBe('p1');
    expect(put.request.body.paymentDeadline).toBeTruthy();
    put.flush(put.request.body);

    const note = http.expectOne({ method: 'POST', url: api.notifications });
    expect(note.request.body).toMatchObject({ userId: 'u1', type: 'RequestApproved', link: '/me/rentals' });
    note.flush({ id: 'n1', ...note.request.body });

    expect((await result).status).toBe('AwaitingPayment');
  });

  it('refuses approval when another held rental leaves too little', async () => {
    const result = firstValueFrom(flow.approve('rental', 'r1', 24));
    flushGet(`${api.rentals}/r1`, rental);
    flushGet(`${api.products}/p1`, product);
    flushGet(api.rentals, [rental, { ...rental, id: 'r2', quantity: 5, status: 'Confirmed' }]);
    flushGet(api.orders, []);
    await expect(result).rejects.toThrow('NOT_AVAILABLE');
    http.expectNone({ method: 'PUT' });
  });

  it('rejects payment after the deadline even if the stored status was not updated [§6.3]', async () => {
    const order: Order = {
      id: 'o1',
      customerId: 'u1',
      companyId: 'c1',
      items: [],
      addressId: 'a1',
      deliveryFee: 0,
      totalCost: 10,
      status: 'AwaitingPayment',
      paymentDeadline: new Date(Date.now() - 60_000).toISOString(),
      createdAt: new Date().toISOString(),
    };
    const result = firstValueFrom(payments.pay('order', 'o1', 'Card'));
    flushGet(`${api.orders}/o1`, order);
    await expect(result).rejects.toThrow('PAYMENT_EXPIRED');
    http.expectNone({ method: 'PUT' });
  });

  it('does not allow cash on delivery for rentals [§6.1]', async () => {
    await expect(firstValueFrom(payments.pay('rental', 'r1', 'CashOnDelivery'))).rejects.toThrow('METHOD_NOT_ALLOWED');
  });
});
