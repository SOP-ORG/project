import { Category, Product } from '../models';
import { inferCategoryIds } from './ai-shopping.utils';
import { roundMoney } from './money.utils';
import { dailyRateOf } from '../services/pricing.service';

/** مسودة مساعد البائع بعد التنظيف. */
export interface SellerDraft {
  name?: string;
  description: string;
  keywords: string[];
  categoryId: string | null;
  specifications: { key: string; value: string }[];
}

/** ينظّف رد النموذج: تصنيف موجود فقط، كلمات بلا تكرار، مواصفات قصيرة غير فارغة. */
export function normalizeSellerDraft(
  raw: Partial<{
    description: string;
    name: string;
    keywords: string[];
    categoryId: string | null;
    specifications: { key: string; value: string }[];
  }>,
  categories: Pick<Category, 'id' | 'nameAr' | 'nameEn'>[],
  /** اسم المنتج: يُستنتج منه التصنيف إن لم يختره النموذج. */
  productName = '',
): SellerDraft {
  const valid = new Set(categories.map((c) => c.id));
  const keywords = [
    ...new Set(
      (Array.isArray(raw.keywords) ? raw.keywords : [])
        .map((k) => String(k).trim())
        .filter((k) => k.length > 1),
    ),
  ].slice(0, 12);
  const words = [productName, ...keywords]
    .flatMap((w) => w.toLowerCase().split(/\s+/))
    .filter((w) => w.length > 2);
  const categoryId =
    raw.categoryId != null && valid.has(String(raw.categoryId))
      ? String(raw.categoryId)
      : (inferCategoryIds(words, categories)[0] ?? null);
  return {
    ...(typeof raw.name === 'string' && raw.name.trim()
      ? { name: raw.name.trim().slice(0, 100) }
      : {}),
    description: String(raw.description ?? '')
      .trim()
      .slice(0, 2000),
    keywords,
    categoryId,
    specifications: (Array.isArray(raw.specifications) ? raw.specifications : [])
      .map((s) => ({
        key: String(s?.key ?? '')
          .trim()
          .slice(0, 50),
        value: String(s?.value ?? '')
          .trim()
          .slice(0, 100),
      }))
      .filter((s) => s.key && s.value)
      .slice(0, 8),
  };
}

export interface PriceHint {
  /** عدد المنتجات التي بُني عليها الاقتراح. */
  basedOn: number;
  sale: { low: number; median: number; high: number } | null;
  daily: { low: number; median: number; high: number } | null;
}

function quantile(sorted: number[], q: number): number {
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

function range(values: number[]): PriceHint['sale'] {
  const v = values.filter((x) => typeof x === 'number' && x > 0).sort((a, b) => a - b);
  if (!v.length) return null;
  return {
    low: roundMoney(quantile(v, 0.25)),
    median: roundMoney(quantile(v, 0.5)),
    high: roundMoney(quantile(v, 0.75)),
  };
}

/**
 * نطاق سعر مقترح من منتجات حقيقية في التصنيف نفسه (الربع الأدنى، الوسيط، الربع الأعلى).
 * الكود يحسب الأسعار، لا النموذج. [الدليل: القاعدة الذهبية] لا يحسب المنتج نفسه عند التعديل.
 */
export function priceHint(
  products: Pick<
    Product,
    'id' | 'categoryId' | 'salePrice' | 'dailyPrice' | 'weeklyPrice' | 'monthlyPrice'
  >[],
  categoryId: string,
  excludeId?: string,
): PriceHint | null {
  const same = products.filter((p) => p.categoryId === categoryId && p.id !== excludeId);
  if (!same.length) return null;
  const sale = range(same.map((p) => p.salePrice ?? 0));
  const daily = range(same.map((p) => dailyRateOf(p)));
  return sale || daily ? { basedOn: same.length, sale, daily } : null;
}
