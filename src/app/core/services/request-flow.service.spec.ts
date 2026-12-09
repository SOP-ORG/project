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
    deliveryCandidateIds: ['d1'],
    deliveryCity: 'عمّان',
    setupFee: 0,
    deliveryFee: 10,
    totalCost: 76,
    addressId: 'a1',
    status: 'Pending',
    createdAt: new Date().toISOString(),
  };
  const address = { id: 'a1', label: 'x', city: 'عمّان', street: 's' };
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
    // العقد يُنشأ مع الموافقة من شروط المنتج [ملحق §7.1]
    flushGet(`${api.products}/p1`, { ...product, rentalTerms: 'شروط الشركة' });
    // patch: قراءة جديدة ثم PUT بالسجل كاملاً
    flushGet(`${api.rentals}/r1`, rental);
    const put = http.expectOne({ method: 'PUT', url: `${api.rentals}/r1` });
    expect(put.request.body.status).toBe('AwaitingPayment');
    expect(put.request.body.contract).toEqual({ terms: 'شروط الشركة' });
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
      deliveryCandidateIds: ['d1'],
      deliveryCity: 'عمّان',
      setupFee: 0,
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
      deliveryCandidateIds: ['d1'],
      deliveryCity: 'عمّان',
      setupFee: 0,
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
      deliveryCompanyIds: ['d1'],
      setupFee: 0,
      setup: false,
    });
    const result = firstValueFrom(
      flow.submitCart(
        'u1',
        address,
        [
          { companyId: 'c1', buy: [buy('buy:p1', 'c1')], rent: [] },
          { companyId: 'c2', buy: [buy('buy:p2', 'c2')], rent: [] },
        ],
        {
          'order:c1': { candidateIds: ['d1'], fee: 4 },
          'order:c2': { candidateIds: ['d1'], fee: 4 },
        },
      ),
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
      deliveryCandidateIds: ['d1'],
      deliveryCity: 'عمّان',
      setupFee: 0,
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

  // ---------- دورة التأجير [ملحق §7] ----------

  const pricing = { dailyPrice: 2, weeklyPrice: 10, deposit: 5, earlyReturnFeePercent: 20 };
  const delivered: Rental = {
    ...rental,
    startDate: '2026-06-01',
    endDate: '2026-06-07',
    quantity: 10,
    rentalCost: 100,
    deposit: 50,
    status: 'Delivered',
    pricing,
    contract: { terms: '', customerSignature: 'sig-c' },
  };

  it('refuses rental payment until the customer signs the contract [§7.1]', async () => {
    const awaiting: Rental = {
      ...rental,
      status: 'AwaitingPayment',
      paymentDeadline: new Date(Date.now() + 3_600_000).toISOString(),
      contract: { terms: '' },
    };
    const result = firstValueFrom(payments.pay('rental', 'r1', 'Card'));
    flushGet(`${api.rentals}/r1`, awaiting);
    await expect(result).rejects.toThrow('NOT_SIGNED');
    http.expectNone({ method: 'PUT' });
  });

  it('keeps the customer signature when the company signs at delivery [§7.1]', async () => {
    const confirmed: Rental = { ...delivered, status: 'Confirmed' };
    const result = firstValueFrom(
      flow.markDelivered('rental', 'r1', {
        companySignature: 'sig-co',
        conditionCheckOut: { notes: 'ok', images: [] },
      }),
    );
    flushGet(`${api.rentals}/r1`, confirmed);
    const put = http.expectOne({ method: 'PUT', url: `${api.rentals}/r1` });
    expect(put.request.body.status).toBe('Delivered');
    expect(put.request.body.contract.customerSignature).toBe('sig-c');
    expect(put.request.body.contract.companySignature).toBe('sig-co');
    expect(put.request.body.contract.signedAt).toBeTruthy();
    expect(put.request.body.conditionCheckOut).toEqual({ notes: 'ok', images: [] });
    put.flush(put.request.body);
    http.expectOne({ method: 'POST', url: api.notifications }).flush({});
    expect((await result).status).toBe('Delivered');
  });

  it('rejects an early return date on or after endDate [§7.2]', async () => {
    const result = firstValueFrom(flow.requestEarlyReturn('r1', '2026-06-07', '2026-06-03'));
    flushGet(`${api.rentals}/r1`, delivered);
    await expect(result).rejects.toThrow('INVALID_DATE');
    http.expectNone({ method: 'PUT' });
  });

  it('settles an early return from requestedReturnDate, not the late pickup day [§7.2]', async () => {
    const early: Rental = {
      ...delivered,
      status: 'EarlyReturnRequested',
      requestedReturnDate: '2026-06-04',
    };
    const result = firstValueFrom(
      flow.receiveReturn('r1', { grade: 'none', reason: '', notes: '', images: [] }, '2026-06-06'),
    );
    flushGet(`${api.rentals}/r1`, early);
    flushGet(`${api.rentals}/r1`, early);
    const put = http.expectOne({ method: 'PUT', url: `${api.rentals}/r1` });
    // مثال الدليل: الأصلية 100، الفعلية 80، الرسم 4، الاسترداد 16 + التأمين كاملاً
    expect(put.request.body).toMatchObject({
      status: 'Returned',
      actualReturnDate: '2026-06-06',
      earlyReturnFee: 4,
      refundAmount: 16,
      lateFee: 0,
      depositRefunded: 50,
      amountDue: 0,
    });
    put.flush(put.request.body);
    const notes = http.match({ method: 'POST', url: api.notifications });
    expect(notes.map((n) => n.request.body.type)).toEqual(['Returned', 'RefundIssued']);
    expect(notes[1].request.body.params.amount).toBe('66');
    notes.forEach((n) => n.flush({}));
    await result;
  });

  it('charges late days and damage from the deposit and records what is still due [§7.3, §7.4]', async () => {
    const result = firstValueFrom(
      flow.receiveReturn(
        'r1',
        { grade: 'moderate', reason: 'خدش', notes: '', images: ['img'] },
        '2026-06-09',
      ),
    );
    flushGet(`${api.rentals}/r1`, delivered);
    flushGet(`${api.rentals}/r1`, delivered);
    const put = http.expectOne({ method: 'PUT', url: `${api.rentals}/r1` });
    // تأخير يومين × 2 × 10 = 40، وضرر متوسط 50% من 50 = 25، فالمستحق 15
    expect(put.request.body).toMatchObject({
      lateFee: 40,
      damageDeduction: 25,
      depositRefunded: 0,
      amountDue: 15,
      damageReason: 'خدش',
    });
    put.flush(put.request.body);
    const notes = http.match({ method: 'POST', url: api.notifications });
    expect(notes.map((n) => n.request.body.type)).toEqual(['Returned', 'PaymentDue']);
    notes.forEach((n) => n.flush({}));
    await result;
  });

  it('requires a reason and photos for any damage grade [§7.4]', async () => {
    await expect(
      firstValueFrom(
        flow.receiveReturn('r1', { grade: 'minor', reason: '', notes: '', images: [] }),
      ),
    ).rejects.toThrow('DAMAGE_DETAILS_REQUIRED');
  });

  it('cannot confirm PayPal through the simulated payment service', async () => {
    await expect(firstValueFrom(payments.pay('order', 'o1', 'PayPal'))).rejects.toThrow(
      'METHOD_NOT_ALLOWED',
    );
    await expect(firstValueFrom(payments.payDue('r1', 'PayPal'))).rejects.toThrow(
      'METHOD_NOT_ALLOWED',
    );
    http.expectNone({ method: 'PUT' });
    http.expectNone({ method: 'POST' });
  });

  it('does not complete a returned rental while an amount is still due [§7.3]', async () => {
    const returned: Rental = { ...delivered, status: 'Returned', amountDue: 15 };
    const result = firstValueFrom(flow.complete('rental', 'r1'));
    flushGet(`${api.rentals}/r1`, returned);
    await expect(result).rejects.toThrow('NOT_PAID');
    http.expectNone({ method: 'PUT' });
  });
});
