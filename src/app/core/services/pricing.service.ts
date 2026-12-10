import { Injectable } from '@angular/core';
import { Product, RentalPricingSnapshot, ServiceItem } from '../models';
import { daysInclusive, timeToMinutes } from '../utils/date.utils';
import { setupCost } from '../utils/delivery.utils';
import { roundMoney } from '../utils/money.utils';

// =====================================================================
// التسعير: دوال نقية (سهلة الاختبار) + Service رفيعة للحقن في الصفحات.
// المرجع: الدليل «4. حساب تكلفة التأجير» + الملحق §4.
// =====================================================================

export interface RentalCost {
  days: number;
  rentalCost: number;
  deposit: number;
  deliveryFee: number;
  /** رسم التركيب (إجباري ومشمول في الإجمالي). */
  setupFee: number;
  total: number;
}

/** نسخة ثابتة من أسعار المنتج تُحفظ في Rental.pricing عند الإنشاء. [ملحق §4.1] */
export function pricingSnapshotOf(p: Product): RentalPricingSnapshot {
  const daily = p.dailyPrice ?? 0;
  return {
    dailyPrice: daily,
    weeklyPrice: p.weeklyPrice ?? daily * 7,
    ...(p.monthlyPrice ? { monthlyPrice: p.monthlyPrice } : {}),
    ...(p.lateFeePerDay !== undefined && p.lateFeePerDay !== null
      ? { lateFeePerDay: p.lateFeePerDay }
      : {}),
    deposit: p.deposit,
    earlyReturnFeePercent: p.earlyReturnFeePercent,
  };
}

/** أيام الشهر في التسعير الشهري. */
export const MONTH_DAYS = 30;

/**
 * تكلفة الوحدة لعدد أيام:
 * - مع سعر يومي (الحالة الأصلية): أشهر كاملة بالشهري إن وُجد، ثم أسابيع كاملة بالأسبوعي، ثم الأيام باليومي.
 * - دون سعر يومي: تُقرَّب المدة لأعلى إلى أصغر وحدة يعرضها المالك (أسبوع أو شهر 30 يوماً)،
 *   ولا تتجاوز أسابيع الباقي سعر شهر كامل إن وُجد.
 */
export function unitRentalCost(pricing: RentalPricingSnapshot, days: number): number {
  const d = pricing.dailyPrice > 0 ? pricing.dailyPrice : 0;
  const w = pricing.weeklyPrice > 0 ? pricing.weeklyPrice : 0;
  const m = pricing.monthlyPrice && pricing.monthlyPrice > 0 ? pricing.monthlyPrice : 0;
  let rest = Math.max(0, days);
  let cost = 0;
  if (m) {
    cost += Math.floor(rest / MONTH_DAYS) * m;
    rest %= MONTH_DAYS;
  }
  if (d) {
    cost += Math.floor(rest / 7) * (w || d * 7) + (rest % 7) * d;
    return cost;
  }
  if (w) {
    if (rest > 0) {
      const weeks = Math.ceil(rest / 7) * w;
      cost += m ? Math.min(weeks, m) : weeks;
    }
    return cost;
  }
  if (m && rest > 0) cost += m;
  return cost;
}

/** سعر يوم واحد تقريبي: اليومي، وإلا الأسبوعي ÷ 7، وإلا الشهري ÷ 30. للترتيب والغرامة الافتراضية. */
export function dailyRateOf(pricing: {
  dailyPrice?: number;
  weeklyPrice?: number;
  monthlyPrice?: number;
}): number {
  if (pricing.dailyPrice && pricing.dailyPrice > 0) return pricing.dailyPrice;
  if (pricing.weeklyPrice && pricing.weeklyPrice > 0) return roundMoney(pricing.weeklyPrice / 7);
  if (pricing.monthlyPrice && pricing.monthlyPrice > 0)
    return roundMoney(pricing.monthlyPrice / MONTH_DAYS);
  return 0;
}

/**
 * تكلفة التأجير: الأيام شاملة لليومين، كل 7 أيام بالسعر الأسبوعي والباقي باليومي.
 * الإجمالي = التأجير + التأمين + التوصيل + التركيب (إجباري إن كان للمنتج رسم تركيب).
 * deliveryFee: رسم شركة التوصيل المختارة. setupUnitFee: رسم تركيب الوحدة × الكمية.
 */
export function calculateRentalCost(
  pricing: RentalPricingSnapshot,
  start: string,
  end: string,
  quantity: number,
  deliveryFee = 0,
  setupUnitFee = 0,
): RentalCost {
  const days = daysInclusive(start, end);
  const rentalCost = roundMoney(unitRentalCost(pricing, days) * quantity);
  const deposit = roundMoney(pricing.deposit * quantity);
  const fee = roundMoney(deliveryFee);
  const setupFee = setupCost(setupUnitFee, quantity);
  return {
    days,
    rentalCost,
    deposit,
    deliveryFee: fee,
    setupFee,
    total: roundMoney(rentalCost + deposit + fee + setupFee),
  };
}

export interface EarlyReturnQuote {
  original: number;
  actual: number;
  unused: number;
  fee: number;
  refund: number;
}

/**
 * الإرجاع المبكر: إعادة الحساب على الأيام الفعلية بنفس الدالة، يوم واحد على الأقل.
 * إن زادت تكلفة الأيام الفعلية عن الأصلية (السعر الأسبوعي) فكل القيم صفر. [الدليل §5 + ملحق §7.2]
 */
export function calculateEarlyReturn(
  pricing: RentalPricingSnapshot,
  start: string,
  end: string,
  quantity: number,
  returnDate: string,
): EarlyReturnQuote {
  const original = calculateRentalCost(pricing, start, end, quantity).rentalCost;
  const until = returnDate < start ? start : returnDate > end ? end : returnDate;
  const actual = calculateRentalCost(pricing, start, until, quantity).rentalCost;
  if (actual >= original) return { original, actual: original, unused: 0, fee: 0, refund: 0 };
  const unused = roundMoney(original - actual);
  const fee = roundMoney(unused * (pricing.earlyReturnFeePercent / 100));
  return { original, actual, unused, fee, refund: roundMoney(Math.max(0, unused - fee)) };
}

/** درجة الحالة عند الإرجاع ونسبة الخصم الثابتة من التأمين. [ملحق §7.4] */
export type DamageGrade = 'none' | 'minor' | 'moderate' | 'severe';
export const DAMAGE_PERCENT: Record<DamageGrade, number> = {
  none: 0,
  minor: 25,
  moderate: 50,
  severe: 100,
};

/** أيام التأخير: من اليوم التالي لـ endDate حتى تاريخ الإرجاع. [ملحق §7.3] */
export function lateDays(endDate: string, returnDate: string): number {
  return Math.max(0, daysInclusive(endDate, returnDate) - 1);
}

/** غرامة التأخير = أيام التأخير × غرامة اليوم (lateFeePerDay، وإلا السعر اليومي) × الكمية. [ملحق §7.3] */
export function calculateLateFee(
  pricing: RentalPricingSnapshot,
  endDate: string,
  returnDate: string,
  quantity: number,
): number {
  const perDay = pricing.lateFeePerDay ?? dailyRateOf(pricing);
  return roundMoney(lateDays(endDate, returnDate) * perDay * quantity);
}

export interface DepositSettlement {
  damageDeduction: number;
  depositRefunded: number;
  /** ما يتجاوز التأمين ويدفعه العميل قبل Completed. */
  amountDue: number;
}

/** التأمين المسترد = التأمين − خصم الضرر − غرامة التأخير، ولا يقل عن الصفر. [ملحق §7.4] */
export function settleDeposit(
  deposit: number,
  grade: DamageGrade,
  lateFee: number,
): DepositSettlement {
  const damageDeduction = roundMoney(deposit * (DAMAGE_PERCENT[grade] / 100));
  const left = roundMoney(deposit - damageDeduction - lateFee);
  return {
    damageDeduction,
    depositRefunded: Math.max(0, left),
    amountDue: Math.max(0, roundMoney(-left)),
  };
}

export interface OrderLine {
  unitPrice: number;
  quantity: number;
  /** رسم تركيب الوحدة إن اختاره العميل لهذا البند، وإلا 0. */
  setupFee?: number;
}

export interface OrderCost {
  subtotal: number;
  setupFee: number;
  deliveryFee: number;
  total: number;
}

/**
 * طلب الشراء: رسم توصيل واحد هو رسم شركة التوصيل المختارة (رحلة واحدة). [ملحق §4.3]
 * التركيب اختياري لكل بند، ويُحسب للبنود التي اختاره العميل لها فقط.
 */
export function calculateOrderCost(lines: OrderLine[], deliveryFee = 0): OrderCost {
  const subtotal = roundMoney(lines.reduce((s, l) => s + l.unitPrice * l.quantity, 0));
  const setupFee = roundMoney(lines.reduce((s, l) => s + setupCost(l.setupFee, l.quantity), 0));
  const fee = roundMoney(deliveryFee);
  return { subtotal, setupFee, deliveryFee: fee, total: roundMoney(subtotal + setupFee + fee) };
}

export interface BookingChoice {
  startTime: string;
  endTime: string;
  guests: number;
  tierName?: string;
  menuName?: string;
}

export interface BookingCost {
  unitPrice: number;
  /** الساعات (perHour) أو الضيوف (perPerson) أو 1 (perBooking). */
  units: number;
  total: number;
}

/** سعر الوحدة: الباقة الداخلية إن اختيرت، وإلا القائمة، وإلا basePrice. [ملحق §4.2] */
export function bookingUnitPrice(s: ServiceItem, tierName?: string, menuName?: string): number {
  const tier = tierName ? s.tiers?.find((t) => t.name === tierName) : undefined;
  if (tier) return tier.price;
  const menu = menuName ? s.menu?.find((m) => m.name === menuName) : undefined;
  if (menu) return menu.pricePerPerson;
  return s.basePrice;
}

/** تكلفة الحجز حسب pricingModel. [ملحق §4.2] */
export function calculateBookingCost(s: ServiceItem, choice: BookingChoice): BookingCost {
  const unitPrice = bookingUnitPrice(s, choice.tierName, choice.menuName);
  let units = 1;
  if (s.pricingModel === 'perHour') {
    units = (timeToMinutes(choice.endTime) - timeToMinutes(choice.startTime)) / 60;
  } else if (s.pricingModel === 'perPerson') {
    units = choice.guests;
  }
  units = Math.max(0, units);
  return { unitPrice, units, total: roundMoney(unitPrice * units) };
}

@Injectable({ providedIn: 'root' })
export class PricingService {
  readonly snapshotOf = pricingSnapshotOf;
  readonly rentalCost = calculateRentalCost;
  readonly earlyReturn = calculateEarlyReturn;
  readonly lateFee = calculateLateFee;
  readonly settleDeposit = settleDeposit;
  readonly orderCost = calculateOrderCost;
  readonly bookingCost = calculateBookingCost;
  readonly bookingUnitPrice = bookingUnitPrice;
}
