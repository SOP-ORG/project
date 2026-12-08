import { Injectable } from '@angular/core';
import { Product, RentalPricingSnapshot, ServiceItem } from '../models';
import { daysInclusive, timeToMinutes } from '../utils/date.utils';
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
  total: number;
}

/** نسخة ثابتة من أسعار المنتج تُحفظ في Rental.pricing عند الإنشاء. [ملحق §4.1] */
export function pricingSnapshotOf(p: Product): RentalPricingSnapshot {
  const daily = p.dailyPrice ?? 0;
  return {
    dailyPrice: daily,
    weeklyPrice: p.weeklyPrice ?? daily * 7,
    deposit: p.deposit,
    earlyReturnFeePercent: p.earlyReturnFeePercent,
  };
}

/**
 * تكلفة التأجير: الأيام شاملة لليومين، كل 7 أيام بالسعر الأسبوعي والباقي باليومي.
 * الإجمالي = التأجير + التأمين + التوصيل.
 */
export function calculateRentalCost(
  pricing: RentalPricingSnapshot,
  start: string,
  end: string,
  quantity: number,
  deliveryFee = 0,
): RentalCost {
  const days = daysInclusive(start, end);
  const weeks = Math.floor(days / 7);
  const rest = days % 7;
  const rentalCost = roundMoney((weeks * pricing.weeklyPrice + rest * pricing.dailyPrice) * quantity);
  const deposit = roundMoney(pricing.deposit * quantity);
  const fee = roundMoney(deliveryFee);
  return { days, rentalCost, deposit, deliveryFee: fee, total: roundMoney(rentalCost + deposit + fee) };
}

export interface OrderLine {
  unitPrice: number;
  quantity: number;
  deliveryFee: number;
}

export interface OrderCost {
  subtotal: number;
  deliveryFee: number;
  total: number;
}

/** طلب الشراء: رسم توصيل واحد = أعلى رسم بين منتجاته (رحلة واحدة). [ملحق §4.3] */
export function calculateOrderCost(lines: OrderLine[]): OrderCost {
  const subtotal = roundMoney(lines.reduce((s, l) => s + l.unitPrice * l.quantity, 0));
  const deliveryFee = roundMoney(Math.max(0, ...lines.map((l) => l.deliveryFee)));
  return { subtotal, deliveryFee, total: roundMoney(subtotal + deliveryFee) };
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
  readonly orderCost = calculateOrderCost;
  readonly bookingCost = calculateBookingCost;
  readonly bookingUnitPrice = bookingUnitPrice;
}
