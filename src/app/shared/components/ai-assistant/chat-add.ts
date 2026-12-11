import { forkJoin, map, Observable, of } from 'rxjs';
import { Order, Product, Rental } from '../../../core/models';
import { availableForPeriod, availableForSale } from '../../../core/services/availability.service';
import { CartItem, NewCartItem } from '../../../core/services/cart.service';
import { pricingSnapshotOf } from '../../../core/services/pricing.service';

/** بند واحد يريد العميل إضافته من الدردشة. */
export interface AddRequest {
  product: Product;
  quantity: number;
  mode: 'rent' | 'buy';
}

export interface AddDeps {
  rentals(productId: string): Observable<Rental[]>;
  orders(companyId: string): Observable<Order[]>;
  cartItems(): CartItem[];
  add(item: NewCartItem): void;
}

export interface AddResult {
  added: number;
  /** «الاسم: الممكن/المطلوب» لما أضيف جزئياً. */
  partial: string[];
  /** أسماء ما لا يكفي متاحه الطلب (لإشعار النقص). */
  short: string[];
}

/**
 * يضيف بنود الدردشة للسلة بعد فحص التوفر الفعلي من الحجوزات والطلبات.
 * إن فشل أي طلب منها لا يُضاف شيء ويخرج الخطأ: لا نعامل الفشل كـ«لا حجوزات» (QA 2026-12-11)،
 * وإلا حسبنا الكمية كأن المخزون فارغ من الالتزامات وأضفنا ما قد لا يتوفر.
 */
export function addRowsToCart(
  rows: AddRequest[],
  start: string,
  end: string,
  deps: AddDeps,
): Observable<AddResult> {
  const productIds = [...new Set(rows.map((r) => r.product.id))];
  const companies = [...new Set(rows.map((r) => r.product.companyId))];
  const all = <T>(list: Observable<T[]>[]): Observable<T[]> =>
    list.length ? forkJoin(list).pipe(map((x) => x.flat())) : of([]);
  return forkJoin({
    rentals: all(productIds.map((id) => deps.rentals(id))),
    orders: all(companies.map((id) => deps.orders(id))),
  }).pipe(
    map(({ rentals, orders }) => {
      const result: AddResult = { added: 0, partial: [], short: [] };
      for (const r of rows) {
        const p = r.product;
        const rent = r.mode === 'rent';
        const mine = rentals.filter((x) => x.productId === p.id);
        const available = rent
          ? availableForPeriod(p, mine, orders, start, end)
          : availableForSale(p, mine, orders);
        const key = rent ? `rent:${p.id}:${start}:${end}` : `buy:${p.id}`;
        const inCart = deps.cartItems().find((i) => i.key === key)?.quantity ?? 0;
        const quantity = Math.min(r.quantity, available - inCart);
        if (available < r.quantity) result.short.push(p.name);
        if (quantity < 1) continue;
        if (quantity < r.quantity) result.partial.push(`${p.name}: ${quantity}/${r.quantity}`);
        const base = {
          productId: p.id,
          companyId: p.companyId,
          name: p.name,
          image: p.images[0],
          quantity,
          deliveryCompanyIds: p.deliveryCompanyIds,
          setupFee: p.setupFee ?? 0,
        };
        deps.add(
          rent
            ? { ...base, kind: 'rent', startDate: start, endDate: end, pricing: pricingSnapshotOf(p) }
            : { ...base, kind: 'buy', unitPrice: p.salePrice!, setup: false },
        );
        result.added++;
      }
      return result;
    }),
  );
}
