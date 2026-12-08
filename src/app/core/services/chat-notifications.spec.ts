import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AppNotification, Booking, Message, Rental, ServiceItem } from '../models';
import {
  applySuggestion,
  BookingChangeService,
  bookingCostOf,
  normalizeSuggestion,
  overdueChange,
} from './booking-change.service';
import { summarizeThreads } from './chat.service';
import { dueReminders } from './notification-feed.service';

const api = environment.api;

const service: ServiceItem = {
  id: 's1',
  providerId: 'pr1',
  type: 'venue',
  pricingModel: 'perHour',
  basePrice: 20,
  capacity: 1,
  workingDays: [0, 1, 2, 3, 4, 5, 6],
  openTime: '08:00',
  closeTime: '23:00',
} as unknown as ServiceItem;

function booking(over: Partial<Booking> = {}): Booking {
  return {
    id: 'b1',
    customerId: 'u1',
    providerId: 'pr1',
    serviceId: 's1',
    serviceType: 'venue',
    date: '2099-01-10',
    startTime: '18:00',
    endTime: '20:00',
    guests: 50,
    unitPrice: 20,
    totalCost: 40,
    status: 'Confirmed',
    changes: [],
    createdAt: '2026-01-01T00:00:00Z',
    ...over,
  };
}

describe('booking changes from chat — pure rules [ملحق §8]', () => {
  it('treats out-of-range model output as None', () => {
    expect(normalizeSuggestion({ intent: 'ExtendDuration', params: { hours: 0.25 } }).intent).toBe(
      'None',
    );
    expect(normalizeSuggestion({ intent: 'ExtendDuration', params: { hours: 1.3 } }).intent).toBe(
      'None',
    );
    expect(normalizeSuggestion({ intent: 'ExtendDuration', params: { hours: 13 } }).intent).toBe(
      'None',
    );
    expect(normalizeSuggestion({ intent: 'ChangeGuests', params: { guests: 2.5 } }).intent).toBe(
      'None',
    );
    expect(
      normalizeSuggestion({ intent: 'ChangeDate', params: { date: '2020-01-01' } }, '2026-06-01')
        .intent,
    ).toBe('None');
    expect(normalizeSuggestion({ intent: 'ExtendDuration', params: { hours: 2 } })).toEqual({
      intent: 'ExtendDuration',
      params: { hours: 2 },
    });
  });

  it('extends within the same day only, and keeps the times when moving the date', () => {
    expect(
      applySuggestion(booking(), { intent: 'ExtendDuration', params: { hours: 2 } })?.endTime,
    ).toBe('22:00');
    expect(
      applySuggestion(booking({ endTime: '23:00' }), {
        intent: 'ExtendDuration',
        params: { hours: 1 },
      }),
    ).toBeNull();
    const moved = applySuggestion(booking(), {
      intent: 'ChangeDate',
      params: { date: '2099-02-01' },
    })!;
    expect([moved.date, moved.startTime, moved.endTime]).toEqual(['2099-02-01', '18:00', '20:00']);
  });

  it('prices with the unit price saved at booking time', () => {
    expect(bookingCostOf({ ...service, basePrice: 99 }, booking({ endTime: '22:00' }))).toBe(80);
  });

  it('finds an unpaid change whose deadline passed', () => {
    const b = booking({
      changes: [
        {
          type: 'ExtendDuration',
          oldValue: '20:00',
          newValue: '22:00',
          extraCost: 40,
          paid: false,
          at: '',
          dueBy: '2026-01-01T00:00:00Z',
        },
      ],
    });
    expect(overdueChange(b, new Date('2026-01-02'))).toBeTruthy();
    expect(overdueChange(b, new Date('2025-12-31'))).toBeUndefined();
  });
});

describe('BookingChangeService (HTTP)', () => {
  let changes: BookingChangeService;
  let http: HttpTestingController;
  const flushGet = (url: string, body: object) =>
    http
      .match((r) => r.method === 'GET' && r.url === url)
      .forEach((r: TestRequest) => r.flush(body));

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    changes = TestBed.inject(BookingChangeService);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  const message: Message = {
    id: 'm1',
    threadType: 'booking',
    threadId: 'b1',
    senderId: 'u1',
    receiverId: 'pr1',
    text: 'ممكن تزيدني ساعتين؟',
    aiSuggestion: { intent: 'ExtendDuration', params: { hours: 2 }, applied: false },
    read: false,
    createdAt: '',
  };

  it('applies a confirmed change: holds the new time, records the difference, keeps totalCost', async () => {
    const result = firstValueFrom(changes.apply(message, new Date('2026-06-01T10:00:00')));
    flushGet(`${api.bookings}/b1`, booking());
    flushGet(`${api.services}/s1`, service);
    flushGet(api.bookings, [booking()]);
    flushGet(`${api.bookings}/b1`, booking());
    const put = http.expectOne({ method: 'PUT', url: `${api.bookings}/b1` });
    expect(put.request.body.endTime).toBe('22:00');
    expect(put.request.body.totalCost).toBe(40); // يزيد عند الدفع فقط
    expect(put.request.body.changes[0]).toMatchObject({
      type: 'ExtendDuration',
      oldValue: '20:00',
      newValue: '22:00',
      extraCost: 40,
      paid: false,
    });
    expect(put.request.body.changes[0].dueBy).toBe(new Date('2026-06-02T10:00:00').toISOString());
    put.flush(put.request.body);

    const notes = http.match({ method: 'POST', url: api.notifications });
    expect(notes.map((n) => n.request.body.type)).toEqual(['ChangeApplied', 'PaymentDue']);
    notes.forEach((n) => n.flush({}));

    flushGet(`${api.messages}/m1`, message);
    const msgPut = http.expectOne({ method: 'PUT', url: `${api.messages}/m1` });
    expect(msgPut.request.body.aiSuggestion.applied).toBe(true);
    msgPut.flush(msgPut.request.body);
    expect((await result).endTime).toBe('22:00');
  });

  it('refuses a change when the new time overlaps another booking', async () => {
    const result = firstValueFrom(changes.apply(message, new Date('2026-06-01T10:00:00')));
    flushGet(`${api.bookings}/b1`, booking());
    flushGet(`${api.services}/s1`, service);
    flushGet(api.bookings, [
      booking(),
      booking({ id: 'b2', startTime: '21:00', endTime: '23:00' }),
    ]);
    await expect(result).rejects.toThrow('NOT_AVAILABLE');
    http.expectNone({ method: 'PUT' });
  });

  it('adds the difference to totalCost only when it is paid', async () => {
    const pending = booking({
      endTime: '22:00',
      changes: [
        {
          type: 'ExtendDuration',
          oldValue: '20:00',
          newValue: '22:00',
          extraCost: 40,
          paid: false,
          at: '',
          dueBy: '2099-01-01T00:00:00Z',
        },
      ],
    });
    const result = firstValueFrom(changes.payDifference('b1'));
    flushGet(`${api.bookings}/b1`, pending);
    const put = http.expectOne({ method: 'PUT', url: `${api.bookings}/b1` });
    expect(put.request.body.totalCost).toBe(80);
    expect(put.request.body.changes[0].paid).toBe(true);
    put.flush(put.request.body);
    http.expectOne({ method: 'POST', url: api.notifications }).flush({});
    await result;
  });

  it('reverts an unpaid change after its deadline and notifies both sides', async () => {
    const overdue = booking({
      endTime: '22:00',
      changes: [
        {
          type: 'ExtendDuration',
          oldValue: '20:00',
          newValue: '22:00',
          extraCost: 40,
          paid: false,
          at: '',
          dueBy: '2026-01-01T00:00:00Z',
        },
      ],
    });
    const result = firstValueFrom(changes.revertOverdue([overdue], new Date('2026-01-02')));
    flushGet(`${api.bookings}/b1`, overdue);
    const put = http.expectOne({ method: 'PUT', url: `${api.bookings}/b1` });
    expect(put.request.body.endTime).toBe('20:00');
    expect(put.request.body.changes[0].reverted).toBe(true);
    put.flush(put.request.body);
    const notes = http.match({ method: 'POST', url: api.notifications });
    expect(notes.map((n) => [n.request.body.type, n.request.body.userId])).toEqual([
      ['Expired', 'u1'],
      ['Expired', 'pr1'],
    ]);
    notes.forEach((n) => n.flush({}));
    expect((await result)[0].endTime).toBe('20:00');
  });
});

describe('chat inbox and reminders', () => {
  const msg = (over: Partial<Message>): Message => ({
    id: 'x',
    threadType: 'booking',
    threadId: 'b1',
    senderId: 'u1',
    receiverId: 'pr1',
    text: '',
    read: false,
    createdAt: '2026-01-01T10:00:00Z',
    ...over,
  });

  it('groups messages by thread, newest first, counting only unread received ones', () => {
    const threads = summarizeThreads(
      [
        msg({ id: '1', createdAt: '2026-01-01T10:00:00Z' }),
        msg({ id: '2', senderId: 'pr1', receiverId: 'u1', createdAt: '2026-01-01T11:00:00Z' }),
        msg({
          id: '3',
          threadType: 'rental',
          threadId: 'r1',
          senderId: 'c1',
          receiverId: 'u1',
          createdAt: '2026-01-02T09:00:00Z',
        }),
      ],
      'u1',
    );
    expect(threads.map((t) => [t.threadType, t.otherId, t.last.id, t.unread])).toEqual([
      ['rental', 'c1', '3', 1],
      ['booking', 'pr1', '2', 1],
    ]);
  });

  it('creates ReturnDue the day before the end, once [ملحق §12.3]', () => {
    const r = {
      id: 'r1',
      customerId: 'u1',
      companyId: 'c1',
      endDate: '2026-06-02',
      startDate: '2026-05-28',
      status: 'Delivered',
    } as Rental;
    const user = { id: 'u1', role: 'Customer' as const };
    expect(dueReminders(user, [r], [], '2026-06-01')).toEqual([
      { userId: 'u1', type: 'ReturnDue', link: '/me/rentals', id: 'r1' },
    ]);
    const existing = [
      {
        type: 'ReturnDue',
        link: '/me/rentals',
        params: { id: 'r1' },
      } as unknown as AppNotification,
    ];
    expect(dueReminders(user, [r], existing, '2026-06-01')).toEqual([]);
  });

  it('creates DeliveryDue for the company the day before a confirmed rental starts', () => {
    const r = {
      id: 'r1',
      customerId: 'u1',
      companyId: 'c1',
      startDate: '2026-06-02',
      endDate: '2026-06-05',
      status: 'Confirmed',
    } as Rental;
    expect(
      dueReminders({ id: 'c1', role: 'Company' }, [r], [], '2026-06-01').map((d) => d.type),
    ).toEqual(['DeliveryDue']);
  });
});
