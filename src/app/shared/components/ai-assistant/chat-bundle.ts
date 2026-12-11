import { computed, signal } from '@angular/core';
import { Product } from '../../../core/models';
import { calculateRentalCost, pricingSnapshotOf } from '../../../core/services/pricing.service';
import { ShoppingIntent } from '../../../core/utils/ai-shopping.utils';
import { addDays, todayLocal } from '../../../core/utils/date.utils';
import { canRent } from '../../../core/utils/rent-price.utils';
import { roundMoney } from '../../../core/utils/money.utils';

export type BundleMode = 'buy' | 'rent';

export interface BundleRow {
  product: Product;
  selected: boolean;
  quantity: number;
  mode: BundleMode;
  canBuy: boolean;
  canRent: boolean;
}

export function canBuyProduct(p: Product): boolean {
  return p.offerType !== 'rent' && !!p.salePrice;
}

/** الكمية المتاحة للبيع من المخزون (تقدير للعرض؛ التحقق الدقيق عند الإضافة). */
export function stockOf(p: Product): number {
  return Math.max(0, (p.totalQuantity ?? 0) - (p.soldQuantity ?? 0));
}

/** الكمية الافتراضية لبند: كمية الطلب، أو عدد الضيوف للكراسي في تجهيز فعالية كاملة. */
export function defaultQuantity(p: Product, intent: ShoppingIntent, bundle: boolean): number {
  const want = intent.quantity ?? 1;
  const seat = /chair|seat|كرسي|كراسي|مقعد/i.test(`${p.name} ${(p.keywords ?? []).join(' ')}`);
  const q = bundle && !seat ? 1 : want;
  const stock = stockOf(p);
  return Math.max(1, stock ? Math.min(q, stock) : q);
}

/**
 * حالة اقتراح منتجات في الدردشة: تحديد البنود، الكمية، شراء أم تأجير، وفترة التأجير،
 * ليضيفها العميل كلها للسلة بضغطة واحدة بدل منتج منتج.
 */
export class ChatBundle {
  readonly minDate = addDays(todayLocal(), 1);
  readonly rows = signal<BundleRow[]>([]);
  readonly start = signal(this.minDate);
  readonly end = signal(this.minDate);
  readonly adding = signal(false);
  readonly added = signal(false);

  readonly selectedCount = computed(() => this.rows().filter((r) => r.selected).length);
  readonly needsDates = computed(() => this.rows().some((r) => r.mode === 'rent'));
  readonly datesValid = computed(
    () => !this.needsDates() || (this.start() >= this.minDate && this.end() >= this.start()),
  );
  /** تقدير قبل التوصيل للبنود المحددة. */
  readonly total = computed(() =>
    roundMoney(
      this.rows()
        .filter((r) => r.selected)
        .reduce((sum, r) => sum + this.rowTotal(r), 0),
    ),
  );

  constructor(products: Product[], intent: ShoppingIntent, bundle: boolean) {
    this.rows.set(
      products.map((p) => {
        const buy = canBuyProduct(p);
        const rent = canRent(p);
        // تجهيز فعالية كاملة: الإيجار أنسب افتراضياً، ما لم يطلب العميل الشراء.
        const preferRent = intent.offer === 'rent' || (bundle && intent.offer !== 'sale');
        const mode: BundleMode =
          preferRent && rent ? 'rent' : intent.offer === 'sale' && buy ? 'buy' : buy ? 'buy' : 'rent';
        return {
          product: p,
          selected: buy || rent,
          quantity: defaultQuantity(p, intent, bundle),
          mode,
          canBuy: buy,
          canRent: rent,
        };
      }),
    );
  }

  rowTotal(r: BundleRow): number {
    if (r.mode === 'buy') return (r.product.salePrice ?? 0) * r.quantity;
    if (!this.datesValid()) return 0;
    return calculateRentalCost(
      pricingSnapshotOf(r.product),
      this.start(),
      this.end(),
      r.quantity,
      0,
      r.product.setupFee ?? 0,
    ).total;
  }

  toggle(i: number): void {
    this.patch(i, (r) => ({ ...r, selected: !r.selected }));
  }

  setMode(i: number, mode: BundleMode): void {
    this.patch(i, (r) => ((mode === 'rent' ? r.canRent : r.canBuy) ? { ...r, mode } : r));
  }

  step(i: number, delta: number): void {
    this.patch(i, (r) => ({ ...r, quantity: Math.max(1, r.quantity + delta) }));
  }

  setQuantity(i: number, value: number): void {
    const q = Math.floor(Number(value));
    if (Number.isFinite(q) && q >= 1) this.patch(i, (r) => ({ ...r, quantity: Math.min(q, 9999) }));
  }

  setStart(date: string): void {
    this.start.set(date);
    if (this.end() < date) this.end.set(date);
  }

  private patch(i: number, fn: (r: BundleRow) => BundleRow): void {
    this.added.set(false);
    this.rows.update((rows) => rows.map((r, j) => (j === i ? fn(r) : r)));
  }
}
