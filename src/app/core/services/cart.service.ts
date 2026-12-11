import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { Subject } from 'rxjs';
import { AuthService } from './auth.service';
import { RentalPricingSnapshot } from '../models';
import { commonCompanyIds, setupCost } from '../utils/delivery.utils';
import { calculateRentalCost } from './pricing.service';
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
  /** شركات التوصيل المسموحة لهذا المنتج، والعميل يختار منها عند الإرسال. */
  deliveryCompanyIds: string[];
  /** رسم تركيب الوحدة (0 = لا يحتاج). */
  setupFee: number;
}

export interface BuyCartItem extends CartItemBase {
  kind: 'buy';
  unitPrice: number;
  /** التركيب اختياري في الشراء: اختيار العميل. */
  setup: boolean;
}

export interface RentCartItem extends CartItemBase {
  kind: 'rent';
  startDate: string;
  endDate: string;
  pricing: RentalPricingSnapshot;
}

export type CartItem = BuyCartItem | RentCartItem;

export type NewCartItem = Omit<BuyCartItem, 'key'> | Omit<RentCartItem, 'key'>;

/** تكلفة بند واحد قبل التوصيل: التأجير يشمل التأمين والتركيب الإجباري، والشراء التركيب إن اختير. */
export function cartItemTotal(i: CartItem): number {
  return i.kind === 'buy'
    ? roundMoney(i.unitPrice * i.quantity + (i.setup ? setupCost(i.setupFee, i.quantity) : 0))
    : calculateRentalCost(i.pricing, i.startDate, i.endDate, i.quantity, 0, i.setupFee).total;
}

/** رحلة توصيل واحدة: طلب شراء الشركة (كل بنودها)، أو تأجير واحد. شركة التوصيل تُختار لكل رحلة. */
export interface Shipment {
  key: string;
  kind: 'order' | 'rental';
  companyId: string;
  /** الشركات المسموحة لكل بنود الرحلة (التقاطع). */
  allowedIds: string[];
  items: CartItem[];
}

export function shipmentsOf(items: CartItem[]): Shipment[] {
  const orders = new Map<string, CartItem[]>();
  const out: Shipment[] = [];
  for (const i of items) {
    if (i.kind === 'buy') orders.set(i.companyId, [...(orders.get(i.companyId) ?? []), i]);
    else {
      out.push({
        key: `rental:${i.key}`,
        kind: 'rental',
        companyId: i.companyId,
        allowedIds: i.deliveryCompanyIds,
        items: [i],
      });
    }
  }
  for (const [companyId, list] of orders) {
    out.unshift({
      key: `order:${companyId}`,
      kind: 'order',
      companyId,
      allowedIds: commonCompanyIds(list.map((x) => x.deliveryCompanyIds)),
      items: list,
    });
  }
  return out;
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

/** إجمالي السلة قبل التوصيل: رسم التوصيل يتحدد باختيار شركة التوصيل عند الإرسال. */
export function cartTotal(items: CartItem[]): number {
  return roundMoney(items.reduce((sum, i) => sum + cartItemTotal(i), 0));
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
  /** تعديل كمية من العميل (لمساعد الكمية عند تكرار التعديل). */
  readonly quantityEdits$ = new Subject<CartItem>();
  /** حذف بند بيد العميل (لا يشمل حذف ما أُرسل أو إصلاحات فحص السلة). */
  readonly removals$ = new Subject<CartItem>();

  constructor() {
    effect(() => localStorage.setItem(STORAGE_KEY, JSON.stringify(this._items())));
    // null أثناء التحميل أو بعد الخروج: لا نغيّر شيئاً، والمقارنة تتم عند دخول المستخدم التالي.
    effect(() => {
      const userId = this.auth.currentUser()?.id;
      if (!userId) return;
      if (localStorage.getItem(OWNER_KEY) !== userId) {
        // من يتسوق لسلة مشتركة ثم يسجّل دخوله: لا نمسح اختياراته (تُعاد سلته عند الخروج).
        if (!sessionStorage.getItem('shared-cart-session')) untracked(() => this.clear());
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

  /**
   * يستبدل بنداً بنسخة معدّلة (كمية، تركيب، فترة تأجير، أو تحويل بين الشراء والتأجير) في مكانه.
   * إن طابق الخيار الجديد بنداً آخر في السلة دُمجت الكميتان بدل تكرار البند. يرجع مفتاح البند الناتج.
   */
  replace(oldKey: string, item: NewCartItem): string {
    const key = itemKey(item);
    let result = oldKey;
    this._items.update((items) => {
      if (!items.some((i) => i.key === oldKey)) return items;
      const twin = key !== oldKey ? items.find((i) => i.key === key) : undefined;
      result = key;
      if (twin) {
        return items
          .filter((i) => i.key !== oldKey)
          .map((i) => (i.key === key ? { ...i, ...item, key, quantity: i.quantity + item.quantity } : i)) as CartItem[];
      }
      return items.map((i) => (i.key === oldKey ? ({ ...item, key } as CartItem) : i));
    });
    const edited = this._items().find((i) => i.key === result);
    if (edited) this.quantityEdits$.next(edited);
    return result;
  }

  /** اختيار التركيب لبند شراء. التأجير يحمل التركيب دائماً. */
  setSetup(key: string, setup: boolean): void {
    this._items.update((items) =>
      items.map((i) => (i.key === key && i.kind === 'buy' ? { ...i, setup } : i)),
    );
  }

  setQuantity(key: string, quantity: number, byUser = true): void {
    if (quantity <= 0) return this.remove(key, byUser);
    this._items.update((items) => items.map((i) => (i.key === key ? { ...i, quantity } : i)));
    const item = byUser ? this._items().find((i) => i.key === key) : undefined;
    if (item) this.quantityEdits$.next(item);
  }

  remove(key: string, byUser = true): void {
    const item = this._items().find((i) => i.key === key);
    this._items.update((items) => items.filter((i) => i.key !== key));
    if (item && byUser) this.removals$.next(item);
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
      const items = raw ? (JSON.parse(raw) as CartItem[]) : [];
      // سلة قديمة بلا شركات توصيل أو تركيب: تُهمل بنودها، والمنتج يُضاف من جديد.
      return items.filter((i) => Array.isArray(i.deliveryCompanyIds));
    } catch {
      return [];
    }
  }
}
