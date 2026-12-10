import { Category, Product, ServiceItem } from '../models';
import { rentDailyRate } from './rent-price.utils';

/** ما يستخرجه النموذج من رسالة التسوق. النموذج لا يخترع منتجات: يعطي معايير فقط. */
export interface ShoppingIntent {
  reply: string;
  categoryIds: string[];
  keywords: string[];
  maxPrice: number | null;
  offer: 'sale' | 'rent' | 'any';
  quantity: number | null;
}

/**
 * التصنيفات التي يذكرها أحد الكلمات المفتاحية (أو العكس) بالعربية أو الإنجليزية.
 * احتياط للنماذج الصغيرة التي لا تختار معرّفات التصنيفات.
 */
export function inferCategoryIds(
  keywords: string[],
  categories: Pick<Category, 'id' | 'nameAr' | 'nameEn'>[],
): string[] {
  return categories
    .filter((c) => {
      const names = [c.nameAr, c.nameEn].map((n) => (n ?? '').toLowerCase()).filter(Boolean);
      return keywords.some((k) => names.some((n) => n.includes(k) || k.includes(n)));
    })
    .map((c) => c.id);
}

/**
 * ينظّف رد النموذج: معرّفات تصنيفات موجودة فقط، وكلمات بلا أرقام ولا تكرار، وقيم ضمن الحدود.
 * إن لم يختر النموذج تصنيفاً، تُستنتج التصنيفات من الكلمات المفتاحية.
 */
export function normalizeIntent(
  raw: Partial<ShoppingIntent>,
  categories: Pick<Category, 'id' | 'nameAr' | 'nameEn'>[],
): ShoppingIntent {
  raw = raw && typeof raw === 'object' ? raw : {};
  const valid = new Set(categories.map((c) => c.id));
  const offer = raw.offer === 'sale' || raw.offer === 'rent' ? raw.offer : 'any';
  const maxPrice = typeof raw.maxPrice === 'number' && raw.maxPrice > 0 ? raw.maxPrice : null;
  const quantity =
    typeof raw.quantity === 'number' && raw.quantity > 0 ? Math.round(raw.quantity) : null;
  const keywords = [
    ...new Set(
      (Array.isArray(raw.keywords) ? raw.keywords : [])
        .map((k) => String(k).trim().toLowerCase())
        .filter((k) => k.length > 1 && !/\d/.test(k)),
    ),
  ].slice(0, 8);
  const picked = [
    ...new Set(
      (Array.isArray(raw.categoryIds) ? raw.categoryIds : [])
        .map(String)
        .filter((id) => valid.has(id)),
    ),
  ];
  return {
    reply: typeof raw.reply === 'string' ? raw.reply : '',
    categoryIds: picked.length ? picked : inferCategoryIds(keywords, categories),
    keywords,
    maxPrice,
    offer,
    quantity,
  };
}

/** Only real, matching service listings; displayed prices keep their actual pricing unit. */
export function rankServices(
  services: ServiceItem[],
  intent: ShoppingIntent,
  limit = 3,
): ServiceItem[] {
  if (!intent.keywords.length && !intent.categoryIds.length) return [];
  return services
    .filter((s) => s.capacity > 0 && (intent.maxPrice === null || s.basePrice <= intent.maxPrice))
    .map((s) => ({
      s,
      category: intent.categoryIds.includes(s.categoryId) ? 1 : 0,
      text: intent.keywords.filter((k) => `${s.name} ${s.description}`.toLowerCase().includes(k))
        .length,
    }))
    .filter((x) => x.category || x.text)
    .sort((a, b) => b.category - a.category || b.text - a.text || b.s.ratingAvg - a.s.ratingAvg)
    .slice(0, limit)
    .map((x) => x.s);
}

/** السعر المرجعي للمقارنة مع الحد: سعر البيع للشراء، والسعر اليومي للتأجير. */
export function referencePrice(p: Product, offer: ShoppingIntent['offer']): number | null {
  if (offer === 'rent') return rentDailyRate(p);
  if (offer === 'sale') return p.salePrice ?? null;
  return p.salePrice ?? rentDailyRate(p);
}

function offerMatches(p: Product, offer: ShoppingIntent['offer']): boolean {
  if (offer === 'any') return true;
  return p.offerType === 'both' || p.offerType === offer;
}

/** درجة تطابق النص: عدد الكلمات المفتاحية الموجودة في الاسم أو الوصف أو الكلمات المفتاحية. */
function textScore(p: Product, keywords: string[]): number {
  if (!keywords.length) return 0;
  const hay = [p.name, p.description, ...(p.keywords ?? [])].join(' ').toLowerCase();
  return keywords.filter((k) => hay.includes(k)).length;
}

/**
 * يرتّب المنتجات الحقيقية حسب نيّة المستخدم: الكود يختار ويرتّب، والنموذج يعطي المعايير فقط.
 * [الدليل: القاعدة الذهبية]
 * - يُستبعد ما لا يطابق نوع العرض أو يتجاوز السعر، أو ما لا تكفي كميته.
 * - إن حُدّدت تصنيفات يُقبل ما فيها، أو ما يطابق كلمة مفتاحية واحدة على الأقل.
 * - الترتيب: تطابق التصنيف، ثم تطابق النص، ثم التقييم.
 */
export function rankProducts(products: Product[], intent: ShoppingIntent, limit = 6): Product[] {
  const cats = new Set(intent.categoryIds);
  const scored = products
    .filter((p) => offerMatches(p, intent.offer))
    .filter((p) => {
      if (intent.maxPrice === null) return true;
      const price = referencePrice(p, intent.offer);
      return price !== null && price <= intent.maxPrice;
    })
    .filter((p) => {
      if (intent.quantity === null) return true;
      return p.totalQuantity - p.soldQuantity >= intent.quantity;
    })
    .map((p) => ({ p, cat: cats.has(p.categoryId) ? 1 : 0, text: textScore(p, intent.keywords) }))
    .filter(({ cat, text }) => (!cats.size && !intent.keywords.length) || cat > 0 || text > 0);
  scored.sort(
    (a, b) => b.cat - a.cat || b.text - a.text || (b.p.ratingAvg ?? 0) - (a.p.ratingAvg ?? 0),
  );
  return scored.slice(0, limit).map((s) => s.p);
}
