import { Product, RentalPricingSnapshot } from '../models';
import {
  calculateLateFee,
  calculateRentalCost,
  dailyRateOf,
  pricingSnapshotOf,
  unitRentalCost,
} from './pricing.service';

const snap = (s: Partial<RentalPricingSnapshot>): RentalPricingSnapshot => ({
  dailyPrice: 0,
  weeklyPrice: 0,
  deposit: 0,
  earlyReturnFeePercent: 0,
  ...s,
});

describe('rental price units', () => {
  it('keeps the original daily + weekly formula unchanged', () => {
    const p = snap({ dailyPrice: 2, weeklyPrice: 10 });
    expect(unitRentalCost(p, 3)).toBe(6);
    expect(unitRentalCost(p, 9)).toBe(14); // أسبوع + يومان
    // مثال البريف: 10 كراسي × 2 × 3 أيام = 60
    expect(calculateRentalCost(p, '2030-01-01', '2030-01-03', 10).rentalCost).toBe(60);
  });

  it('adds whole months at the monthly price when a daily price exists', () => {
    const p = snap({ dailyPrice: 2, weeklyPrice: 10, monthlyPrice: 35 });
    expect(unitRentalCost(p, 30)).toBe(35);
    expect(unitRentalCost(p, 39)).toBe(35 + 10 + 4); // شهر + أسبوع + يومان
  });

  it('rounds up to the smallest unit offered when there is no daily price', () => {
    expect(unitRentalCost(snap({ monthlyPrice: 100 }), 10)).toBe(100);
    expect(unitRentalCost(snap({ monthlyPrice: 100 }), 31)).toBe(200);
    expect(unitRentalCost(snap({ weeklyPrice: 20 }), 10)).toBe(40);
    // أسابيع الباقي لا تتجاوز سعر الشهر
    expect(unitRentalCost(snap({ weeklyPrice: 30, monthlyPrice: 100 }), 26)).toBe(100);
    expect(unitRentalCost(snap({ weeklyPrice: 30, monthlyPrice: 100 }), 33)).toBe(130);
  });

  it('snapshots monthly and late fee only when the product has them', () => {
    const base = { deposit: 5, earlyReturnFeePercent: 20 } as Product;
    expect(pricingSnapshotOf({ ...base, dailyPrice: 4 })).toEqual({
      dailyPrice: 4,
      weeklyPrice: 28,
      deposit: 5,
      earlyReturnFeePercent: 20,
    });
    expect(pricingSnapshotOf({ ...base, monthlyPrice: 90, lateFeePerDay: 7 })).toMatchObject({
      dailyPrice: 0,
      weeklyPrice: 0,
      monthlyPrice: 90,
      lateFeePerDay: 7,
    });
  });

  it('charges the late fee per day, falling back to the daily rate', () => {
    expect(calculateLateFee(snap({ dailyPrice: 3 }), '2030-01-05', '2030-01-07', 2)).toBe(12);
    expect(
      calculateLateFee(snap({ dailyPrice: 3, lateFeePerDay: 5 }), '2030-01-05', '2030-01-07', 2),
    ).toBe(20);
    expect(calculateLateFee(snap({ weeklyPrice: 14 }), '2030-01-05', '2030-01-06', 1)).toBe(2);
    expect(dailyRateOf({ monthlyPrice: 90 })).toBe(3);
  });
});
