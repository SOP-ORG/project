import { Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import { catchError, forkJoin, of } from 'rxjs';
import { Order, Product, Rental } from '../../../core/models';
import { OrdersApiService, ProductsApiService, RentalsApiService } from '../../../core/services/api';
import { availableForPeriod, availableForSale } from '../../../core/services/availability.service';
import { CartItem, CartService, NewCartItem } from '../../../core/services/cart.service';
import { calculateRentalCost, pricingSnapshotOf } from '../../../core/services/pricing.service';
import { ToastService } from '../../../core/services/toast.service';
import { addDays, todayLocal } from '../../../core/utils/date.utils';
import { canRent } from '../../../core/utils/rent-price.utils';
import { setupCost } from '../../../core/utils/delivery.utils';
import { roundMoney } from '../../../core/utils/money.utils';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';

interface Live {
  product: Product;
  rentals: Rental[];
  orders: Order[];
}

/**
 * تعديل بند في السلة دون حذفه وإعادة إضافته: الكمية، التركيب، فترة التأجير، أو التحويل بين الشراء
 * والتأجير إن كان المنتج يدعمهما. الأرقام من بيانات المنتج الحيّة (المتاح والسعر)، والحفظ يمرّ
 * بنفس قواعد الإضافة من صفحة المنتج: لا تتجاوز الكمية المتاح، وتبدأ الفترة من الغد.
 */
@Component({
  selector: 'app-cart-item-editor',
  imports: [FormsModule, MatButtonModule, MatCheckboxModule, MatIconModule, MoneyPipe, TranslatePipe],
  template: `
    <section class="editor" [attr.aria-label]="'cart.edit.title' | translate">
      <header class="head">
        <h4><mat-icon aria-hidden="true">tune</mat-icon>{{ 'cart.edit.title' | translate }}</h4>
        <button type="button" class="x" (click)="closed.emit()" [attr.aria-label]="'common.cancel' | translate">
          <mat-icon>close</mat-icon>
        </button>
      </header>

      @if (loading()) {
        <p class="muted state">{{ 'cart.edit.loading' | translate }}</p>
      } @else if (!live()) {
        <p class="error-text state">{{ 'cart.edit.unavailable' | translate }}</p>
      } @else {
        @if (canBuy() && canRentIt()) {
          <div class="seg" role="radiogroup" [attr.aria-label]="'cart.edit.mode' | translate">
            <button type="button" role="radio" [attr.aria-checked]="mode() === 'buy'" [class.on]="mode() === 'buy'" (click)="mode.set('buy')">
              <mat-icon aria-hidden="true">shopping_bag</mat-icon>{{ 'offer.sale' | translate }}
            </button>
            <button type="button" role="radio" [attr.aria-checked]="mode() === 'rent'" [class.on]="mode() === 'rent'" (click)="mode.set('rent')">
              <mat-icon aria-hidden="true">event_repeat</mat-icon>{{ 'offer.rent' | translate }}
            </button>
          </div>
        }

        <div class="fields">
          @if (mode() === 'rent') {
            <label class="field">
              <span>{{ 'cart.edit.start' | translate }}</span>
              <input type="date" [ngModel]="start()" (ngModelChange)="start.set($event)" [min]="minStart()" [max]="live()!.product.availableTo || null" />
            </label>
            <label class="field">
              <span>{{ 'cart.edit.end' | translate }}</span>
              <input type="date" [ngModel]="end()" (ngModelChange)="end.set($event)" [min]="start()" [max]="live()!.product.availableTo || null" />
            </label>
          }
          <div class="field">
            <span id="qty-label">{{ 'cart.edit.quantity' | translate }}</span>
            <div class="stepper" role="group" aria-labelledby="qty-label">
              <button type="button" (click)="quantity.set(Math.max(1, quantity() - 1))" [attr.aria-label]="'cart.decrease' | translate">
                <mat-icon>remove</mat-icon>
              </button>
              <input type="number" min="1" [max]="available()" step="1" inputmode="numeric" [ngModel]="quantity()" (ngModelChange)="quantity.set(toInt($event))" />
              <button type="button" (click)="quantity.set(quantity() + 1)" [attr.aria-label]="'cart.increase' | translate">
                <mat-icon>add</mat-icon>
              </button>
            </div>
          </div>
          @if (mode() === 'buy' && setupFee() > 0) {
            <mat-checkbox class="field setup" [checked]="setup()" (change)="setup.set($event.checked)">
              {{ 'delivery.setupOptional' | translate: { fee: (setupFee() | money) } }}
            </mat-checkbox>
          }
        </div>

        <div class="summary" role="status" aria-live="polite">
          @if (problem(); as p) {
            <span class="chip bad"><mat-icon aria-hidden="true">error</mat-icon>{{ p.key | translate: p.params }}</span>
          } @else {
            <span class="chip"><mat-icon aria-hidden="true">inventory_2</mat-icon>{{ 'cart.edit.availableNow' | translate: { n: available() } }}</span>
          }
          <span class="sum">
            <small>{{ 'cost.total' | translate }}</small>
            <strong>{{ total() | money }}</strong>
          </span>
        </div>

        <div class="btns">
          <button mat-button type="button" (click)="closed.emit()">{{ 'common.cancel' | translate }}</button>
          <button mat-flat-button type="button" [disabled]="!!problem() || !changed()" (click)="save()">
            <mat-icon>check</mat-icon>{{ 'common.save' | translate }}
          </button>
        </div>
      }
    </section>
  `,
  styles: `
    :host {
      display: block;
      grid-column: 1 / -1;
    }
    .editor {
      display: grid;
      gap: 14px;
      padding: 16px 18px;
      border: 1px solid var(--border, #dbd8de);
      border-inline-start: 4px solid var(--primary, #4c2030);
      border-radius: 14px;
      background: var(--surface-solid, #fff);
      box-shadow: 0 4px 14px rgba(38, 35, 43, 0.06);
    }
    .head {
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    .head h4 {
      display: flex;
      align-items: center;
      gap: 8px;
      margin: 0;
      font-size: 1rem;
      color: var(--primary, #4c2030);
    }
    .x {
      display: grid;
      place-items: center;
      inline-size: 32px;
      block-size: 32px;
      padding: 0;
      border: 0;
      border-radius: 50%;
      background: transparent;
      color: var(--muted, #615c69);
      cursor: pointer;
    }
    .x:hover {
      background: var(--neutral-soft, #f6f6f7);
    }
    .state {
      margin: 0;
    }
    .seg {
      display: inline-flex;
      justify-self: start;
      padding: 3px;
      border-radius: 99px;
      background: var(--neutral-soft, #f6f6f7);
    }
    .seg button {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 7px 18px;
      border: 0;
      border-radius: 99px;
      background: transparent;
      color: var(--muted, #615c69);
      font: inherit;
      font-weight: 600;
      cursor: pointer;
      transition: background 0.15s, color 0.15s;
    }
    .seg button mat-icon {
      inline-size: 18px;
      block-size: 18px;
      font-size: 18px;
    }
    .seg button.on {
      background: var(--primary, #4c2030);
      color: var(--on-primary, #fff);
    }
    .fields {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
      gap: 14px 16px;
      align-items: end;
    }
    .field {
      display: grid;
      gap: 6px;
      font-size: 0.85rem;
      font-weight: 600;
      color: var(--muted, #615c69);
    }
    .field.setup {
      align-self: center;
      font-weight: 400;
    }
    input[type='date'],
    .stepper {
      border: 1px solid var(--field-border, #847b89);
      border-radius: 10px;
      background: var(--surface-solid, #fff);
    }
    input[type='date'] {
      padding: 9px 12px;
      color: var(--text, #26232b);
      font: inherit;
    }
    .stepper {
      display: inline-flex;
      align-items: center;
      justify-self: start;
      overflow: hidden;
    }
    .stepper button {
      display: grid;
      place-items: center;
      inline-size: 38px;
      block-size: 38px;
      padding: 0;
      border: 0;
      background: var(--neutral-soft, #f6f6f7);
      color: var(--primary, #4c2030);
      cursor: pointer;
    }
    .stepper button:hover {
      background: var(--accent-soft, #c5c9ce);
    }
    .stepper input {
      inline-size: 56px;
      padding: 0;
      border: 0;
      background: transparent;
      color: var(--text, #26232b);
      font: inherit;
      font-weight: 700;
      text-align: center;
      appearance: textfield;
      -moz-appearance: textfield;
    }
    .stepper input::-webkit-inner-spin-button,
    .stepper input::-webkit-outer-spin-button {
      appearance: none;
      margin: 0;
    }
    input:focus-visible,
    .stepper:focus-within,
    .seg button:focus-visible,
    .stepper button:focus-visible {
      outline: 2px solid var(--primary, #4c2030);
      outline-offset: 2px;
    }
    .summary {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 10px 14px;
      border-radius: 12px;
      background: var(--neutral-soft, #f6f6f7);
    }
    .chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 0.88rem;
      color: var(--muted, #615c69);
    }
    .chip mat-icon {
      inline-size: 18px;
      block-size: 18px;
      font-size: 18px;
    }
    .chip.bad,
    .error-text {
      color: var(--danger, #b3261e);
      font-weight: 600;
    }
    .sum {
      display: grid;
      justify-items: end;
      line-height: 1.2;
    }
    .sum small {
      color: var(--muted, #615c69);
    }
    .sum strong {
      font-size: 1.15rem;
      color: var(--primary, #4c2030);
    }
    .btns {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: 8px;
    }
  `,
})
export class CartItemEditorComponent {
  protected readonly Math = Math;
  readonly item = input.required<CartItem>();
  readonly closed = output<void>();

  private readonly cart = inject(CartService);
  private readonly toast = inject(ToastService);
  private readonly products = inject(ProductsApiService);
  private readonly rentals = inject(RentalsApiService);
  private readonly orders = inject(OrdersApiService);

  protected readonly loading = signal(true);
  protected readonly live = signal<Live | null>(null);
  protected readonly mode = signal<'buy' | 'rent'>('buy');
  protected readonly quantity = signal(1);
  protected readonly setup = signal(false);
  protected readonly start = signal('');
  protected readonly end = signal('');
  /** الشراء أو التأجير يبدآن من الغد (يحتاجان توصيلاً). [ملحق §6.2] */
  protected readonly minStart = computed(() => {
    const from = this.live()?.product.availableFrom;
    const tomorrow = addDays(todayLocal(), 1);
    return from && from > tomorrow ? from : tomorrow;
  });

  protected readonly canBuy = computed(() => {
    const p = this.live()?.product;
    return !!p && p.offerType !== 'rent' && !!p.salePrice;
  });
  protected readonly canRentIt = computed(() => {
    const p = this.live()?.product;
    return !!p && canRent(p);
  });
  protected readonly setupFee = computed(() => this.live()?.product.setupFee ?? 0);

  /** الكمية الموجودة في السلة لنفس الخيار الجديد (غير هذا البند)، فلا يتجاوز المجموع المتاح. */
  private readonly otherInCart = computed(() => {
    const key = this.newKey();
    return this.cart.items().find((i) => i.key === key && i.key !== this.item().key)?.quantity ?? 0;
  });
  private readonly rawAvailable = computed(() => {
    const d = this.live();
    if (!d) return 0;
    if (this.mode() === 'buy') {
      // البند الحالي (إن كان شراء) محجوز من السلة لا من المخزون، فلا يُخصم من المتاح.
      return availableForSale(d.product, d.rentals, d.orders);
    }
    const s = this.start();
    const e = this.end();
    if (!s || !e || e < s) return 0;
    return availableForPeriod(d.product, d.rentals, d.orders, s, e);
  });
  protected readonly available = computed(() => Math.max(0, this.rawAvailable() - this.otherInCart()));

  private readonly newKey = computed(() => {
    const i = this.item();
    return this.mode() === 'buy' ? `buy:${i.productId}` : `rent:${i.productId}:${this.start()}:${this.end()}`;
  });

  protected readonly total = computed(() => {
    const d = this.live();
    if (!d) return 0;
    const q = this.quantity();
    if (this.mode() === 'buy') {
      return roundMoney((d.product.salePrice ?? 0) * q + (this.setup() ? setupCost(this.setupFee(), q) : 0));
    }
    const s = this.start();
    const e = this.end();
    if (!s || !e || e < s) return 0;
    return calculateRentalCost(pricingSnapshotOf(d.product), s, e, q, 0, d.product.setupFee ?? 0).total;
  });

  protected readonly problem = computed<{ key: string; params?: Record<string, unknown> } | null>(() => {
    const q = this.quantity();
    if (!Number.isInteger(q) || q < 1) return { key: 'cart.edit.badQuantity' };
    if (this.mode() === 'rent') {
      const s = this.start();
      const e = this.end();
      if (!s || !e) return { key: 'cart.edit.badDates' };
      if (e < s) return { key: 'validation.dateRange' };
      if (s < this.minStart()) return { key: 'cart.edit.tooEarly' };
      const to = this.live()?.product.availableTo;
      if (to && e > to) return { key: 'cart.edit.afterAvailable' };
    }
    if (q > this.available()) return { key: 'validation.maxQuantity', params: { max: this.available() } };
    return null;
  });

  /** هل غيّر المستخدم شيئاً عن البند الحالي؟ */
  protected readonly changed = computed(() => {
    const i = this.item();
    if (this.mode() !== i.kind || this.quantity() !== i.quantity) return true;
    if (i.kind === 'rent') return this.start() !== i.startDate || this.end() !== i.endDate;
    return this.setup() !== i.setup;
  });

  constructor() {
    effect(() => {
      const i = this.item();
      untracked(() => this.load(i));
    });
  }

  private load(i: CartItem): void {
    this.loading.set(true);
    this.mode.set(i.kind);
    this.quantity.set(i.quantity);
    this.setup.set(i.kind === 'buy' ? i.setup : false);
    this.start.set(i.kind === 'rent' ? i.startDate : addDays(todayLocal(), 1));
    this.end.set(i.kind === 'rent' ? i.endDate : addDays(todayLocal(), 3));
    this.products
      .getById(i.productId)
      .pipe(
        // الشراء/التأجير متاحان فقط لما يدعمه المنتج الآن، والمتاح يُحسب من الطلبات الحية.
        (src) =>
          forkJoin({
            product: src,
            rentals: this.rentals.getAll({ productId: i.productId }),
          }),
        catchError(() => of(null)),
      )
      .subscribe((r) => {
        if (!r) {
          this.live.set(null);
          this.loading.set(false);
          return;
        }
        this.orders
          .getAll({ companyId: r.product.companyId })
          .pipe(catchError(() => of([] as Order[])))
          .subscribe((orders) => {
            this.live.set({ product: r.product, rentals: r.rentals, orders });
            // بند شراء في منتج لم يعد يُباع (أو العكس): نبدأ بما هو متاح فعلاً.
            if (this.mode() === 'buy' && !this.canBuy() && this.canRentIt()) this.mode.set('rent');
            if (this.mode() === 'rent' && !this.canRentIt() && this.canBuy()) this.mode.set('buy');
            this.loading.set(false);
          });
      });
  }

  protected toInt(v: unknown): number {
    const n = Math.floor(Number(v));
    return Number.isFinite(n) ? n : 0;
  }

  protected save(): void {
    const d = this.live();
    if (!d || this.problem()) return;
    const p = d.product;
    const base = {
      productId: p.id,
      companyId: p.companyId,
      name: p.name,
      image: p.images[0],
      quantity: this.quantity(),
      deliveryCompanyIds: p.deliveryCompanyIds,
      setupFee: p.setupFee ?? 0,
    };
    const next: NewCartItem =
      this.mode() === 'buy'
        ? { ...base, kind: 'buy', unitPrice: p.salePrice!, setup: this.setup() && (p.setupFee ?? 0) > 0 }
        : { ...base, kind: 'rent', startDate: this.start(), endDate: this.end(), pricing: pricingSnapshotOf(p) };
    this.cart.replace(this.item().key, next);
    this.toast.success('cart.edit.saved');
    this.closed.emit();
  }
}
