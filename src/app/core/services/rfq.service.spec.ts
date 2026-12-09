import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Order, Product, Quote, Rental, Rfq, User } from '../models';
import { addDays, todayLocal } from '../utils/date.utils';
import { sumMoney } from '../utils/money.utils';
import { AnyRequest, FlowError } from '../utils/request.utils';
import { PackageService, quoteExactRent, quoteExactSale } from './package.service';
import { RequestFlowService } from './request-flow.service';
import {
  awardQuote,
  convertibleQuote,
  effectiveRfqStatus,
  RfqService,
  upsertQuote,
  validateRfqInput,
  withdrawAward,
} from './rfq.service';

const api = environment.api;
const today = '2026-12-10';

const quote = (over: Partial<Quote> = {}): Quote => ({
  id: 'q1',
  businessId: 'c1',
  businessName: 'شركة',
  price: 500,
  details: 'كراسي وطاولات',
  validUntil: addDays(today, 5),
  status: 'Submitted',
  createdAt: '2026-12-01T00:00:00Z',
  ...over,
});

const rfq = (over: Partial<Rfq> = {}): Rfq => ({
  id: 'f1',
  customerId: 'u1',
  title: 'تجهيز حفلة',
  description: 'مئة كرسي',
  eventDate: addDays(today, 20),
  deadline: addDays(today, 3),
  status: 'Open',
  quotes: [],
  createdAt: '2026-12-01T00:00:00Z',
  ...over,
});

const business = (over: Partial<User> = {}): User =>
  ({
    id: 'c1',
    role: 'Company',
    status: 'Approved',
    fullName: 'Owner',
    business: { name: 'شركة' },
    ...over,
  }) as User;

describe('rfq rules [ملحق §10]', () => {
  it('closes lazily after the deadline day', () => {
    expect(effectiveRfqStatus(rfq({ deadline: today }), today)).toBe('Open');
    expect(effectiveRfqStatus(rfq({ deadline: addDays(today, -1) }), today)).toBe('Closed');
    expect(
      effectiveRfqStatus(rfq({ status: 'Awarded', deadline: addDays(today, -1) }), today),
    ).toBe('Awarded');
  });

  it('validates the request dates and budget', () => {
    const ok = {
      title: 'x',
      description: 'y',
      eventDate: addDays(today, 5),
      deadline: addDays(today, 2),
    };
    expect(() => validateRfqInput(ok, today)).not.toThrow();
    for (const bad of [
      { ...ok, title: '  ' },
      { ...ok, deadline: addDays(today, -1) },
      { ...ok, deadline: addDays(today, 6) },
      { ...ok, budget: -1 },
    ]) {
      expect(() => validateRfqInput(bad, today)).toThrow(FlowError);
    }
  });

  it('keeps one quote per supplier and edits it while open', () => {
    const input = { price: 450.456, details: ' تفاصيل ', validUntil: addDays(today, 2) };
    const first = upsertQuote(rfq(), business(), input, 'q9', today);
    expect(first.isNew).toBe(true);
    expect(first.quotes[0]).toMatchObject({
      id: 'q9',
      price: 450.46,
      details: 'تفاصيل',
      businessName: 'شركة',
    });

    const second = upsertQuote(
      rfq({ quotes: first.quotes }),
      business(),
      { ...input, price: 400 },
      'q10',
      today,
    );
    expect(second.isNew).toBe(false);
    expect(second.quotes).toHaveLength(1);
    expect(second.quotes[0]).toMatchObject({ id: 'q9', price: 400 });
  });

  it('refuses quotes on closed requests or with bad input', () => {
    const input = { price: 100, details: 'تفاصيل', validUntil: today };
    expect(() =>
      upsertQuote(rfq({ deadline: addDays(today, -1) }), business(), input, 'q', today),
    ).toThrow(expect.objectContaining({ code: 'RFQ_CLOSED' }));
    expect(() => upsertQuote(rfq(), business(), { ...input, price: 0 }, 'q', today)).toThrow(
      expect.objectContaining({ code: 'INVALID_QUOTE' }),
    );
    expect(() =>
      upsertQuote(rfq(), business(), { ...input, validUntil: addDays(today, -1) }, 'q', today),
    ).toThrow(expect.objectContaining({ code: 'INVALID_QUOTE' }));
  });

  it('awards one valid quote, also after the deadline', () => {
    const r = rfq({
      deadline: addDays(today, -1),
      quotes: [quote(), quote({ id: 'q2', businessId: 'c2' })],
    });
    expect(awardQuote(r, 'q2', today).map((q) => q.status)).toEqual(['Rejected', 'Accepted']);
    expect(() =>
      awardQuote(rfq({ quotes: [quote({ validUntil: addDays(today, -1) })] }), 'q1', today),
    ).toThrow(expect.objectContaining({ code: 'QUOTE_EXPIRED' }));
    expect(() => awardQuote(rfq({ status: 'Awarded', quotes: [quote()] }), 'q1', today)).toThrow(
      FlowError,
    );
  });

  it('lets the winner withdraw before converting, reopening the other quotes', () => {
    const r = rfq({
      status: 'Awarded',
      quotes: [
        quote({ status: 'Accepted' }),
        quote({ id: 'q2', businessId: 'c2', status: 'Rejected' }),
      ],
    });
    expect(withdrawAward(r, 'c1').map((q) => q.status)).toEqual(['Rejected', 'Submitted']);
    expect(() => withdrawAward(r, 'c2')).toThrow(expect.objectContaining({ code: 'NOT_ALLOWED' }));
    const converted = rfq({
      status: 'Awarded',
      quotes: [quote({ status: 'Accepted', linkedId: 'o1' })],
    });
    expect(() => withdrawAward(converted, 'c1')).toThrow(
      expect.objectContaining({ code: 'ALREADY_CONVERTED' }),
    );
    expect(() => convertibleQuote(converted, 'c1')).toThrow(
      expect.objectContaining({ code: 'ALREADY_CONVERTED' }),
    );
    expect(convertibleQuote(r, 'c1').id).toBe('q1');
  });
});

describe('agreed price split [ملحق §10]', () => {
  const p = (id: string, over: Partial<Product>): Product =>
    ({
      id,
      companyId: 'c1',
      name: id,
      offerType: 'both',
      salePrice: 10,
      dailyPrice: 5,
      deposit: 20,
      deliveryCompanyIds: ['d1'],
      ...over,
    }) as Product;
  const items = [
    { itemType: 'product' as const, itemId: 'a', name: 'a', quantity: 2 },
    { itemType: 'product' as const, itemId: 'b', name: 'b', quantity: 1 },
  ];
  const products = [p('a', { salePrice: 10 }), p('b', { salePrice: 30 })];

  it('splits the quote price by normal sale cost, with one bundle delivery fee', () => {
    const q = quoteExactSale(100, items, products, { deliveryFee: 8, setup: false });
    expect(q.normal).toEqual([20, 30]);
    expect(q.shares).toEqual([40, 60]);
    expect(q.deliveryFee).toBe(8);
    expect(q.total).toBe(108);
  });

  it('splits the quote price by rental cost and keeps deposits on top', () => {
    const start = addDays(todayLocal(), 3);
    const q = quoteExactRent(99.99, items, products, start, start);
    expect(sumMoney(q.shares)).toBe(99.99);
    expect(q.deposit).toBe(60);
  });
});

describe('rfq over HTTP', () => {
  let service: RfqService;
  let http: HttpTestingController;
  const createBundle = vi.fn();
  const rollback = vi.fn(() => of([]));
  const approve = vi.fn();
  const flushGet = (url: string, body: object) =>
    http
      .match((r) => r.method === 'GET' && r.url === url)
      .forEach((r: TestRequest) => r.flush(body));
  const flushPut = (url: string) => {
    const put = http.expectOne({ method: 'PUT', url });
    put.flush(put.request.body);
    return put.request.body as Rfq;
  };
  const notifications = () => http.match({ method: 'POST', url: api.notifications });

  beforeEach(() => {
    createBundle.mockReset();
    rollback.mockClear();
    approve.mockReset();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: PackageService, useValue: { createBundle, rollback } },
        { provide: RequestFlowService, useValue: { approve } },
      ],
    });
    service = TestBed.inject(RfqService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('refuses quotes from unapproved accounts', async () => {
    await expect(
      firstValueFrom(
        service.submitQuote('f1', business({ status: 'Pending' }), {
          price: 1,
          details: 'x',
          validUntil: '',
        }),
      ),
    ).rejects.toMatchObject({ code: 'NOT_APPROVED' });
  });

  it('notifies the customer only for a new quote', async () => {
    const input = { price: 300, details: 'تفاصيل العرض', validUntil: addDays(todayLocal(), 2) };
    const open = rfq({ deadline: addDays(todayLocal(), 3), eventDate: addDays(todayLocal(), 9) });

    const first = firstValueFrom(service.submitQuote('f1', business(), input));
    flushGet(`${api.rfqs}/f1`, open);
    const saved = flushPut(`${api.rfqs}/f1`);
    expect(saved.quotes).toHaveLength(1);
    const sent = notifications();
    expect(sent.map((r) => r.request.body.type)).toEqual(['NewQuote']);
    sent.forEach((r) => r.flush({ id: 'n1' }));
    await first;

    const second = firstValueFrom(service.submitQuote('f1', business(), { ...input, price: 250 }));
    flushGet(`${api.rfqs}/f1`, saved);
    expect(flushPut(`${api.rfqs}/f1`).quotes[0].price).toBe(250);
    expect(notifications()).toHaveLength(0);
    await second;
  });

  it('accepts a quote and tells only suppliers who were waiting', async () => {
    const r = rfq({
      quotes: [
        quote({ validUntil: addDays(todayLocal(), 3) }),
        quote({ id: 'q2', businessId: 'c2', validUntil: addDays(todayLocal(), 3) }),
        quote({ id: 'q3', businessId: 'c3', status: 'Rejected' }),
      ],
    });
    const done = firstValueFrom(service.accept('f1', { id: 'u1' } as User, 'q2'));
    flushGet(`${api.rfqs}/f1`, r);
    const saved = flushPut(`${api.rfqs}/f1`);
    expect(saved.status).toBe('Awarded');
    flushGet(`${api.users}/c1`, business());
    flushGet(`${api.users}/c2`, business({ id: 'c2', role: 'ServiceProvider' }));
    const sent = notifications();
    expect(
      sent.map((x) => [x.request.body.userId, x.request.body.type, x.request.body.link]),
    ).toEqual([
      ['c1', 'QuoteRejected', '/company/rfqs?rfq=f1'],
      ['c2', 'QuoteAccepted', '/provider/rfqs?rfq=f1'],
    ]);
    sent.forEach((x) => x.flush({ id: 'n' }));
    await done;
  });

  const awarded = () =>
    rfq({ status: 'Awarded', quotes: [quote({ status: 'Accepted', price: 900 })] });
  const spec = {
    offerType: 'rent' as const,
    items: [
      { itemType: 'product' as const, itemId: 'a', name: 'a', quantity: 2 },
      { itemType: 'product' as const, itemId: 'b', name: 'b', quantity: 1 },
    ],
    input: { addressId: 'ad1', startDate: '2026-12-20', endDate: '2026-12-21' },
    deadlineHours: 24,
  };

  it('converts the winning quote into an approved bundle and links it', async () => {
    const created = [{ id: 'r1' }, { id: 'r2' }] as Rental[];
    createBundle.mockReturnValue(of(created));
    approve.mockReturnValue(of(created[0]));

    const done = firstValueFrom(service.convert('f1', business(), spec));
    flushGet(`${api.rfqs}/f1`, awarded());
    const [pkg, customerId, , opts] = createBundle.mock.calls[0];
    expect(pkg).toMatchObject({
      ownerId: 'c1',
      ownerRole: 'Company',
      offerType: 'rent',
      price: 900,
    });
    expect(customerId).toBe('u1');
    expect(opts.exact).toBe(true);
    expect(opts.links).toMatchObject({ rfqId: 'f1', quoteId: 'q1' });
    expect(opts.links.bundleId).toBeTruthy();
    expect(approve).toHaveBeenCalledWith('rental', 'r1', 24);

    flushGet(`${api.rfqs}/f1`, awarded());
    expect(flushPut(`${api.rfqs}/f1`).quotes[0]).toMatchObject({
      linkedType: 'rental',
      linkedId: 'r1',
    });
    expect(await done).toEqual({ kind: 'rental', ids: ['r1', 'r2'] });
  });

  it('cancels the created requests when availability fails', async () => {
    const created = [{ id: 'o1' }] as Order[];
    createBundle.mockReturnValue(of(created));
    approve.mockReturnValue(throwError(() => new FlowError('NOT_AVAILABLE')));

    const done = firstValueFrom(service.convert('f1', business(), { ...spec, offerType: 'sale' }));
    flushGet(`${api.rfqs}/f1`, awarded());
    await expect(done).rejects.toMatchObject({ code: 'NOT_AVAILABLE' });
    expect(createBundle.mock.calls[0][3].links.bundleId).toBeUndefined();
    expect(rollback).toHaveBeenCalledWith('order', created as AnyRequest[]);
  });

  it('refuses a supplier who did not win', async () => {
    const done = firstValueFrom(service.convert('f1', business({ id: 'c9' }), spec));
    flushGet(`${api.rfqs}/f1`, awarded());
    await expect(done).rejects.toMatchObject({ code: 'NOT_ALLOWED' });
    expect(createBundle).not.toHaveBeenCalled();
  });
});
