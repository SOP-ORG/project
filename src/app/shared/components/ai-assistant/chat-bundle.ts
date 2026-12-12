import { computed, signal, WritableSignal } from '@angular/core';
import { Product } from '../../../core/models';
import { calculateRentalCost, pricingSnapshotOf } from '../../../core/services/pricing.service';
import { productType, ShoppingIntent } from '../../../core/utils/ai-shopping.utils';
import { recommendQuantity } from '../../../core/utils/coach.utils';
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
  /** يطابق مواصفات الطلب كلها (لا بديل من النوع نفسه فقط). */
  exact: boolean;
}

/** تكلفة بند أو مجموعة بنود، كل جزء وحده: التأمين مسترد ولا يُحسب من الميزانية. */
export interface CostBreakdown {
  rental: number;
  purchase: number;
  setup: number;
  /** تأمين مسترد عند إرجاع المعدات سليمة. */
  deposit: number;
  /** ما يُقارن بالميزانية: إيجار + شراء + تركيب (بلا التأمين المسترد وبلا التوصيل). */
  cost: number;
}

const ZERO: CostBreakdown = { rental: 0, purchase: 0, setup: 0, deposit: 0, cost: 0 };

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
  // كمية ذكرها العميل لهذا النوع («100 كرسي») تتقدّم؛ ثم في تجهيز فعالية: كرسي لكل ضيف،
  // والطاولات حسب سعة الطاولة الفعلية، والباقي قطعة واحدة.
  const type = productType(p);
  const explicit = type ? intent.quantities?.[type] : undefined;
  const fromGuests = bundle && intent.quantity && !seat ? recommendQuantity(p.name, intent.quantity)?.quantity : undefined;
  const q = explicit ?? (bundle && !seat ? (fromGuests ?? 1) : want);
  const stock = stockOf(p);
  return Math.max(1, stock ? Math.min(q, stock) : q);
}

/**
 * حالة اقتراح منتجات في الدردشة. نوعان مختلفان:
 * - تجهيز فعالية (bundle): بنود مختلفة تكمّل بعضها، تُحدَّد كلها و«أضف الكل» منطقي.
 * - بدائل لطلب واحد (alternatives): خمسة كراسي لنفس الطلب ليست مجموعة؛ لا يُحدَّد شيء
 *   تلقائياً ولا يُجمع سعرها، ولكل بديل تكلفته ومقارنته بالميزانية.
 * التواريخ من الطلب إن ذكرها العميل، لا الغد دائماً.
 */
export class ChatBundle {
  readonly minDate: string;
  readonly rows = signal<BundleRow[]>([]);
  readonly start: WritableSignal<string>;
  readonly end: WritableSignal<string>;
  readonly adding = signal(false);
  readonly added = signal(false);
  /** بدائل لطلب واحد (لا تجهيز فعالية). */
  readonly alternatives: boolean;
  /** الميزانية الإجمالية التي ذكرها العميل. */
  readonly budget: number | null;
  /** ذكر العميل تاريخاً لم يعد ممكناً (ماضٍ أو اليوم): نخبره بدل تغييره بصمت. */
  readonly dateAdjusted: boolean;

  readonly selectedCount = computed(() => this.rows().filter((r) => r.selected).length);
  readonly needsDates = computed(() => this.rows().some((r) => r.mode === 'rent'));
  readonly datesValid = computed(
    () => !this.needsDates() || (this.start() >= this.minDate && this.end() >= this.start()),
  );
  /** تفصيل تكلفة البنود المحددة. */
  readonly breakdown = computed<CostBreakdown>(() =>
    this.rows()
      .filter((r) => r.selected)
      .map((r) => this.rowCost(r))
      .reduce(
        (a, b) => ({
          rental: roundMoney(a.rental + b.rental),
          purchase: roundMoney(a.purchase + b.purchase),
          setup: roundMoney(a.setup + b.setup),
          deposit: roundMoney(a.deposit + b.deposit),
          cost: roundMoney(a.cost + b.cost),
        }),
        ZERO,
      ),
  );
  /** ما يُقارن بالميزانية للبنود المحددة (بلا التأمين المسترد وبلا التوصيل). */
  readonly total = computed(() => this.breakdown().cost);

  constructor(
    products: Product[],
    intent: ShoppingIntent,
    bundle: boolean,
    exactIds: Set<string> = new Set(products.map((p) => p.id)),
    today: string = todayLocal(),
  ) {
    this.minDate = addDays(today, 1);
    const wanted = intent.startDate ?? null;
    const startOk = !!wanted && wanted >= this.minDate;
    const start = startOk ? wanted! : this.minDate;
    const end = startOk && intent.endDate && intent.endDate >= start ? intent.endDate : start;
    this.start = signal(start);
    this.end = signal(end);
    this.dateAdjusted = !!wanted && !startOk;
    this.alternatives = !bundle && products.length > 1;
    this.budget = intent.totalBudget ?? null;

    const rows = products.map((p) => {
      const buy = canBuyProduct(p);
      const rent = canRent(p);
      // تجهيز فعالية كاملة أو طلب مرتبط بتاريخ مناسبة: الإيجار أنسب افتراضياً، ما لم يطلب
      // العميل الشراء. المنتج غير القابل للإيجار يبقى شراءً ولا يختفي من النتائج.
      const preferRent =
        intent.offer === 'rent' || ((bundle || !!intent.startDate) && intent.offer !== 'sale');
      const mode: BundleMode =
        preferRent && rent ? 'rent' : intent.offer === 'sale' && buy ? 'buy' : buy ? 'buy' : 'rent';
      return {
        product: p,
        // البدائل لا تُحدَّد تلقائياً: العميل يختار. منتج واحد أو تجهيز فعالية: محدد.
        selected: !this.alternatives && (buy || rent),
        quantity: defaultQuantity(p, intent, bundle),
        mode,
        canBuy: buy,
        canRent: rent,
        exact: exactIds.has(p.id),
      };
    });
    if (this.alternatives) {
      // المطابق للمواصفات أولاً، ثم ما يدخل في الميزانية، ثم الأرخص.
      const cost = (r: BundleRow) => this.rowCost(r).cost;
      const fits = (r: BundleRow) => (this.budget === null || cost(r) <= this.budget ? 1 : 0);
      rows.sort(
        (a, b) => Number(b.exact) - Number(a.exact) || fits(b) - fits(a) || cost(a) - cost(b),
      );
    }
    this.rows.set(rows);
  }

  /** تكلفة بند بأجزائها، للفترة والكمية الحاليتين. */
  rowCost(r: BundleRow): CostBreakdown {
    if (r.mode === 'buy') {
      const purchase = roundMoney((r.product.salePrice ?? 0) * r.quantity);
      return { ...ZERO, purchase, cost: purchase };
    }
    if (this.start() < this.minDate || this.end() < this.start()) return ZERO;
    const c = calculateRentalCost(
      pricingSnapshotOf(r.product),
      this.start(),
      this.end(),
      r.quantity,
      0,
      r.product.setupFee ?? 0,
    );
    return {
      rental: roundMoney(c.rentalCost),
      purchase: 0,
      setup: roundMoney(c.setupFee),
      deposit: roundMoney(c.deposit),
      cost: roundMoney(c.rentalCost + c.setupFee),
    };
  }

  /** ما يُقارن بالميزانية لبند واحد. */
  rowTotal(r: BundleRow): number {
    return this.rowCost(r).cost;
  }

  /** يدخل البند وحده في الميزانية؟ null = لم يذكر العميل ميزانية. */
  rowFits(r: BundleRow): boolean | null {
    return this.budget === null ? null : this.rowTotal(r) <= this.budget;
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
