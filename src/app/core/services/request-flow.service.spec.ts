import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Order, Rental } from '../models';
import { addDays, todayLocal } from '../utils/date.utils';
import { AccountAdminService } from './account-admin.service';
import { BuyCartItem } from './cart.service';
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
    http
      .match((r) => r.method === 'GET' && r.url === url)
      .forEach((r: TestRequest) => r.flush(body));

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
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
    expect(note.request.body).toMatchObject({
      userId: 'u1',
      type: 'RequestApproved',
      link: '/me/rentals',
    });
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
    await expect(firstValueFrom(payments.pay('rental', 'r1', 'CashOnDelivery'))).rejects.toThrow(
      'METHOD_NOT_ALLOWED',
    );
  });

  it('returns soldQuantity when saving the paid order fails, so stock is never lost [§5]', async () => {
    const order: Order = {
      id: 'o1',
      customerId: 'u1',
      companyId: 'c1',
      items: [{ productId: 'p1', name: 'Chair', quantity: 2, unitPrice: 5 }],
      addressId: 'a1',
      deliveryFee: 0,
      totalCost: 10,
      status: 'AwaitingPayment',
      paymentDeadline: new Date(Date.now() + 3_600_000).toISOString(),
      createdAt: new Date().toISOString(),
    };
    const result = firstValueFrom(payments.pay('order', 'o1', 'Card'));
    flushGet(`${api.orders}/o1`, order);
    await new Promise((r) => setTimeout(r, 1300)); // FAKE_PAYMENT_DELAY_MS

    // الكمية أولاً (getById ثم patch يعيد القراءة)
    flushGet(`${api.products}/p1`, product);
    flushGet(`${api.products}/p1`, product);
    const add = http.expectOne({ method: 'PUT', url: `${api.products}/p1` });
    expect(add.request.body.soldQuantity).toBe(2);
    add.flush(add.request.body);

    // الطلب أُلغي أثناء المعالجة: لا يُحفظ، والكمية تُرجع
    flushGet(`${api.orders}/o1`, { ...order, status: 'Cancelled' });
    http.expectNone({ method: 'PUT', url: `${api.orders}/o1` });
    flushGet(`${api.products}/p1`, { ...product, soldQuantity: 2 });
    flushGet(`${api.products}/p1`, { ...product, soldQuantity: 2 });
    const undo = http.expectOne({ method: 'PUT', url: `${api.products}/p1` });
    expect(undo.request.body.soldQuantity).toBe(0);
    undo.flush(undo.request.body);

    await expect(result).rejects.toThrow('INVALID_TRANSITION');
  });

  it('keeps going when one cart request fails and reports which items were sent', async () => {
    const buy = (key: string, companyId: string): BuyCartItem => ({
      kind: 'buy',
      key,
      productId: key,
      companyId,
      name: key,
      quantity: 1,
      unitPrice: 5,
      deliveryFee: 0,
    });
    const result = firstValueFrom(
      flow.submitCart('u1', 'a1', [
        { companyId: 'c1', buy: [buy('buy:p1', 'c1')], rent: [] },
        { companyId: 'c2', buy: [buy('buy:p2', 'c2')], rent: [] },
      ]),
    );
    const posts = http.match({ method: 'POST', url: api.orders });
    expect(posts.length).toBe(2);
    posts[0].flush({ id: 'o1', ...posts[0].request.body });
    posts[1].flush('fail', { status: 500, statusText: 'Server Error' });

    const note = http.expectOne({ method: 'POST', url: api.notifications });
    expect(note.request.body.userId).toBe('c1');
    note.flush({ id: 'n1', ...note.request.body });

    const res = await result;
    expect(res.submittedKeys).toEqual(['buy:p1']);
    expect(res.failed).toBe(1);
    expect(res.orders.map((o) => o.id)).toEqual(['o1']);
  });

  it('does not cancel a request that was paid after the suspension list was read [§3.1]', async () => {
    const admin = TestBed.inject(AccountAdminService);
    const customer = { id: 'u1', role: 'Customer', status: 'Approved', createdAt: '' } as never;
    const pending: Order = {
      id: 'o1',
      customerId: 'u1',
      companyId: 'c1',
      items: [],
      addressId: 'a1',
      deliveryFee: 0,
      totalCost: 10,
      status: 'AwaitingPayment',
      createdAt: new Date().toISOString(),
    };
    const result = firstValueFrom(admin.suspend(customer));

    flushGet(`${api.users}/u1`, customer);
    const putUser = http.expectOne({ method: 'PUT', url: `${api.users}/u1` });
    putUser.flush({ ...putUser.request.body });

    flushGet(api.orders, [pending]);
    flushGet(api.rentals, []);
    flushGet(api.bookings, []);
    // إعادة القراءة قبل الإلغاء: الطلب دُفع للتو
    flushGet(`${api.orders}/o1`, {
      ...pending,
      status: 'Confirmed',
      paidAt: new Date().toISOString(),
    });
    http.expectNone({ method: 'PUT', url: `${api.orders}/o1` });

    const note = http.expectOne({ method: 'POST', url: api.notifications });
    expect(note.request.body.type).toBe('AccountSuspended');
    note.flush({ id: 'n1', ...note.request.body });
    await result;
  });
});
