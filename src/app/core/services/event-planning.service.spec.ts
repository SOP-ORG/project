import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  AppNotification,
  Booking,
  EventPlan,
  EventRequirement,
  Order,
  Rental,
  User,
} from '../models';
import { addDays } from '../utils/date.utils';
import { FlowError } from '../utils/request.utils';
import {
  canDo,
  eventBudget,
  EventPlanningService,
  EventRequest,
  eventReminders,
  teamRecipients,
  titleKey,
  eventRole,
  requirementStatusFor,
  splitRequirement,
  syncRequirements,
} from './event-planning.service';

const api = environment.api;

const plan = (over: Partial<EventPlan> = {}): EventPlan => ({
  id: 'e1',
  customerId: 'u1',
  name: 'زفاف',
  type: 'Wedding',
  date: '2026-12-20',
  location: 'عمّان',
  attendees: 100,
  budget: 1000,
  requirements: [],
  tasks: [],
  team: [
    { email: 'Editor@Mail.com', role: 'Editor' },
    { email: 'viewer@mail.com', role: 'Viewer' },
  ],
  schedule: [],
  createdAt: '2026-12-01T00:00:00Z',
  ...over,
});

const user = (over: Partial<User> = {}): User =>
  ({ id: 'u1', email: 'owner@mail.com', role: 'Customer', fullName: 'Owner', ...over }) as User;

const req = (over: Partial<EventRequirement> = {}): EventRequirement => ({
  id: 'q1',
  title: 'كراسي',
  categoryId: 'c1',
  quantity: 10,
  status: 'Needed',
  ...over,
});

const order = (over: Partial<Order> = {}): EventRequest => ({
  kind: 'order',
  r: { id: 'o1', status: 'Confirmed', totalCost: 200, ...over } as Order,
});
const rental = (over: Partial<Rental> = {}): EventRequest => ({
  kind: 'rental',
  r: { id: 'r1', status: 'Confirmed', totalCost: 350, deposit: 50, ...over } as Rental,
});
const booking = (over: Partial<Booking> = {}): EventRequest => ({
  kind: 'booking',
  r: { id: 'b1', status: 'Pending', totalCost: 120, ...over } as Booking,
});

describe('event roles [ملحق §11.1]', () => {
  it('gives the owner, then team members by email (case-insensitive)', () => {
    const e = plan();
    expect(eventRole(e, user())).toBe('Owner');
    expect(eventRole(e, user({ id: 'u2', email: ' editor@mail.com ' }))).toBe('Editor');
    expect(eventRole(e, user({ id: 'u3', email: 'viewer@mail.com' }))).toBe('Viewer');
    expect(eventRole(e, user({ id: 'u4', email: 'other@mail.com' }))).toBeNull();
    expect(eventRole(e, null)).toBeNull();
  });

  it('lets editors edit but only the owner manage and link', () => {
    expect(canDo('Owner', 'manage')).toBe(true);
    expect(canDo('Owner', 'link')).toBe(true);
    expect(canDo('Editor', 'edit')).toBe(true);
    expect(canDo('Editor', 'manage')).toBe(false);
    expect(canDo('Editor', 'link')).toBe(false);
    expect(canDo('Viewer', 'view')).toBe(true);
    expect(canDo('Viewer', 'edit')).toBe(false);
    expect(canDo(null, 'view')).toBe(false);
  });
});

describe('requirement status follows its request [ملحق §11.2]', () => {
  it('maps request statuses', () => {
    expect(requirementStatusFor('Pending')).toBe('Linked');
    expect(requirementStatusFor('AwaitingPayment')).toBe('Linked');
    expect(requirementStatusFor('Confirmed')).toBe('Done');
    expect(requirementStatusFor('Completed')).toBe('Done');
    expect(requirementStatusFor('Rejected')).toBe('Needed');
    expect(requirementStatusFor('Cancelled')).toBe('Needed');
    expect(requirementStatusFor(undefined)).toBe('Needed');
  });

  it('marks Done, unlinks failed requests, and returns null when nothing changes', () => {
    const reqs = [
      req({ id: 'q1', status: 'Linked', linkedType: 'order', linkedId: 'o1' }),
      req({ id: 'q2', status: 'Linked', linkedType: 'booking', linkedId: 'b1' }),
      req({ id: 'q3' }),
    ];
    const next = syncRequirements(reqs, [order(), booking({ status: 'Expired' })])!;
    expect(next[0].status).toBe('Done');
    expect(next[1]).toMatchObject({ status: 'Needed', linkedId: undefined, linkedType: undefined });
    expect(next[2]).toBe(reqs[2]);
    expect(syncRequirements(next, [order()])).toBeNull();
  });

  it('leaves a requirement alone when its request is unknown', () => {
    const reqs = [req({ status: 'Linked', linkedType: 'order', linkedId: 'gone' })];
    expect(syncRequirements(reqs, [])).toBeNull();
  });

  it('splits an unlinked requirement by quantity', () => {
    const out = splitRequirement([req()], 'q1', 4, 'q9');
    expect(out.map((x) => [x.id, x.quantity])).toEqual([
      ['q1', 4],
      ['q9', 6],
    ]);
    for (const bad of [0, 10, 2.5]) {
      expect(() => splitRequirement([req()], 'q1', bad, 'q9')).toThrow(FlowError);
    }
    expect(() => splitRequirement([req({ linkedId: 'o1' })], 'q1', 4, 'q9')).toThrow(FlowError);
  });
});

describe('event budget [ملحق §11.3]', () => {
  it('commits confirmed requests without deposit, keeps pending apart, and subtracts refunds', () => {
    const b = eventBudget(1000, [
      order(),
      rental({ refundAmount: 30 }),
      booking(),
      order({ id: 'o2', status: 'Cancelled', totalCost: 999 }),
    ]);
    // 200 + (350 - 50) - 30
    expect(b.committed).toBe(470);
    expect(b.pending).toBe(120);
    expect(b.refundableDeposits).toBe(50);
    expect(b.refunds).toBe(30);
    expect(b.remaining).toBe(530);
    expect(b.usedPercent).toBe(47);
  });

  it('counts the deposit actually returned after the rental, and late fees as spend', () => {
    const b = eventBudget(100, [rental({ status: 'Returned', depositRefunded: 20, lateFee: 15 })]);
    expect(b.committed).toBe(315);
    expect(b.refundableDeposits).toBe(20);
    expect(b.remaining).toBe(-215);
    expect(b.usedPercent).toBe(315);
  });

  it('avoids dividing by a zero budget', () => {
    expect(eventBudget(0, [order()]).usedPercent).toBe(0);
  });
});

describe('event reminders [ملحق §12.3]', () => {
  const today = '2026-12-10';
  const e3 = plan({ id: 'e3', date: addDays(today, 3) });
  const e1 = plan({ id: 'e4', date: addDays(today, 1) });
  const far = plan({ id: 'e5', date: addDays(today, 5) });

  it('reminds owner and team 3 days and 1 day before, once each', () => {
    const due = eventReminders(user(), [e3, e1, far], [], today);
    expect(due.map((d) => d.id)).toEqual(['e3-3d', 'e4-1d']);
    const sent = {
      type: 'EventReminder',
      link: '/events/e3',
      params: { id: 'e3-3d' },
    } as unknown as AppNotification;
    expect(eventReminders(user(), [e3], [sent], today)).toEqual([]);
    expect(
      eventReminders(user({ id: 'u2', email: 'editor@mail.com' }), [e3], [], today),
    ).toHaveLength(1);
  });

  it('skips strangers and business accounts', () => {
    expect(eventReminders(user({ id: 'x', email: 'x@mail.com' }), [e3], [], today)).toEqual([]);
    expect(eventReminders(user({ role: 'Company' }), [e3], [], today)).toEqual([]);
  });
});

describe('team invites over HTTP [ملحق §11.1]', () => {
  let planning: EventPlanningService;
  let http: HttpTestingController;
  const flushGet = (url: string, body: object) =>
    http
      .match((r) => r.method === 'GET' && r.url === url)
      .forEach((r: TestRequest) => r.flush(body));

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    planning = TestBed.inject(EventPlanningService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  const invite = (email: string) => {
    const result = firstValueFrom(planning.invite(plan(), user(), email, 'Viewer'));
    return result;
  };

  it('adds a customer account by normalized email', async () => {
    const done = invite('  New@Mail.com ');
    flushGet(api.users, [user({ id: 'u9', email: 'new@mail.com' })]);
    flushGet(`${api.events}/e1`, plan());
    const put = http.expectOne({ method: 'PUT', url: `${api.events}/e1` });
    expect(put.request.body.team).toContainEqual({ email: 'new@mail.com', role: 'Viewer' });
    put.flush(put.request.body);
    expect((await done).team).toHaveLength(3);
  });

  it('refuses self, unknown, business and duplicate emails', async () => {
    await expect(invite('OWNER@mail.com')).rejects.toMatchObject({ code: 'INVITE_SELF' });

    const unknown = invite('ghost@mail.com');
    flushGet(api.users, []);
    await expect(unknown).rejects.toMatchObject({ code: 'INVITE_NO_ACCOUNT' });

    const company = invite('shop@mail.com');
    flushGet(api.users, [user({ id: 'c1', email: 'shop@mail.com', role: 'Company' })]);
    await expect(company).rejects.toMatchObject({ code: 'INVITE_NOT_CUSTOMER' });

    const dup = invite('viewer@mail.com');
    flushGet(api.users, [user({ id: 'u3', email: 'viewer@mail.com' })]);
    flushGet(`${api.events}/e1`, plan());
    await expect(dup).rejects.toMatchObject({ code: 'INVITE_EXISTS' });
  });

  it('refuses an editor who tries to manage the team', async () => {
    const done = firstValueFrom(
      planning.invite(
        plan(),
        user({ id: 'u2', email: 'editor@mail.com' }),
        'new@mail.com',
        'Editor',
      ),
    );
    flushGet(api.users, [user({ id: 'u9', email: 'new@mail.com' })]);
    flushGet(`${api.events}/e1`, plan());
    await expect(done).rejects.toMatchObject({ code: 'NOT_ALLOWED' });
  });
});

describe('teamRecipients', () => {
  it('notifies the owner and registered team members, not the person who changed it', () => {
    const users = [
      { id: '1', email: 'owner@x.test' },
      { id: '2', email: 'Editor@x.test' },
      { id: '3', email: 'stranger@x.test' },
    ];
    const event = {
      customerId: '1',
      team: [{ email: 'editor@x.test', role: 'Editor' as const }],
    };
    expect(teamRecipients(event, users, '2')).toEqual(['1']);
    expect(teamRecipients(event, users, '1')).toEqual(['2']);
  });
});

describe('titleKey', () => {
  it('keeps requests of different kinds apart when their ids repeat', () => {
    expect(titleKey('order', '15')).not.toBe(titleKey('booking', '15'));
  });
});
