import { Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { catchError, forkJoin, of } from 'rxjs';
import { EventPlan, Order, Product, Rental, User } from '../../../core/models';
import { silentContext } from '../../../core/http/http-context';
import { aiErrorKey, stripDataUrl } from '../../../core/services/ai.service';
import { AiFeaturesService } from '../../../core/services/ai-features.service';
import {
  EventsApiService,
  OrdersApiService,
  RentalsApiService,
} from '../../../core/services/api';
import { AuthService } from '../../../core/services/auth.service';
import { availableForPeriod, availableForSale } from '../../../core/services/availability.service';
import { CartService } from '../../../core/services/cart.service';
import { CatalogService } from '../../../core/services/catalog.service';
import { DeliveryService } from '../../../core/services/delivery.service';
import { DemandAlertService } from '../../../core/services/demand-alert.service';
import { calculateRentalCost, pricingSnapshotOf } from '../../../core/services/pricing.service';
import { ToastService } from '../../../core/services/toast.service';
import { addDays, todayLocal } from '../../../core/utils/date.utils';
import { deliveryQuote, JORDAN_CITIES } from '../../../core/utils/delivery.utils';
import {
  matchCity,
  PastItem,
  rebuildOrder,
  RebuildRow,
} from '../../../core/utils/repeat-event.utils';
import { VoiceFillComponent } from '../../../shared/components/voice-fill/voice-fill.component';
import { VoiceFillDirective } from '../../../shared/components/voice-fill/voice-fill.directive';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';
import { loadAndDownscale } from '../../ai/image-load';

/** مناسبة سابقة يمكن تكرارها: من فعالية في الحساب، أو طلب، أو فاتورة مرفوعة. */
interface PastEvent {
  id: string;
  title: string;
  date: string;
  guests?: number;
  city?: string;
  items: PastItem[];
}

interface Row extends RebuildRow {
  include: boolean;
}

const DONE_STATUSES = new Set(['Rejected', 'Expired', 'Cancelled']);

/**
 * «نفس المناسبة، لكن…»: للشركات التي تنظم مؤتمرات ومناسبات متكررة. يختار العميل مناسبة
 * سابقة من حسابه أو يرفع فاتورتها، ويقول ما تغيّر (عدد الحضور، المدينة، التاريخ)، فيعيد
 * النظام بناء الطلب كاملاً: نفس المنتجات إن توفرت وتوصَل للمدينة الجديدة وإلا أقرب بديل،
 * بكميات وأسعار محدّثة وفحص توفر للتاريخ الجديد، ثم «أضف الكل للسلة».
 */
@Component({
  selector: 'app-repeat-event-page',
  imports: [
    FormsModule,
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule,
    RouterLink,
    TranslatePipe,
    MoneyPipe,
    VoiceFillDirective,
    VoiceFillComponent,
  ],
  template: `
    <section class="container page">
      <h1>{{ 'repeat.title' | translate }}</h1>
      <p class="muted">{{ 'repeat.intro' | translate }}</p>

      <!-- 1) المناسبة السابقة -->
      <div class="panel">
        <h2><span class="step">1</span>{{ 'repeat.pickTitle' | translate }}</h2>
        @if (loading()) {
          <p class="muted row"><mat-spinner diameter="18" /> {{ 'repeat.loading' | translate }}</p>
        } @else {
          <div class="sources">
            @for (e of past(); track e.id) {
              <button type="button" class="source" [class.on]="selectedId() === e.id" (click)="select(e)">
                <strong>{{ e.title }}</strong>
                <span class="muted">
                  {{ e.date }} · {{ 'repeat.itemsCount' | translate: { n: e.items.length } }}
                  @if (e.guests) {
                    · {{ 'repeat.guestsCount' | translate: { n: e.guests } }}
                  }
                  @if (e.city) {
                    · {{ e.city }}
                  }
                </span>
              </button>
            } @empty {
              <p class="muted">{{ 'repeat.noPast' | translate }}</p>
            }
          </div>
        }
        <details class="invoice" [open]="!past().length">
          <summary><mat-icon>receipt_long</mat-icon>{{ 'repeat.invoiceTitle' | translate }}</summary>
          <p class="muted">{{ 'repeat.invoiceHint' | translate }}</p>
          <div class="row wrap">
            <button mat-stroked-button type="button" (click)="file.click()">
              <mat-icon>upload_file</mat-icon>{{ 'repeat.upload' | translate }}
            </button>
            <input #file type="file" accept="image/*" hidden (change)="pickInvoice($event)" />
            @if (invoiceImage()) {
              <img class="thumb" [src]="invoiceImage()" alt="" />
            }
          </div>
          <textarea
            rows="4"
            [placeholder]="'repeat.invoicePaste' | translate"
            [ngModel]="invoiceText()"
            (ngModelChange)="invoiceText.set($event)"
            [attr.aria-label]="'repeat.invoicePaste' | translate"
          ></textarea>
          <button
            mat-flat-button
            type="button"
            (click)="readInvoice()"
            [disabled]="reading() || (!invoiceImage() && !invoiceText().trim())"
          >
            @if (reading()) {
              <mat-spinner diameter="18" />
            } @else {
              <mat-icon>document_scanner</mat-icon>
            }
            {{ 'repeat.readInvoice' | translate }}
          </button>
        </details>
      </div>

      <!-- 2) ما الذي تغيّر -->
      @if (selected(); as s) {
        <form class="panel" appVoiceFill (ngSubmit)="rebuild()">
          <h2><span class="step">2</span>{{ 'repeat.changeTitle' | translate }}</h2>
          <app-voice-fill [hint]="'repeat.voiceHint' | translate" />
          <label class="wide">
            {{ 'repeat.instruction' | translate }}
            <span class="row">
              <input
                name="instruction"
                [placeholder]="'repeat.instructionPh' | translate"
                [ngModel]="instruction()"
                (ngModelChange)="instruction.set($event)"
              />
              <button mat-stroked-button type="button" (click)="understand()" [disabled]="parsing() || !instruction().trim()">
                @if (parsing()) {
                  <mat-spinner diameter="16" />
                } @else {
                  <mat-icon>auto_awesome</mat-icon>
                }
                {{ 'repeat.understand' | translate }}
              </button>
            </span>
          </label>
          <div class="grid">
            <label>
              {{ 'repeat.oldGuests' | translate }}
              <input type="number" min="1" name="oldGuests" required [ngModel]="oldGuests() || null" (ngModelChange)="oldGuests.set(+$event || 0); guestsEstimated.set(false)" />
              @if (guestsEstimated()) {
                <small class="estimate">{{ 'repeat.guestsEstimated' | translate }}</small>
              }
            </label>
            <label>
              {{ 'repeat.newGuests' | translate }}
              <input type="number" min="1" name="newGuests" required [ngModel]="newGuests()" (ngModelChange)="newGuests.set(+$event || 0)" />
            </label>
            <label>
              {{ 'repeat.city' | translate }}
              <select name="city" [ngModel]="city()" (ngModelChange)="city.set($event)" required>
                @for (c of cities; track c) {
                  <option [value]="c">{{ c }}</option>
                }
              </select>
            </label>
            <label>
              {{ 'repeat.start' | translate }}
              <input type="date" name="start" [min]="minDate" [ngModel]="start()" (ngModelChange)="setStart($event)" required />
            </label>
            @if (hasRentals()) {
              <label>
                {{ 'repeat.end' | translate }}
                <input type="date" name="end" [min]="start()" [ngModel]="end()" (ngModelChange)="end.set($event)" required />
              </label>
            }
          </div>
          <button mat-flat-button type="submit" [disabled]="building() || !oldGuests() || !newGuests() || !city() || !start()">
            @if (building()) {
              <mat-spinner diameter="18" />
            } @else {
              <mat-icon>autorenew</mat-icon>
            }
            {{ 'repeat.rebuild' | translate: { n: s.items.length } }}
          </button>
        </form>
      }

      <!-- 3) الطلب الجديد -->
      @if (rows().length) {
        <div class="panel">
          <h2><span class="step">3</span>{{ 'repeat.resultTitle' | translate }}</h2>
          <p class="muted">{{ 'repeat.resultSummary' | translate: summary() }}</p>
          <ul class="rows">
            @for (r of rows(); track $index) {
              <li [class.off]="!r.include || !r.product">
                <input
                  type="checkbox"
                  [checked]="r.include"
                  [disabled]="!r.product"
                  (change)="toggle($index)"
                  [attr.aria-label]="r.product?.name ?? r.source.name"
                />
                <div class="info">
                  <strong>
                    @if (r.product) {
                      <a [routerLink]="['/products', r.product.id]">{{ r.product.name }}</a>
                    } @else {
                      {{ r.source.name }}
                    }
                  </strong>
                  <span class="muted small">
                    {{ 'repeat.was' | translate: { name: r.source.name, n: r.source.quantity } }}
                    · {{ (r.kind === 'rent' ? 'offer.rent' : 'offer.sale') | translate }}
                  </span>
                  <span class="chip" [class]="r.status">{{ 'repeat.status.' + r.status | translate: { n: r.available } }}</span>
                </div>
                @if (r.product) {
                  <label class="qty">
                    <span class="sr-only">{{ 'ai.assistant.quantity' | translate }}</span>
                    <input type="number" min="1" [max]="r.available" [value]="r.quantity" (change)="setQty($index, $any($event.target).value)" />
                  </label>
                  <span class="price">{{ lineTotal(r) | money }}</span>
                }
              </li>
            }
          </ul>
          <p class="total">{{ 'repeat.estimate' | translate }}: <strong>{{ total() | money }}</strong></p>
          @if (missingCount()) {
            <p class="muted small">{{ 'repeat.missingNote' | translate: { n: missingCount() } }}</p>
          }
          <div class="row wrap">
            <button mat-flat-button type="button" (click)="addAll()" [disabled]="!includedCount()">
              <mat-icon>add_shopping_cart</mat-icon>{{ 'repeat.addAll' | translate: { n: includedCount() } }}
            </button>
            @if (missingCount()) {
              <a mat-stroked-button routerLink="/me/rfqs/new">
                <mat-icon>request_quote</mat-icon>{{ 'repeat.rfq' | translate }}
              </a>
            }
          </div>
        </div>
      }
    </section>
  `,
  styles: `
    .muted {
      color: var(--muted);
    }
    .small {
      font-size: var(--fs-sm, 0.875rem);
    }
    .panel {
      display: grid;
      gap: var(--space-3);
      margin-block-start: var(--space-4);
      padding: var(--space-4);
      border: 1px solid var(--border);
      border-radius: var(--radius, 12px);
      background: var(--surface);
    }
    h2 {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      margin: 0;
      font-size: 1.15rem;
    }
    .step {
      display: grid;
      place-items: center;
      width: 26px;
      height: 26px;
      border-radius: 50%;
      background: var(--primary);
      color: var(--on-primary, #fff);
      font-size: 0.9rem;
    }
    .row {
      display: flex;
      align-items: center;
      gap: var(--space-2);
    }
    .wrap {
      flex-wrap: wrap;
    }
    .sources {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
      gap: var(--space-2);
    }
    .source {
      display: grid;
      gap: 4px;
      padding: var(--space-3);
      text-align: start;
      border: 1px solid var(--border);
      border-radius: 10px;
      background: var(--bg);
      color: var(--text);
      cursor: pointer;
      font: inherit;
    }
    .source.on {
      border-color: var(--primary);
      box-shadow: 0 0 0 2px var(--primary-soft);
    }
    .invoice summary {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      cursor: pointer;
      font-weight: 600;
    }
    .invoice {
      display: grid;
      gap: var(--space-2);
    }
    .invoice[open] > * + * {
      margin-block-start: var(--space-2);
    }
    .thumb {
      max-height: 80px;
      border-radius: 6px;
    }
    textarea,
    input,
    select {
      width: 100%;
      padding: 8px 10px;
      border: 1px solid var(--border);
      border-radius: 8px;
      background: var(--bg);
      color: var(--text);
      font: inherit;
      box-sizing: border-box;
    }
    label {
      display: grid;
      gap: 4px;
      font-size: var(--fs-sm, 0.875rem);
      color: var(--muted);
    }
    .wide .row input {
      flex: 1;
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
      gap: var(--space-3);
    }
    form > button {
      justify-self: start;
    }
    .rows {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: var(--space-2);
    }
    .rows li {
      display: grid;
      grid-template-columns: auto 1fr auto auto;
      align-items: center;
      gap: var(--space-3);
      padding: var(--space-2) 0;
      border-block-end: 1px solid var(--border);
    }
    .rows li.off {
      opacity: 0.6;
    }
    .info {
      display: grid;
      gap: 2px;
    }
    .info a {
      color: var(--text);
    }
    .chip {
      justify-self: start;
      padding: 1px 8px;
      border-radius: 999px;
      font-size: var(--fs-xs, 0.75rem);
      background: var(--success-soft, #e7f6ec);
      color: var(--success, #1b7f3b);
    }
    .chip.replaced {
      background: var(--primary-soft);
      color: var(--primary);
    }
    .chip.short {
      background: var(--warning-soft, #fff4dc);
      color: var(--warning-strong, #8a5a00);
    }
    .chip.missing {
      background: var(--danger-soft);
      color: var(--danger);
    }
    .qty input {
      width: 80px;
    }
    .estimate {
      color: var(--warning-strong, #8a5a00);
    }
    .total {
      margin: 0;
      font-size: 1.1rem;
    }
    .sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip: rect(0 0 0 0);
    }
    @media (max-width: 600px) {
      .rows li {
        grid-template-columns: auto 1fr;
      }
    }
  `,
})
export class RepeatEventPage implements OnInit {
  /** من الرابط ?q= (مثلاً من مساعد الدردشة). */
  readonly q = input<string>('');

  private readonly auth = inject(AuthService);
  private readonly ordersApi = inject(OrdersApiService);
  private readonly rentalsApi = inject(RentalsApiService);
  private readonly eventsApi = inject(EventsApiService);
  private readonly catalogService = inject(CatalogService);
  private readonly delivery = inject(DeliveryService);
  private readonly features = inject(AiFeaturesService);
  private readonly cart = inject(CartService);
  private readonly demand = inject(DemandAlertService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly translate = inject(TranslateService);

  protected readonly cities = JORDAN_CITIES;
  protected readonly minDate = addDays(todayLocal(), 1);

  protected readonly loading = signal(true);
  protected readonly past = signal<PastEvent[]>([]);
  protected readonly selectedId = signal<string | null>(null);
  protected readonly selected = computed(
    () => this.past().find((e) => e.id === this.selectedId()) ?? this.invoiceEvent(),
  );
  private readonly invoiceEvent = signal<PastEvent | null>(null);
  protected readonly hasRentals = computed(() => !!this.selected()?.items.some((i) => i.kind === 'rent'));

  protected readonly invoiceImage = signal<string | null>(null);
  protected readonly invoiceText = signal('');
  protected readonly reading = signal(false);

  protected readonly instruction = signal('');
  protected readonly parsing = signal(false);
  protected readonly oldGuests = signal(0);
  /** العدد السابق غير مسجّل: قدّرناه من عدد الكراسي. */
  protected readonly guestsEstimated = signal(false);
  protected readonly newGuests = signal(0);
  protected readonly city = signal('');
  protected readonly start = signal(addDays(todayLocal(), 14));
  protected readonly end = signal(addDays(todayLocal(), 14));

  protected readonly building = signal(false);
  protected readonly rows = signal<Row[]>([]);
  private products: Product[] = [];
  private companies: User[] = [];
  private rentals: Rental[] = [];
  private orders: Order[] = [];

  protected readonly includedCount = computed(() => this.rows().filter((r) => r.include && r.product).length);
  protected readonly missingCount = computed(() => this.rows().filter((r) => r.status === 'missing').length);
  protected readonly total = computed(() =>
    this.rows()
      .filter((r) => r.include && r.product)
      .reduce((s, r) => s + this.lineTotal(r), 0),
  );
  protected readonly summary = computed(() => {
    const c = (s: string) => this.rows().filter((r) => r.status === s).length;
    return { same: c('same'), replaced: c('replaced'), short: c('short'), missing: c('missing') };
  });

  ngOnInit(): void {
    const user = this.auth.currentUser();
    if (!user) return;
    if (this.q()) this.instruction.set(this.q());
    const ctx = { context: silentContext() };
    forkJoin({
      orders: this.ordersApi.getAll({ customerId: user.id }, ctx).pipe(catchError(() => of([] as Order[]))),
      rentals: this.rentalsApi.getAll({ customerId: user.id }, ctx).pipe(catchError(() => of([] as Rental[]))),
      events: this.eventsApi.getAll({ customerId: user.id }, ctx).pipe(catchError(() => of([] as EventPlan[]))),
      products: this.catalogService.products().pipe(catchError(() => of({ items: [] as Product[] }))),
    }).subscribe(({ orders, rentals, events, products }) => {
      this.products = products.items;
      this.past.set(pastEvents(orders, rentals, events, new Map(products.items.map((p) => [p.id, p.name]))));
      this.loading.set(false);
      if (this.past().length === 1) this.select(this.past()[0]);
    });
  }

  protected select(e: PastEvent): void {
    this.selectedId.set(e.id);
    this.rows.set([]);
    const estimate = e.guests ? 0 : estimateGuests(e.items);
    this.oldGuests.set(e.guests ?? estimate);
    this.guestsEstimated.set(!e.guests && estimate > 0);
    if (!this.newGuests()) this.newGuests.set(e.guests ?? 0);
    if (!this.city() && e.city) this.city.set(matchCity(e.city, JORDAN_CITIES) ?? '');
    if (this.instruction().trim()) this.understand();
  }

  protected setStart(v: string): void {
    this.start.set(v);
    if (this.end() < v) this.end.set(v);
  }

  protected async pickInvoice(ev: Event): Promise<void> {
    const file = (ev.target as HTMLInputElement).files?.[0];
    if (!file) return;
    try {
      this.invoiceImage.set(await loadAndDownscale(file, 1400));
    } catch {
      this.toast.error('repeat.badImage');
    }
  }

  protected readInvoice(): void {
    this.reading.set(true);
    const img = this.invoiceImage();
    this.features.invoiceItems(img ? [stripDataUrl(img)] : [], this.invoiceText()).subscribe({
      next: (inv) => {
        this.reading.set(false);
        if (!inv.items.length) {
          this.toast.error('repeat.invoiceEmpty');
          return;
        }
        const e: PastEvent = {
          id: 'invoice',
          title: inv.title ?? this.label('repeat.invoiceEvent'),
          date: todayLocal(),
          ...(inv.guests ? { guests: inv.guests } : {}),
          ...(inv.city ? { city: inv.city } : {}),
          items: inv.items.map((i) => ({
            name: i.name,
            quantity: i.quantity,
            kind: i.kind,
            ...(i.unitPrice ? { oldUnitPrice: i.unitPrice } : {}),
          })),
        };
        this.invoiceEvent.set(e);
        this.selectedId.set(null);
        this.select(e);
        this.selectedId.set('invoice');
      },
      error: (err: unknown) => {
        this.reading.set(false);
        this.toast.error(aiErrorKey(err));
      },
    });
  }

  /** «نفس المؤتمر لكن لـ 300 شخص في عمّان بعد شهر» → الحقول. */
  protected understand(): void {
    const text = this.instruction().trim();
    if (!text) return;
    this.parsing.set(true);
    this.features
      .formFill(text, [
        { kind: 'number', label: 'New number of attendees/guests', min: 1 },
        {
          kind: 'select',
          label: 'City in Jordan',
          options: JORDAN_CITIES.map((c) => ({ value: c, label: c })),
        },
        { kind: 'date', label: 'Event (start) date' },
        { kind: 'number', label: 'Number of event days', min: 1 },
      ])
      .subscribe({
        next: (v) => {
          this.parsing.set(false);
          if (typeof v['f0'] === 'number') this.newGuests.set(v['f0']);
          const city = typeof v['f1'] === 'string' ? v['f1'] : matchCity(text, JORDAN_CITIES);
          if (city) this.city.set(city);
          if (typeof v['f2'] === 'string' && v['f2'] >= this.minDate) this.setStart(v['f2']);
          if (typeof v['f3'] === 'number' && v['f3'] >= 1) this.end.set(addDays(this.start(), v['f3'] - 1));
          this.toast.success('repeat.understood');
        },
        error: (err: unknown) => {
          this.parsing.set(false);
          const city = matchCity(text, JORDAN_CITIES);
          if (city) this.city.set(city);
          const n = text.match(/\d{2,5}/)?.[0];
          if (n) this.newGuests.set(+n);
          this.toast.error(aiErrorKey(err));
        },
      });
  }

  protected rebuild(): void {
    const e = this.selected();
    if (!e) return;
    this.building.set(true);
    const ctx = { context: silentContext() };
    forkJoin({
      companies: this.companies.length ? of(this.companies) : this.delivery.companies().pipe(catchError(() => of([] as User[]))),
      // بلا catchError: فشل الحجوزات أو الطلبات لا يُعامل كـ«لا حجوزات» فتُحسب كميات غير متوفرة.
      rentals: this.rentalsApi.getAll(undefined, ctx),
      orders: this.ordersApi.getAll(undefined, ctx),
    }).subscribe({
      error: () => {
        this.building.set(false);
        this.toast.error('ai.assistant.availabilityFailed');
      },
      next: ({ companies, rentals, orders }) => {
      this.companies = companies;
      this.rentals = rentals;
      this.orders = orders;
      const start = this.start();
      const end = this.hasRentals() ? this.end() : start;
      const city = this.city();
      const rows = rebuildOrder(
        e.items,
        this.oldGuests(),
        this.newGuests(),
        this.products,
        (p, kind) =>
          kind === 'rent'
            ? availableForPeriod(p, this.rentals.filter((r) => r.productId === p.id), this.orders, start, end)
            : availableForSale(p, this.rentals.filter((r) => r.productId === p.id), this.orders),
        (p) => !!deliveryQuote(this.companies, p.deliveryCompanyIds, city),
      ).map((r) => ({ ...r, include: !!r.product && r.quantity > 0 }));
      this.rows.set(rows);
      this.building.set(false);
      // ما لم يتوفر: يصل للأدمن ولفرص السوق، دون أن نقول للعميل «غير موجود».
      const gaps = rows.filter((r) => r.status === 'missing' || r.status === 'short');
      if (gaps.length) {
        this.demand.report({
          query: `${e.title} → ${this.newGuests()} / ${city}`,
          missing: gaps.map((r) => r.source.name),
          kind: gaps.some((r) => r.status === 'missing') ? 'missing' : 'shortage',
          quantity: Math.max(...gaps.map((r) => r.wanted)),
          source: 'repeat',
          city,
        });
      }
      },
    });
  }

  protected toggle(i: number): void {
    this.rows.update((rows) => rows.map((r, j) => (j === i ? { ...r, include: !r.include } : r)));
  }

  protected setQty(i: number, value: string): void {
    const n = Math.max(1, Math.floor(Number(value) || 1));
    this.rows.update((rows) =>
      rows.map((r, j) => (j === i ? { ...r, quantity: Math.min(n, r.available || n) } : r)),
    );
  }

  protected lineTotal(r: RebuildRow): number {
    const p = r.product;
    if (!p || !r.quantity) return 0;
    if (r.kind === 'buy') return (p.salePrice ?? 0) * r.quantity;
    return calculateRentalCost(pricingSnapshotOf(p), this.start(), this.end(), r.quantity).rentalCost;
  }

  protected addAll(): void {
    let added = 0;
    for (const r of this.rows()) {
      const p = r.product;
      if (!r.include || !p || r.quantity < 1) continue;
      const base = {
        productId: p.id,
        companyId: p.companyId,
        name: p.name,
        image: p.images[0],
        quantity: r.quantity,
        deliveryCompanyIds: p.deliveryCompanyIds,
        setupFee: p.setupFee ?? 0,
      };
      this.cart.add(
        r.kind === 'rent'
          ? { ...base, kind: 'rent', startDate: this.start(), endDate: this.end(), pricing: pricingSnapshotOf(p) }
          : { ...base, kind: 'buy', unitPrice: p.salePrice!, setup: false },
      );
      added++;
    }
    this.toast.success('repeat.added', { n: added });
    void this.router.navigateByUrl('/cart');
  }

  private label(key: string): string {
    return this.translate.instant(key) as string;
  }
}

/** عدد الحضور السابق غير مسجّل: أكبر عدد كراسي في الطلب تقدير معقول (كرسي لكل شخص). */
export function estimateGuests(items: PastItem[]): number {
  return Math.max(0, ...items.filter((i) => /(كرسي|كراسي|chair)/i.test(i.name)).map((i) => i.quantity));
}

/** طلبات الحساب كمناسبات سابقة: المرتبطة بفعالية تُجمع تحتها، والباقي حسب الطلب أو تاريخ الإيجار. */
export function pastEvents(
  orders: Order[],
  rentals: Rental[],
  events: EventPlan[],
  names: Map<string, string>,
): PastEvent[] {
  const ok = <T extends { status: string }>(list: T[]) => list.filter((r) => !DONE_STATUSES.has(r.status));
  const liveOrders = ok(orders);
  const liveRentals = ok(rentals);
  const orderItems = (o: Order): PastItem[] =>
    o.items.map((i) => ({ productId: i.productId, name: i.name, quantity: i.quantity, kind: 'buy', oldUnitPrice: i.unitPrice }));
  const rentalItem = (r: Rental): PastItem => ({
    productId: r.productId,
    name: names.get(r.productId) ?? r.productId,
    quantity: r.quantity,
    kind: 'rent',
  });
  const out: PastEvent[] = [];
  for (const e of events) {
    const items = [
      ...liveOrders.filter((o) => o.eventId === e.id).flatMap(orderItems),
      ...liveRentals.filter((r) => r.eventId === e.id).map(rentalItem),
    ];
    if (items.length) {
      out.push({ id: `event:${e.id}`, title: e.name, date: e.date, guests: e.attendees, city: e.location, items });
    }
  }
  for (const o of liveOrders.filter((x) => !x.eventId)) {
    out.push({ id: `order:${o.id}`, title: `#${o.id} · ${o.items.map((i) => i.name).slice(0, 2).join('، ')}`, date: o.createdAt.slice(0, 10), city: o.deliveryCity, items: orderItems(o) });
  }
  const byStart = new Map<string, Rental[]>();
  for (const r of liveRentals.filter((x) => !x.eventId)) byStart.set(r.startDate, [...(byStart.get(r.startDate) ?? []), r]);
  for (const [start, list] of byStart) {
    out.push({
      id: `rent:${start}`,
      title: list.map((r) => names.get(r.productId) ?? r.productId).slice(0, 3).join('، '),
      date: start,
      city: list[0].deliveryCity,
      items: list.map(rentalItem),
    });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}
