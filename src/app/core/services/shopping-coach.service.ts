import { DestroyRef, inject, Injectable } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { catchError, filter, forkJoin, of, Subject } from 'rxjs';
import { Product } from '../models';
import { silentContext } from '../http/http-context';
import {
  cheaperAlternative,
  compareProducts,
  DiffLine,
  recommendQuantity,
  refPrice,
} from '../utils/coach.utils';
import { ProductsApiService } from './api';
import { CartItem, cartItemTotal, CartService, Shipment } from './cart.service';

/** زر داخل رسالة المساعد. */
export interface CoachChoice {
  key: string;
  params?: Record<string, string | number>;
  icon?: string;
  primary?: boolean;
  action: 'go' | 'qtyGuests' | 'setQty';
  data: Record<string, string | number>;
}

/** تدخّل في الوقت المناسب: نص قصير، وأسطر تفصيل، وأزرار. */
export interface CoachNudge {
  id: string;
  key: string;
  params?: Record<string, string | number>;
  lines?: DiffLine[];
  choices?: CoachChoice[];
}

export interface DeliveryInfo {
  shipments: Shipment[];
  deliveryTotal: number;
  companyNames: Map<string, string>;
}

export interface PaymentInfo {
  rows: { label: string; amount: number }[];
  total: number;
  deadline?: string;
  needsSignature: boolean;
  missing: ('address' | 'delivery')[];
  stage: 'checkout' | 'pay';
}

const SHOWN = 'coach.shown';
/** بين تدخّلين: لا نزعج العميل. */
const COOLDOWN_MS = 60_000;

/**
 * «تدخل النظام حسب سلوك الزبون». يراقب إشارات صغيرة ويقترح مساعدة مرة واحدة لكل حالة:
 * - يتنقل باستمرار بين منتجين → يوضح الفروق المؤثرة على مناسبته.
 * - يحذف منتجاً مرتفع السعر → يعرض بديلاً أرخص يحافظ على التصميم.
 * - يتردد عند رسوم التوصيل → يقترح تقليل الشحنات (بدائل من شركة موجودة في السلة).
 * - يعيد تعديل الكمية صعوداً ونزولاً → يساعده يحددها حسب عدد الضيوف.
 * - يتوقف عند الدفع → يوضح الرسوم والشروط والخطوات المتبقية.
 * التدخلات تظهر في مساعد الدردشة (فقاعة + رسالة)، ولا شيء يتغير دون موافقة العميل.
 */
@Injectable({ providedIn: 'root' })
export class ShoppingCoachService {
  private readonly router = inject(Router);
  private readonly cart = inject(CartService);
  private readonly productsApi = inject(ProductsApiService);

  readonly nudge$ = new Subject<CoachNudge>();
  private lastAt = 0;
  private views: { id: string; at: number }[] = [];
  private qtyTrail = new Map<string, { q: number; at: number }[]>();

  constructor() {
    this.router.events
      .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
      .subscribe((e) => this.onView(e.urlAfterRedirects));
    this.cart.removals$.subscribe((i) => this.onRemoved(i));
    this.cart.quantityEdits$.subscribe((i) => this.onQuantity(i));
  }

  private emit(n: CoachNudge, force = false): boolean {
    const shown = new Set<string>(JSON.parse(sessionStorage.getItem(SHOWN) ?? '[]') as string[]);
    if (shown.has(n.id)) return false;
    if (!force && Date.now() - this.lastAt < COOLDOWN_MS) return false;
    shown.add(n.id);
    sessionStorage.setItem(SHOWN, JSON.stringify([...shown]));
    this.lastAt = Date.now();
    this.nudge$.next(n);
    return true;
  }

  // ===== 1) التنقل بين منتجين =====

  private onView(url: string): void {
    const id = url.match(/^\/products\/([^/?#]+)/)?.[1];
    if (!id) return;
    const now = Date.now();
    this.views = [...this.views.filter((v) => now - v.at < 5 * 60_000), { id, at: now }].slice(-8);
    const last = this.views.slice(-4).map((v) => v.id);
    // A → B → A → B: تردد واضح بين منتجين.
    if (last.length < 4 || last[0] !== last[2] || last[1] !== last[3] || last[0] === last[1]) return;
    const [a, b] = [last[0], last[1]].sort();
    forkJoin([this.product(a), this.product(b)]).subscribe(([pa, pb]) => {
      if (!pa || !pb) return;
      const { lines } = compareProducts(pa, pb);
      if (!lines.length) return;
      this.emit({
        id: `toggle:${a}|${b}`,
        key: 'coach.toggle',
        params: { a: pa.name, b: pb.name },
        lines,
        choices: [
          { key: 'coach.open', params: { name: pa.name }, action: 'go', data: { to: `/products/${pa.id}` } },
          { key: 'coach.open', params: { name: pb.name }, action: 'go', data: { to: `/products/${pb.id}` } },
          {
            key: 'coach.compare',
            icon: 'compare_arrows',
            action: 'go',
            data: { to: '/compare', ids: `${pa.id},${pb.id}` },
          },
        ],
      }, true);
    });
  }

  // ===== 2) حذف منتج مرتفع السعر =====

  private onRemoved(item: CartItem): void {
    const others = this.cart.items();
    const unit = cartItemTotal(item) / Math.max(1, item.quantity);
    const otherUnits = others.map((i) => cartItemTotal(i) / Math.max(1, i.quantity)).sort((x, y) => x - y);
    const median = otherUnits.length ? otherUnits[Math.floor(otherUnits.length / 2)] : 0;
    const expensive = cartItemTotal(item) >= 150 || (median > 0 && unit >= median * 1.5);
    if (!expensive) return;
    this.product(item.productId).subscribe((removed) => {
      if (!removed) return;
      this.productsApi
        .getAll({ categoryId: removed.categoryId }, { context: silentContext() })
        .pipe(catchError(() => of([] as Product[])))
        .subscribe((list) => {
          const alt = cheaperAlternative(removed, list);
          if (!alt) return;
          const a = refPrice(alt);
          const r = refPrice(removed);
          this.emit({
            id: `removed:${removed.id}`,
            key: 'coach.removed',
            params: {
              removed: removed.name,
              alt: alt.name,
              price: a?.amount ?? 0,
              old: r?.amount ?? 0,
              per: a?.per === 'day' ? 'coach.perDay' : 'coach.perUnit',
              save: r && a ? Math.round((1 - a.amount / r.amount) * 100) : 0,
            },
            choices: [
              {
                key: 'coach.viewAlt',
                icon: 'swap_horiz',
                primary: true,
                action: 'go',
                data: { to: `/products/${alt.id}` },
              },
            ],
          });
        });
    });
  }

  // ===== 4) تعديل الكمية ذهاباً وإياباً =====

  private onQuantity(item: CartItem): void {
    const now = Date.now();
    const trail = [...(this.qtyTrail.get(item.key) ?? []).filter((x) => now - x.at < 120_000), { q: item.quantity, at: now }];
    this.qtyTrail.set(item.key, trail);
    let turns = 0;
    for (let i = 2; i < trail.length; i++) {
      const d1 = Math.sign(trail[i - 1].q - trail[i - 2].q);
      const d2 = Math.sign(trail[i].q - trail[i - 1].q);
      if (d1 && d2 && d1 !== d2) turns++;
    }
    if (turns < 2) return;
    const ruled = recommendQuantity(item.name, 100) !== null;
    this.emit({
      id: `qty:${item.key}`,
      key: ruled ? 'coach.qty' : 'coach.qtyGeneric',
      params: { name: item.name },
      choices: ruled
        ? [25, 50, 100, 150, 200, 300].map((g) => ({
            key: 'coach.guests',
            params: { n: g },
            action: 'qtyGuests' as const,
            data: { key: item.key, guests: g },
          }))
        : [],
    }, true);
  }

  /** بعد اختيار عدد الضيوف: الكمية المقترحة مع زر تطبيقها. */
  quantityAdvice(key: string, guests: number): CoachNudge | null {
    const item = this.cart.items().find((i) => i.key === key);
    if (!item) return null;
    const rec = recommendQuantity(item.name, guests);
    if (!rec) return null;
    return {
      id: `qtyAdvice:${key}:${guests}`,
      key: `coach.qtyRule.${rec.rule.split(':')[0]}`,
      params: { name: item.name, n: rec.quantity, guests, cap: rec.rule.split(':')[1] ?? '', current: item.quantity },
      choices:
        rec.quantity !== item.quantity
          ? [
              {
                key: 'coach.applyQty',
                params: { n: rec.quantity },
                icon: 'check',
                primary: true,
                action: 'setQty',
                data: { key, quantity: rec.quantity },
              },
            ]
          : [],
    };
  }

  applyQuantity(key: string, quantity: number): void {
    this.cart.setQuantity(key, quantity, false);
  }

  // ===== 3) التردد عند رسوم التوصيل =====

  /** صفحة الدفع تبلّغ عن كل تغيير في اختيار التوصيل، وعن بقاء العميل عندها. */
  private deliveryChanges = 0;

  deliveryHesitation(info: DeliveryInfo, reason: 'changes' | 'idle'): void {
    if (reason === 'changes' && ++this.deliveryChanges < 3) return;
    if (info.shipments.length < 2) return;
    const byCompany = new Map<string, number>();
    for (const s of info.shipments) byCompany.set(s.companyId, (byCompany.get(s.companyId) ?? 0) + s.items.length);
    const companies = [...byCompany.entries()].sort((a, b) => b[1] - a[1]);
    const main = companies[0][0];
    const minority = info.shipments.filter((s) => s.companyId !== main).flatMap((s) => s.items);
    const rentals = info.shipments.filter((s) => s.kind === 'rental').length;
    const lines: DiffLine[] = [
      { key: 'coach.shipLine.count', params: { n: info.shipments.length, c: companies.length, fee: Math.round(info.deliveryTotal * 100) / 100 } },
    ];
    if (rentals > 1) lines.push({ key: 'coach.shipLine.rentals', params: { n: rentals } });
    if (!minority.length) {
      this.emit({ id: `ship:${info.shipments.map((s) => s.key).join(',')}`, key: 'coach.ship', lines }, true);
      return;
    }
    // بدائل للبنود القليلة من شركات أخرى، من الشركة التي يطلب منها أكثر: شحنة أقل.
    forkJoin(minority.slice(0, 3).map((i) => this.product(i.productId))).subscribe((removed) => {
      const found = removed.filter((p): p is Product => !!p);
      forkJoin(
        found.map((p) =>
          this.productsApi
            .getAll({ categoryId: p.categoryId, companyId: main }, { context: silentContext() })
            .pipe(catchError(() => of([] as Product[]))),
        ),
      ).subscribe((lists) => {
        const choices: CoachChoice[] = [];
        found.forEach((p, idx) => {
          const alt = lists[idx].find((x) => x.id !== p.id);
          if (!alt) return;
          lines.push({ key: 'coach.shipLine.alt', params: { item: p.name, alt: alt.name, company: info.companyNames.get(main) ?? '' } });
          choices.push({ key: 'coach.open', params: { name: alt.name }, action: 'go', data: { to: `/products/${alt.id}` } });
        });
        if (!choices.length) lines.push({ key: 'coach.shipLine.noAlt', params: {} });
        this.emit({ id: `ship:${info.shipments.map((s) => s.key).join(',')}`, key: 'coach.ship', lines, choices }, true);
      });
    });
  }

  // ===== 5) التوقف عند الدفع =====

  /**
   * يراقب الخمول في صفحة الطلب أو الدفع: بعد delay بلا أي تفاعل يشرح الرسوم والشروط
   * والخطوات المتبقية. يُستدعى من الصفحة ويتوقف عند مغادرتها.
   */
  watchIdle(destroyRef: DestroyRef, info: () => PaymentInfo | null, delay = 45_000): void {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const fire = () => {
      const i = info();
      if (i) this.paymentStall(i);
    };
    const reset = () => {
      clearTimeout(timer);
      timer = setTimeout(fire, delay);
    };
    const events = ['pointerdown', 'keydown', 'scroll'] as const;
    events.forEach((e) => document.addEventListener(e, reset, { passive: true }));
    reset();
    destroyRef.onDestroy(() => {
      clearTimeout(timer);
      events.forEach((e) => document.removeEventListener(e, reset));
    });
  }

  private paymentStall(i: PaymentInfo): void {
    const lines: DiffLine[] = i.rows
      .filter((r) => r.amount > 0)
      .map((r) => ({ key: 'coach.pay.row', params: { label: r.label, amount: Math.round(r.amount * 100) / 100 } }));
    lines.push({ key: 'coach.pay.total', params: { amount: Math.round(i.total * 100) / 100 } });
    if (i.stage === 'checkout') {
      for (const m of i.missing) lines.push({ key: `coach.pay.missing.${m}`, params: {} });
      lines.push({ key: 'coach.pay.stepsCheckout', params: {} });
    } else {
      if (i.deadline) lines.push({ key: 'coach.pay.deadline', params: { date: i.deadline.slice(0, 16).replace('T', ' ') } });
      if (i.needsSignature) lines.push({ key: 'coach.pay.signature', params: {} });
      lines.push({ key: 'coach.pay.stepsPay', params: {} });
    }
    lines.push({ key: 'coach.pay.terms', params: {} });
    this.emit({ id: `pay:${i.stage}:${Math.round(i.total)}`, key: `coach.pay.intro_${i.stage}`, lines }, true);
  }

  private product(id: string) {
    return this.productsApi.getById(id, { context: silentContext() }).pipe(catchError(() => of(null)));
  }
}
