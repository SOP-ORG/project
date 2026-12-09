import { FormControl, FormGroup } from '@angular/forms';
import { addDays, todayLocal } from '../../core/utils/date.utils';
import {
  dateRangeValidator,
  futureDateValidator,
  guestsValidator,
  jordanPhoneValidator,
  maxQuantityValidator,
  positivePriceValidator,
  timeRangeValidator,
  weeklyPriceValidator,
} from './index';

const ctrl = (value: unknown) => new FormControl(value);
const group = (value: Record<string, unknown>) =>
  new FormGroup(Object.fromEntries(Object.entries(value).map(([k, v]) => [k, ctrl(v)])));

describe('validators', () => {
  it('futureDateValidator respects minDaysAhead', () => {
    const v = futureDateValidator(2);
    expect(v(ctrl(addDays(todayLocal(), 2)))).toBeNull();
    expect(v(ctrl(addDays(todayLocal(), 1)))).toHaveProperty('futureDate');
    expect(v(ctrl(''))).toBeNull();
  });

  it('dateRangeValidator checks order and availability bounds', () => {
    const v = dateRangeValidator('start', 'end', () => ({ from: '2026-06-01', to: '2026-06-30' }));
    expect(v(group({ start: '2026-06-05', end: '2026-06-04' }))).toEqual({ dateRange: true });
    expect(v(group({ start: '2026-05-30', end: '2026-06-04' }))).toHaveProperty(
      'outOfAvailability',
    );
    expect(v(group({ start: '2026-06-05', end: '2026-07-01' }))).toHaveProperty(
      'outOfAvailability',
    );
    expect(v(group({ start: '2026-06-05', end: '2026-06-05' }))).toBeNull();
  });

  it('timeRangeValidator checks order and working hours', () => {
    const v = timeRangeValidator('from', 'to', () => ({ open: '09:00', close: '17:00' }));
    expect(v(group({ from: '10:00', to: '10:00' }))).toEqual({ timeRange: true });
    expect(v(group({ from: '08:00', to: '10:00' }))).toHaveProperty('outsideWorkingHours');
    expect(v(group({ from: '09:00', to: '17:00' }))).toBeNull();
  });

  it('jordanPhoneValidator accepts 077/078/079 numbers only', () => {
    expect(jordanPhoneValidator(ctrl('0791234567'))).toBeNull();
    expect(jordanPhoneValidator(ctrl('0761234567'))).toEqual({ jordanPhone: true });
    expect(jordanPhoneValidator(ctrl('079123456'))).toEqual({ jordanPhone: true });
  });

  it('maxQuantityValidator requires a positive integer within stock', () => {
    const v = maxQuantityValidator(() => 5);
    expect(v(ctrl(5))).toBeNull();
    expect(v(ctrl(6))).toEqual({ maxQuantity: { max: 5 } });
    expect(v(ctrl(0))).toEqual({ positiveInteger: true });
    expect(v(ctrl(1.5))).toEqual({ positiveInteger: true });
  });

  it('positivePriceValidator and weeklyPriceValidator', () => {
    expect(positivePriceValidator(ctrl(0))).toEqual({ positivePrice: true });
    expect(positivePriceValidator(ctrl(0.5))).toBeNull();
    const weekly = weeklyPriceValidator();
    expect(weekly(group({ dailyPrice: 10, weeklyPrice: 60 }))).toBeNull();
    expect(weekly(group({ dailyPrice: 10, weeklyPrice: 70 }))).toEqual({
      weeklyPrice: { max: 70 },
    });
  });

  it('guestsValidator checks venue limits', () => {
    const v = guestsValidator(() => ({ min: 20, max: 100 }));
    expect(v(ctrl(10))).toEqual({ minGuests: { min: 20 } });
    expect(v(ctrl(120))).toEqual({ maxGuests: { max: 100 } });
    expect(v(ctrl(100))).toBeNull();
  });
});
