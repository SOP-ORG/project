import { Booking, Order, Product, Rental, ServiceItem } from '../models';
import {
  availableForPeriod,
  availableForSale,
  isSlotAvailable,
  isWithinWorkingHours,
  peakConcurrentBookings,
} from './availability.service';
import {
  bookingUnitPrice,
  calculateBookingCost,
  calculateOrderCost,
  calculateEarlyReturn,
  calculateLateFee,
  calculateRentalCost,
  pricingSnapshotOf,
  settleDeposit,
} from './pricing.service';

const NOW = new Date(2026, 5, 1, 10, 0); // 2026-06-01 محلياً

function product(over: Partial<Product> = {}): Product {
  return {
    id: 'p1',
    companyId: 'c1',
    categoryId: 'cat',
    name: 'كرسي',
    description: '',
    images: [],
    offerType: 'both',
    salePrice: 30,
    dailyPrice: 2,
    weeklyPrice: 10,
    deposit: 5,
    deliveryCompanyIds: ['d1'],
    earlyReturnFeePercent: 20,
    totalQuantity: 10,
    soldQuantity: 0,
    condition: 'New',
    specifications: [],
    qrCode: 'q',
    keywords: [],
    ratingAvg: 0,
    ratingCount: 0,
    createdAt: '2026-01-01T00:00:00Z',
    ...over,
  };
}

function rental(
  id: string,
  start: string,
  end: string,
  quantity: number,
  over: Partial<Rental> = {},
): Rental {
  return {
    id,
    customerId: 'u',
    companyId: 'c1',
    productId: 'p1',
    startDate: start,
    endDate: end,
    quantity,
    rentalCost: 0,
    deposit: 0,
    deliveryCandidateIds: ['d1'],
    deliveryCity: 'عمّان',
    setupFee: 0,
    deliveryFee: 0,
    totalCost: 0,
    addressId: 'a',
    status: 'Confirmed',
    createdAt: '2026-05-01T00:00:00Z',
    ...over,
  };
}

function order(id: string, qty: number, over: Partial<Order> = {}): Order {
  return {
    id,
    customerId: 'u',
    companyId: 'c1',
    items: [{ productId: 'p1', name: 'كرسي', quantity: qty, unitPrice: 30 }],
    addressId: 'a',
    deliveryCandidateIds: ['d1'],
    deliveryCity: 'عمّان',
    setupFee: 0,
    deliveryFee: 10,
    totalCost: 0,
    status: 'Confirmed',
    createdAt: '2026-05-01T00:00:00Z',
    ...over,
  };
}

describe('pricing [الدليل §4 + ملحق §4]', () => {
  it('matches the guide example: 10 chairs × 2 JOD × 3 days = 60', () => {
    const c = calculateRentalCost(pricingSnapshotOf(product()), '2026-06-01', '2026-06-03', 10, 10);
    expect(c).toEqual({
      days: 3,
      rentalCost: 60,
      deposit: 50,
      setupFee: 0,
      deliveryFee: 10,
      total: 120,
    });
  });

  it('uses the weekly price for every full 7 days', () => {
    const c = calculateRentalCost(pricingSnapshotOf(product()), '2026-06-01', '2026-06-09', 1);
    // 9 أيام = أسبوع (10) + يومان (4)
    expect(c.rentalCost).toBe(14);
  });

  it('defaults the weekly price to 7 × daily', () => {
    expect(pricingSnapshotOf(product({ weeklyPrice: undefined })).weeklyPrice).toBe(14);
  });

  it('charges one delivery fee per shipment plus setup', () => {
    expect(
      calculateOrderCost(
        [
          { unitPrice: 30, quantity: 2, setupFee: 3 },
          { unitPrice: 5, quantity: 1 },
        ],
        15,
      ),
    ).toEqual({ subtotal: 65, setupFee: 6, deliveryFee: 15, total: 86 });
  });

  it('includes mandatory setup in the rental total', () => {
    const c = calculateRentalCost(
      pricingSnapshotOf(product()),
      '2026-06-01',
      '2026-06-03',
      10,
      5,
      2,
    );
    expect(c.setupFee).toBe(20);
    expect(c.total).toBe(60 + 50 + 20 + 5);
  });

  const service = {
    basePrice: 100,
    pricingModel: 'perHour',
    tiers: [{ name: 'Gold', price: 150, features: [] }],
    menu: [{ name: 'Buffet', pricePerPerson: 12, items: [] }],
  } as unknown as ServiceItem;

  it('picks the unit price: tier, then menu, then base [§4.2]', () => {
    expect(bookingUnitPrice(service, 'Gold', 'Buffet')).toBe(150);
    expect(bookingUnitPrice(service, undefined, 'Buffet')).toBe(12);
    expect(bookingUnitPrice(service)).toBe(100);
    expect(bookingUnitPrice(service, 'Missing')).toBe(100);
  });

  it('prices bookings by model', () => {
    const choice = { startTime: '10:00', endTime: '12:30', guests: 40 };
    expect(calculateBookingCost(service, choice).total).toBe(250);
    expect(calculateBookingCost({ ...service, pricingModel: 'perBooking' }, choice).total).toBe(
      100,
    );
    expect(
      calculateBookingCost(
        { ...service, pricingModel: 'perPerson' },
        { ...choice, menuName: 'Buffet' },
      ).total,
    ).toBe(480);
  });
});

describe('availability [ملحق §1 و §5]', () => {
  it('uses the peak daily load, not the sum of overlaps (addendum example)', () => {
    const rentals = [
      rental('r1', '2026-06-02', '2026-06-03', 6),
      rental('r2', '2026-06-06', '2026-06-07', 6),
    ];
    expect(
      availableForPeriod(product(), rentals, [], '2026-06-02', '2026-06-08', { now: NOW }),
    ).toBe(4);
  });

  it('Pending requests and expired AwaitingPayment do not hold quantity', () => {
    const rentals = [
      rental('r1', '2026-06-02', '2026-06-03', 6, { status: 'Pending' }),
      rental('r2', '2026-06-02', '2026-06-03', 6, {
        status: 'AwaitingPayment',
        paymentDeadline: '2026-05-31T00:00:00Z',
      }),
    ];
    expect(
      availableForPeriod(product(), rentals, [], '2026-06-02', '2026-06-03', { now: NOW }),
    ).toBe(10);
  });

  it('excludes the request being approved from the calculation', () => {
    const rentals = [rental('r1', '2026-06-02', '2026-06-03', 8)];
    expect(
      availableForPeriod(product(), rentals, [], '2026-06-02', '2026-06-03', {
        now: NOW,
        excludeRentalId: 'r1',
      }),
    ).toBe(10);
  });

  it('a late delivered rental keeps holding until today', () => {
    const late = rental('r1', '2026-05-20', '2026-05-25', 4, { status: 'Delivered' });
    expect(
      availableForPeriod(product(), [late], [], '2026-06-01', '2026-06-02', { now: NOW }),
    ).toBe(6);
  });

  it('respects availableFrom / availableTo', () => {
    const p = product({ availableTo: '2026-06-05' });
    expect(availableForPeriod(p, [], [], '2026-06-04', '2026-06-06', { now: NOW })).toBe(0);
  });

  it('sale availability subtracts sold, unpaid held orders and the future rental peak', () => {
    const p = product({ soldQuantity: 2 });
    const orders = [
      order('o1', 1),
      order('o2', 3, { paidAt: '2026-05-02T00:00:00Z' }),
      order('o3', 5, { status: 'Pending' }),
    ];
    const rentals = [
      rental('r1', '2026-06-10', '2026-06-12', 3),
      rental('r2', '2026-06-11', '2026-06-13', 2),
    ];
    // 10 − 2 مباع − 1 غير مدفوع − ذروة 5 = 2 (o2 مدفوع ومحسوب في soldQuantity، و o3 معلّق لا يحجز)
    expect(availableForSale(p, rentals, orders, { now: NOW })).toBe(2);
  });

  it('never returns a negative number', () => {
    expect(availableForSale(product({ soldQuantity: 12 }), [], [], { now: NOW })).toBe(0);
  });
});

describe('booking slots [الدليل §6]', () => {
  const s = {
    id: 's1',
    capacity: 2,
    workingDays: [0, 1, 2, 3, 4, 5, 6],
    openTime: '09:00',
    closeTime: '22:00',
  } as unknown as ServiceItem;

  const booking = (id: string, start: string, end: string, over: Partial<Booking> = {}) =>
    ({
      id,
      serviceId: 's1',
      date: '2026-06-02',
      startTime: start,
      endTime: end,
      status: 'Confirmed',
      ...over,
    }) as Booking;

  it('counts the peak of concurrent bookings', () => {
    const list = [
      booking('b1', '10:00', '12:00'),
      booking('b2', '11:00', '13:00'),
      booking('b3', '12:00', '14:00'),
    ];
    expect(peakConcurrentBookings(s, list, '2026-06-02', '10:00', '14:00', { now: NOW })).toBe(2);
    expect(isSlotAvailable(s, list, '2026-06-02', '11:30', '12:30', { now: NOW })).toBe(false);
    expect(isSlotAvailable(s, list, '2026-06-02', '14:00', '15:00', { now: NOW })).toBe(true);
  });

  it('back-to-back bookings do not overlap', () => {
    const list = [booking('b1', '10:00', '12:00'), booking('b2', '10:00', '12:00')];
    expect(isSlotAvailable(s, list, '2026-06-02', '12:00', '13:00', { now: NOW })).toBe(true);
  });

  it('checks working days and hours', () => {
    const weekdays = { ...s, workingDays: [1, 2, 3, 4] } as ServiceItem;
    expect(isWithinWorkingHours(weekdays, '2026-06-06', '10:00', '11:00')).toBe(false); // السبت
    expect(isWithinWorkingHours(s, '2026-06-02', '08:00', '10:00')).toBe(false);
    expect(isWithinWorkingHours(s, '2026-06-02', '20:00', '22:00')).toBe(true);
  });
});

describe('early return, late fee and deposit settlement [الدليل §5 + ملحق §7]', () => {
  const pricing = { dailyPrice: 2, weeklyPrice: 10, deposit: 5, earlyReturnFeePercent: 20 };

  it('matches the guide example: 7 days, 10 chairs, back after 4 days, 20% fee', () => {
    expect(calculateEarlyReturn(pricing, '2026-06-01', '2026-06-07', 10, '2026-06-04')).toEqual({
      original: 100,
      actual: 80,
      unused: 20,
      fee: 4,
      refund: 16,
    });
  });

  it('gives zero, not a negative refund, when the days used cost more than the week [§7.2]', () => {
    // 6 أيام باليومي = 12 > الأسبوعي 10
    const q = calculateEarlyReturn(pricing, '2026-06-01', '2026-06-07', 1, '2026-06-06');
    expect(q).toEqual({ original: 10, actual: 10, unused: 0, fee: 0, refund: 0 });
  });

  it('always charges at least one day', () => {
    const q = calculateEarlyReturn(pricing, '2026-06-01', '2026-06-07', 1, '2026-05-20');
    expect(q.actual).toBe(2);
  });

  it('counts late days from the day after endDate [§7.3]', () => {
    expect(calculateLateFee(pricing, '2026-06-07', '2026-06-07', 3)).toBe(0);
    expect(calculateLateFee(pricing, '2026-06-07', '2026-06-09', 3)).toBe(12);
  });

  it('deducts damage and late fee from the deposit and never goes below zero [§7.4]', () => {
    expect(settleDeposit(50, 'none', 0)).toEqual({
      damageDeduction: 0,
      depositRefunded: 50,
      amountDue: 0,
    });
    expect(settleDeposit(50, 'minor', 10)).toEqual({
      damageDeduction: 12.5,
      depositRefunded: 27.5,
      amountDue: 0,
    });
    expect(settleDeposit(50, 'severe', 8)).toEqual({
      damageDeduction: 50,
      depositRefunded: 0,
      amountDue: 8,
    });
  });
});
