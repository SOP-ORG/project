import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';
import { timeToMinutes, todayLocal } from '../../core/utils/date.utils';

// Validators قابلة لإعادة الاستخدام. كل خطأ له مفتاح ترجمة: validation.<اسم الخطأ>.

const isEmpty = (v: unknown) => v === null || v === undefined || v === '';

/**
 * لا تاريخ في الماضي. minDaysAhead = 1 يعني «من الغد» (بداية التأجير). [ملحق §6.2]
 * يقبل 'YYYY-MM-DD'.
 */
export function futureDateValidator(minDaysAhead = 0): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const value = control.value as string;
    if (isEmpty(value)) return null;
    const min = new Date();
    min.setDate(min.getDate() + minDaysAhead);
    const minDate = todayLocal(min);
    return value < minDate ? { futureDate: { min: minDate } } : null;
  };
}

/**
 * على مستوى المجموعة: النهاية بعد البداية أو تساويها، وضمن availableFrom و availableTo إن وُجدا.
 * مثال: new FormGroup({...}, { validators: dateRangeValidator('startDate', 'endDate') })
 */
export function dateRangeValidator(
  startKey: string,
  endKey: string,
  bounds?: () => { from?: string; to?: string },
): ValidatorFn {
  return (group: AbstractControl): ValidationErrors | null => {
    const start = group.get(startKey)?.value as string;
    const end = group.get(endKey)?.value as string;
    if (isEmpty(start) || isEmpty(end)) return null;
    if (end < start) return { dateRange: true };
    const b = bounds?.();
    if (b?.from && start < b.from) return { outOfAvailability: { from: b.from, to: b.to } };
    if (b?.to && end > b.to) return { outOfAvailability: { from: b.from, to: b.to } };
    return null;
  };
}

/**
 * على مستوى المجموعة: وقت النهاية بعد البداية، وضمن ساعات العمل إن مُرّرت. الحجز داخل يوم واحد. [ملحق §8]
 */
export function timeRangeValidator(
  startKey: string,
  endKey: string,
  workingHours?: () => { open: string; close: string } | null,
): ValidatorFn {
  return (group: AbstractControl): ValidationErrors | null => {
    const start = group.get(startKey)?.value as string;
    const end = group.get(endKey)?.value as string;
    if (isEmpty(start) || isEmpty(end)) return null;
    if (timeToMinutes(end) <= timeToMinutes(start)) return { timeRange: true };
    const hours = workingHours?.();
    if (
      hours &&
      (timeToMinutes(start) < timeToMinutes(hours.open) ||
        timeToMinutes(end) > timeToMinutes(hours.close))
    ) {
      return { outsideWorkingHours: { open: hours.open, close: hours.close } };
    }
    return null;
  };
}

/** نمط الهاتف الأردني: 077 أو 078 أو 079 ثم 7 أرقام. */
export const JORDAN_PHONE_PATTERN = /^07[789]\d{7}$/;

export const jordanPhoneValidator: ValidatorFn = (control) => {
  const value = control.value as string;
  if (isEmpty(value)) return null;
  return JORDAN_PHONE_PATTERN.test(value) ? null : { jordanPhone: true };
};

/** عدد صحيح أكبر من صفر ولا يتجاوز المتاح. available دالة لأن المتاح يتغير مع التواريخ. */
export function maxQuantityValidator(available: () => number): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const value = control.value;
    if (isEmpty(value)) return null;
    const n = Number(value);
    if (!Number.isInteger(n) || n <= 0) return { positiveInteger: true };
    const max = available();
    return n > max ? { maxQuantity: { max } } : null;
  };
}

/** السعر أكبر من صفر. */
export const positivePriceValidator: ValidatorFn = (control) => {
  const value = control.value;
  if (isEmpty(value)) return null;
  return Number(value) > 0 ? null : { positivePrice: true };
};

/** على مستوى المجموعة: السعر الأسبوعي أقل من 7 × اليومي. */
export function weeklyPriceValidator(
  dailyKey = 'dailyPrice',
  weeklyKey = 'weeklyPrice',
): ValidatorFn {
  return (group: AbstractControl): ValidationErrors | null => {
    const daily = group.get(dailyKey)?.value;
    const weekly = group.get(weeklyKey)?.value;
    if (isEmpty(daily) || isEmpty(weekly)) return null;
    return Number(weekly) < Number(daily) * 7 ? null : { weeklyPrice: { max: Number(daily) * 7 } };
  };
}

/** الضيوف لا يتجاوزون maxGuests ولا يقلّون عن minOrder. */
export function guestsValidator(limits: () => { min?: number; max?: number }): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const value = control.value;
    if (isEmpty(value)) return null;
    const n = Number(value);
    if (!Number.isInteger(n) || n <= 0) return { positiveInteger: true };
    const { min, max } = limits();
    if (min !== undefined && n < min) return { minGuests: { min } };
    if (max !== undefined && n > max) return { maxGuests: { max } };
    return null;
  };
}
