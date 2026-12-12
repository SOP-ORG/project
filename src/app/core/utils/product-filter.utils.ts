import { Product } from '../models';
import { normalizeCity } from './delivery.utils';
import { rentDailyRate } from './rent-price.utils';

/** فلاتر إضافية لقائمة المنتجات (السعر، الموقع، الشركة، التقييم، التاريخ). */
export interface ProductFilters {
  minPrice: number | null;
  maxPrice: number | null;
  /** مدينة الشركة المالكة كما هي محفوظة. '' = الكل. */
  city: string;
  companyId: string;
  /** أقل تقييم. 0 = الكل. */
  minRating: number;
  /** yyyy-mm-dd: المنتج متاح في هذا اليوم. '' = الكل. */
  date: string;
}

export const EMPTY_PRODUCT_FILTERS: ProductFilters = {
  minPrice: null,
  maxPrice: null,
  city: '',
  companyId: '',
  minRating: 0,
  date: '',
};

/** أقل سعر ظاهر للمنتج (البيع أو التأجير اليومي). */
export function displayPrice(p: Product): number {
  return Math.min(p.salePrice ?? Infinity, rentDailyRate(p) ?? Infinity);
}

/** عدد الفلاتر الإضافية المفعّلة، لشارة زر «فلاتر أكثر». */
export function activeFilterCount(f: ProductFilters): number {
  return [
    f.minPrice != null,
    f.maxPrice != null,
    !!f.city,
    !!f.companyId,
    f.minRating > 0,
    !!f.date,
  ].filter(Boolean).length;
}

/** هل المنتج يطابق الفلاتر؟ ownerCity: مدينة الشركة المالكة. */
export function matchesProductFilters(
  p: Product,
  f: ProductFilters,
  ownerCity: string | undefined,
): boolean {
  const price = displayPrice(p);
  if (f.minPrice != null && !(price >= f.minPrice)) return false;
  if (f.maxPrice != null && !(price <= f.maxPrice)) return false;
  if (f.companyId && p.companyId !== f.companyId) return false;
  if (f.city && normalizeCity(ownerCity) !== normalizeCity(f.city)) return false;
  if (f.minRating > 0 && (p.ratingAvg ?? 0) < f.minRating) return false;
  if (f.date) {
    if (p.availableFrom && f.date < p.availableFrom) return false;
    if (p.availableTo && f.date > p.availableTo) return false;
  }
  return true;
}
