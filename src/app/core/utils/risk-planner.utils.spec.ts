import { describe, expect, it } from 'vitest';
import { Booking, EventPlan, Order, Product, Rental, ServiceItem } from '../models';
import type { EventBudget, EventRequest } from '../services/event-planning.service';
import { backupOptions, detectRisks, isOutdoor, riskFact } from './risk-planner.utils';

const event = (over: Partial<EventPlan> = {}): EventPlan =>
  ({
    id: 'e1',
    customerId: 'u1',
    name: 'Wedding',
    type: 'Wedding',
    date: '2026-12-20',
    location: 'Amman hall',
    attendees: 200,
    budget: 1000,
    requirements: [],
    tasks: [],
    team: [],
    schedule: [],
    createdAt: '',
    ...over,
  }) as EventPlan;

const budget = (committed = 0, pending = 0, total = 1000): EventBudget => ({
  budget: total,
  committed,
  pending,
  refundableDeposits: 0,
  refunds: 0,
  remaining: total - committed,
  usedPercent: Math.round((committed / total) * 100),
});

const order = (id: string, status: Order['status'], companyId = 'c1'): EventRequest => ({
  kind: 'order',
  r: { id, status, companyId, items: [] } as unknown as Order,
});
const rental = (
  id: string,
  startDate: string,
  status: Rental['status'] = 'Confirmed',
): EventRequest => ({
  kind: 'rental',
  r: { id, status, companyId: 'c2', startDate, endDate: startDate } as unknown as Rental,
});
const booking = (over: Partial<Booking>): EventRequest => ({
  kind: 'booking',
  r: {
    id: 'b1',
    status: 'Confirmed',
    providerId: 'p1',
    serviceType: 'venue',
    date: '2026-12-20',
    guests: 200,
    ...over,
  } as Booking,
});

const run = (e: EventPlan, requests: EventRequest[], b = budget(), today = '2026-12-10') =>
  detectRisks({
    event: e,
    requests,
    budget: b,
    titleOf: (x) => `item-${x.r.id}`,
    categoryOf: (x) => (x.r.id.startsWith('x') ? undefined : 'cat1'),
    today,
  });

describe('detectRisks', () => {
  it('returns nothing for a past event', () => {
    expect(run(event({ date: '2026-12-01' }), [order('1', 'Pending')])).toEqual([]);
  });

  it('flags unconfirmed requests, high within a week', () => {
    const far = run(event(), [order('1', 'Pending')], budget(), '2026-11-01');
    expect(far[0]).toMatchObject({ kind: 'unconfirmed', level: 'medium', ownerId: 'c1' });
    const near = run(event(), [order('1', 'AwaitingPayment')], budget(), '2026-12-15');
    expect(near[0]).toMatchObject({
      kind: 'unconfirmed',
      level: 'high',
      request: { kind: 'order', id: '1' },
    });
  });

  it('flags a failed request only when nothing active replaces it', () => {
    expect(run(event(), [order('1', 'Rejected')]).map((r) => r.kind)).toEqual(['failed']);
    expect(run(event(), [order('1', 'Rejected'), order('2', 'Confirmed')])).toEqual([]);
    // linked from a requirement: still a risk
    const e = event({
      requirements: [
        {
          id: 'q',
          title: 'Chairs',
          categoryId: 'cat1',
          quantity: 1,
          status: 'Linked',
          linkedId: '1',
        },
      ],
    });
    expect(run(e, [order('1', 'Cancelled'), order('2', 'Confirmed')]).map((r) => r.kind)).toEqual([
      'failed',
    ]);
  });

  it('flags rentals delivered on or after the event day', () => {
    const risks = run(event(), [
      rental('r1', '2026-12-20'),
      rental('r2', '2026-12-21'),
      rental('r3', '2026-12-18'),
    ]);
    // all three come from one supplier, so that risk is expected too
    expect(
      risks.filter((r) => r.kind === 'delivery').map((r) => [r.kind, r.level, r.request?.id]),
    ).toEqual([
      ['delivery', 'high', 'r2'],
      ['delivery', 'medium', 'r1'],
    ]);
  });

  it('flags venue capacity and booking date mismatches', () => {
    const risks = run(event(), [booking({ guests: 150, date: '2026-12-19' })]);
    expect(risks.map((r) => r.kind).sort()).toEqual(['capacity', 'dateMismatch']);
    expect(risks.find((r) => r.kind === 'capacity')?.params).toMatchObject({
      guests: 150,
      attendees: 200,
    });
  });

  it('rates uncovered requirements by days left', () => {
    const e = event({
      requirements: [
        { id: 'q', title: 'Sound', categoryId: 'cat9', quantity: 2, status: 'Needed' },
      ],
    });
    expect(run(e, [], budget(), '2026-12-15')[0]).toMatchObject({
      kind: 'uncovered',
      level: 'high',
      categoryId: 'cat9',
    });
    expect(run(e, [], budget(), '2026-12-01')[0].level).toBe('medium');
    expect(run(e, [], budget(), '2026-10-01')[0].level).toBe('low');
  });

  it('flags budget overrun and near-limit spending', () => {
    expect(run(event(), [], budget(900, 200))[0]).toMatchObject({
      kind: 'budget',
      level: 'high',
      params: { amount: 100, percent: 110 },
    });
    expect(run(event(), [], budget(920, 0))[0]).toMatchObject({ kind: 'budget', level: 'medium' });
    expect(run(event(), [], budget(500, 0))).toEqual([]);
  });

  it('flags open tasks close to the event', () => {
    const e = event({
      tasks: [
        { id: 't1', title: 'a', done: false },
        { id: 't2', title: 'b', done: false },
        { id: 't3', title: 'c', done: true },
      ],
    } as Partial<EventPlan>);
    expect(run(e, [], budget(), '2026-12-16').map((r) => r.kind)).toEqual(['tasks']);
    expect(run(e, [], budget(), '2026-12-01')).toEqual([]);
  });

  it('flags dependence on one supplier', () => {
    const risks = run(event(), [
      order('1', 'Confirmed'),
      order('2', 'Confirmed'),
      order('3', 'Confirmed', 'c9'),
    ]);
    expect(risks).toEqual([
      expect.objectContaining({ kind: 'singleSupplier', level: 'low', ownerId: 'c1' }),
    ]);
  });

  it('adds seasonal weather only for outdoor events', () => {
    expect(run(event({ location: 'Garden of the hotel' }), []).map((r) => r.kind)).toEqual([
      'weatherRain',
    ]);
    expect(
      run(event({ location: 'حديقة الفندق', date: '2027-07-10' }), [], budget(), '2027-07-01').map(
        (r) => r.kind,
      ),
    ).toEqual(['weatherHeat']);
    expect(run(event({ location: 'Grand hall' }), [])).toEqual([]);
    expect(isOutdoor({ location: 'قاعة بمساحة كبيرة', description: '' })).toBe(false);
  });

  it('sorts by level and numbers the risks', () => {
    const risks = run(event({ location: 'garden' }), [
      order('x1', 'Rejected'),
      rental('r2', '2026-12-20'),
    ]);
    expect(risks.map((r) => [r.id, r.level])).toEqual([
      ['R1', 'high'],
      ['R2', 'medium'],
      ['R3', 'medium'],
    ]);
    expect(riskFact(risks[0])).toContain('R1 [high]');
  });
});

describe('backupOptions', () => {
  const products = [
    { id: 'p1', name: 'A', categoryId: 'cat1', companyId: 'c1', ratingAvg: 5 },
    { id: 'p2', name: 'B', categoryId: 'cat1', companyId: 'c2', ratingAvg: 3 },
    { id: 'p3', name: 'C', categoryId: 'cat1', companyId: 'c3', ratingAvg: 4 },
    { id: 'p4', name: 'D', categoryId: 'cat2', companyId: 'c2', ratingAvg: 5 },
    { id: 'p5', name: 'E', categoryId: 'cat1', companyId: 'gone', ratingAvg: 5 },
  ] as Product[];
  const services = [
    { id: 's1', name: 'Hall', categoryId: 'cat1', providerId: 'v1', type: 'venue', ratingAvg: 3.5 },
  ] as ServiceItem[];
  const approved = new Set(['c1', 'c2', 'c3', 'v1']);

  it('suggests other approved suppliers in the same category, best rated first', () => {
    const list = backupOptions({ categoryId: 'cat1', ownerId: 'c1' }, products, services, approved);
    expect(list.map((o) => o.id)).toEqual(['p3', 's1', 'p2']);
    expect(list[1].link).toEqual(['/venues', 's1']);
  });

  it('prefers suppliers whose name matches the item when a category mixes things', () => {
    const mixed = [
      { id: 'l1', name: 'إضاءة مسرح LED', categoryId: 'av', companyId: 'c2', ratingAvg: 2 },
      { id: 's1', name: 'speakers', categoryId: 'av', companyId: 'c3', ratingAvg: 5 },
      { id: 's2', name: 'نظام صوت مع ميكروفونين', categoryId: 'av', companyId: 'c2', ratingAvg: 4 },
    ] as Product[];
    const risk = { categoryId: 'av', params: { title: 'الإضاءة', n: 6 } };
    expect(backupOptions(risk, mixed, [], approved).map((o) => o.id)).toEqual(['l1']);
    // نوع معروف (جهاز عرض) بلا بديل من نوعه: لا نقترح صوتاً أو إضاءة بدلاً منه (QA 2026-12-11).
    const none = { categoryId: 'av', params: { title: 'Projector' } };
    expect(backupOptions(none, mixed, [], approved)).toEqual([]);
    // عنوان بلا نوع معروف: يبقى التصنيف كله احتياطاً.
    const generic = { categoryId: 'av', params: { title: 'تجهيزات تقنية' } };
    expect(backupOptions(generic, mixed, [], approved).map((o) => o.id)).toEqual(['s1', 's2', 'l1']);
  });

  it('returns nothing without a category', () => {
    expect(backupOptions({}, products, services, approved)).toEqual([]);
  });
});
