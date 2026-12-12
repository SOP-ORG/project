import { Booking, ServiceItem } from '../models';
import {
  activeServiceFilterCount,
  amenityOptions,
  EMPTY_SERVICE_FILTERS,
  hasFreeTimeOn,
  matchesServiceFilters,
  ServiceFilters,
} from './service-filter.utils';

// 2026-12-14 = الإثنين (1)، 2026-12-13 = الأحد (0).
const MONDAY = '2026-12-14';
const SUNDAY = '2026-12-13';
const NOW = new Date('2026-12-10T10:00:00');

const venue = (over: Partial<ServiceItem> = {}): ServiceItem =>
  ({
    id: 'v1',
    type: 'venue',
    basePrice: 500,
    capacity: 1,
    coveredAreas: [],
    amenities: ['Parking', 'Stage', 'WiFi'],
    workingDays: [1, 2, 3, 4, 5],
    openTime: '10:00',
    closeTime: '22:00',
    ...over,
  }) as ServiceItem;

const booking = (startTime: string, endTime: string, over: Partial<Booking> = {}): Booking =>
  ({
    id: `${startTime}-${endTime}`,
    serviceId: 'v1',
    date: MONDAY,
    startTime,
    endTime,
    status: 'Confirmed',
    ...over,
  }) as Booking;

const f = (over: Partial<ServiceFilters>): ServiceFilters => ({
  ...EMPTY_SERVICE_FILTERS,
  ...over,
});

describe('hasFreeTimeOn', () => {
  it('is false on a non-working day', () => {
    expect(hasFreeTimeOn(venue(), [], SUNDAY, NOW)).toBe(false);
  });

  it('is true when bookings leave a gap, false when the day is fully booked', () => {
    expect(hasFreeTimeOn(venue(), [booking('10:00', '18:00')], MONDAY, NOW)).toBe(true);
    expect(
      hasFreeTimeOn(venue(), [booking('10:00', '16:00'), booking('16:00', '22:00')], MONDAY, NOW),
    ).toBe(false);
  });

  it('ignores pending bookings and respects capacity', () => {
    const full = [booking('10:00', '22:00', { status: 'Pending' })];
    expect(hasFreeTimeOn(venue(), full, MONDAY, NOW)).toBe(true);
    const one = [booking('10:00', '22:00')];
    expect(hasFreeTimeOn(venue({ capacity: 2 }), one, MONDAY, NOW)).toBe(true);
  });

  it('falls back to working days when bookings are unknown', () => {
    expect(hasFreeTimeOn(venue(), null, MONDAY, NOW)).toBe(true);
  });
});

describe('matchesServiceFilters', () => {
  it('matches location by owner city or covered area', () => {
    expect(matchesServiceFilters(venue(), f({ city: 'عمان' }), 'عمّان', null, NOW)).toBe(true);
    const covers = venue({ coveredAreas: ['إربد'] });
    expect(matchesServiceFilters(covers, f({ city: 'اربد' }), 'عمّان', null, NOW)).toBe(true);
    expect(matchesServiceFilters(venue(), f({ city: 'إربد' }), 'عمّان', null, NOW)).toBe(false);
  });

  it('filters by price range', () => {
    expect(matchesServiceFilters(venue(), f({ maxPrice: 500 }), '', null, NOW)).toBe(true);
    expect(matchesServiceFilters(venue(), f({ minPrice: 501 }), '', null, NOW)).toBe(false);
  });

  it('treats venues without event types as suitable for all', () => {
    expect(matchesServiceFilters(venue(), f({ eventType: 'Wedding' }), '', null, NOW)).toBe(true);
    const conf = venue({ eventTypes: ['Conference'] });
    expect(matchesServiceFilters(conf, f({ eventType: 'Wedding' }), '', null, NOW)).toBe(false);
    expect(matchesServiceFilters(conf, f({ eventType: 'Conference' }), '', null, NOW)).toBe(true);
  });

  it('requires every selected amenity (spelling-insensitive)', () => {
    expect(
      matchesServiceFilters(venue(), f({ amenities: ['parking', 'stage'] }), '', null, NOW),
    ).toBe(true);
    expect(matchesServiceFilters(venue(), f({ amenities: ['Pool'] }), '', null, NOW)).toBe(false);
  });

  it('filters by date availability', () => {
    const full = [booking('10:00', '22:00')];
    expect(matchesServiceFilters(venue(), f({ date: MONDAY }), '', full, NOW)).toBe(false);
    expect(matchesServiceFilters(venue(), f({ date: '2026-12-15' }), '', full, NOW)).toBe(true);
  });
});

describe('helpers', () => {
  it('lists amenities once, sorted', () => {
    const list = [venue(), venue({ amenities: [' parking ', 'Pool'] })];
    expect(amenityOptions(list)).toEqual(['Parking', 'Pool', 'Stage', 'WiFi']);
  });

  it('counts active filters', () => {
    expect(activeServiceFilterCount(EMPTY_SERVICE_FILTERS)).toBe(0);
    expect(activeServiceFilterCount(f({ city: 'x', amenities: ['a'], date: MONDAY }))).toBe(3);
  });
});
