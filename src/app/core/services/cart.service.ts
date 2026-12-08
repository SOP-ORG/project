import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { AuthService } from './auth.service';
import { RentalPricingSnapshot } from '../models';
import { calculateOrderCost, calculateRentalCost } from './pricing.service';
import { roundMoney } from '../utils/money.utils';

// =====================================================================
// السلة في localStorage: منتجات للشراء والتأجير من عدة شركات. [الدليل §7]
// الحجوزات والباقات لا تمر بالسلة.
// =====================================================================

interface CartItemBase {
  /** معرّف البند داخل السلة (منتج الشراء يتكرر مرة واحدة، والتأجير لكل فترة). */
  key: string;
  productId: string;
  companyId: string;
  name: string;
  image?: string;
  quantity: number;
  deliveryFee: number;
}

export interface BuyCartItem extends CartItemBase {
  kind: 'buy';
  unitPrice: number;
}

export interface RentCartItem extends CartItemBase {
  kind: 'rent';
  startDate: string;
  endDate: string;
  pricing: RentalPricingSnapshot;
}

export type CartItem = BuyCartItem | RentCartItem;

export type NewCartItem = Omit<BuyCartItem, 'key'> | Omit<RentCartItem, 'key'>;

/** تكلفة بند واحد (التأجير يشمل التأمين والتوصيل). */
export function cartItemTotal(i: CartItem): number {
  return i.kind === 'buy'
    ? roundMoney(i.unitPrice * i.quantity)
    : calculateRentalCost(i.pricing, i.startDate, i.endDate, i.quantity, i.deliveryFee).total;
}

export interface CompanyGroup {
  companyId: string;
  buy: BuyCartItem[];
  rent: RentCartItem[];
}

/** تجميع البنود حسب الشركة: كل بنود الشراء لشركة = Order واحد، وكل تأجير = Rental مستقل. */
export function groupByCompany(items: CartItem[]): CompanyGroup[] {
  const groups = new Map<string, CompanyGroup>();
  for (const i of items) {
    const g = groups.get(i.companyId) ?? { companyId: i.companyId, buy: [], rent: [] };
    if (i.kind === 'buy') g.buy.push(i);
    else g.rent.push(i);
    groups.set(i.companyId, g);
  }
  return [...groups.values()];
}

/** الإجمالي: لكل شركة رسم توصيل واحد لمشترياتها + تكلفة كل تأجير كاملة. */
export function cartTotal(items: CartItem[]): number {
  return roundMoney(
    groupByCompany(items).reduce((sum, g) => {
      const buy = g.buy.length ? calculateOrderCost(g.buy).total : 0;
      const rent = g.rent.reduce((s, r) => s + cartItemTotal(r), 0);
      return sum + buy + rent;
    }, 0),
  );
}

const STORAGE_KEY = 'cart';
/** صاحب السلة المحفوظة: عند دخول مستخدم آخر على نفس المتصفح تُفرَّغ السلة. */
const OWNER_KEY = 'cartOwner';

function itemKey(i: NewCartItem): string {
  return i.kind === 'buy'
    ? `buy:${i.productId}`
    : `rent:${i.productId}:${i.startDate}:${i.endDate}`;
}

@Injectable({ providedIn: 'root' })
export class CartService {
  private readonly _items = signal<CartItem[]>(this.load());
  readonly items = this._items.asReadonly();
  readonly count = computed(() => this._items().reduce((s, i) => s + i.quantity, 0));
  readonly total = computed(() => cartTotal(this._items()));
  readonly groups = computed(() => groupByCompany(this._items()));

  private readonly auth = inject(AuthService);

  constructor() {
    effect(() => localStorage.setItem(STORAGE_KEY, JSON.stringify(this._items())));
    // null أثناء التحميل أو بعد الخروج: لا نغيّر شيئاً، والمقارنة تتم عند دخول المستخدم التالي.
    effect(() => {
      const userId = this.auth.currentUser()?.id;
      if (!userId) return;
      if (localStorage.getItem(OWNER_KEY) !== userId) {
        untracked(() => this.clear());
        localStorage.setItem(OWNER_KEY, userId);
      }
    });
  }

  /** إضافة بند. نفس منتج الشراء أو نفس فترة التأجير تُدمج بزيادة الكمية. */
  add(item: NewCartItem): void {
    const key = itemKey(item);
    this._items.update((items) => {
      const existing = items.find((i) => i.key === key);
      if (existing) {
        return items.map((i) =>
          i.key === key ? { ...i, quantity: i.quantity + item.quantity } : i,
        );
      }
      return [...items, { ...item, key } as CartItem];
    });
  }

  setQuantity(key: string, quantity: number): void {
    if (quantity <= 0) return this.remove(key);
    this._items.update((items) => items.map((i) => (i.key === key ? { ...i, quantity } : i)));
  }

  remove(key: string): void {
    this._items.update((items) => items.filter((i) => i.key !== key));
  }

  /** حذف بنود محددة (مثلاً بعد إرسال طلباتها). */
  removeMany(keys: string[]): void {
    const set = new Set(keys);
    this._items.update((items) => items.filter((i) => !set.has(i.key)));
  }

  clear(): void {
    this._items.set([]);
  }

  private load(): CartItem[] {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? (JSON.parse(raw) as CartItem[]) : [];
    } catch {
      return [];
    }
  }
}
