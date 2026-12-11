import { Component, DestroyRef, inject, input, output, signal } from '@angular/core';
import { VoiceFillDirective } from '../voice-fill/voice-fill.directive';
import { VoiceFillComponent } from '../voice-fill/voice-fill.component';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { TranslatePipe } from '@ngx-translate/core';
import { forkJoin, of, Subscription } from 'rxjs';
import {
  BookingsApiService,
  OrdersApiService,
  RentalsApiService,
} from '../../../core/services/api';
import { AuthService } from '../../../core/services/auth.service';
import { CatalogService } from '../../../core/services/catalog.service';
import {
  advisePrice,
  PricingAdvice,
  PricingObservation,
} from '../../../core/utils/ai-pricing.utils';
import { addDays, daysInclusive, localDayOf, todayLocal } from '../../../core/utils/date.utils';
import { calculateRentalCost, dailyRateOf } from '../../../core/services/pricing.service';
import {
  PriceSearchError,
  PriceSearchService,
  WebPriceReport,
} from '../../../core/services/price-search.service';
import { holdsCapacity } from '../../../core/utils/status.utils';
import { MoneyPipe } from '../../pipes/money.pipe';
import { AiOwnerService } from '../../../core/services/ai-owner.service';
import { aiErrorKey } from '../../../core/services/ai.service';
import { effectiveRentalEnd } from '../../../core/services/availability.service';

@Component({
  selector: 'app-pricing-advisor',
  imports: [VoiceFillDirective, VoiceFillComponent, FormsModule, MatButtonModule, TranslatePipe, MoneyPipe],
  template: `<section appVoiceFill class="advisor">
    <app-voice-fill />
    <h3>{{ 'ai.pricing.title' | translate }}</h3>
    <p>{{ 'ai.pricing.hint' | translate }}</p>
    @if (kind() === 'product') {
      <label
        >{{ 'listing.offerType' | translate }}
        <select [(ngModel)]="mode" [ngModelOptions]="{ standalone: true }" [disabled]="busy()">
          <option value="rent">{{ 'offer.rent' | translate }}</option>
          <option value="sale">{{ 'offer.sale' | translate }}</option>
        </select></label
      >
    }
    @if (kind() === 'product' && mode === 'rent') {
      <label
        >{{ 'ai.pricing.rentalDays' | translate
        }}<input
          type="number"
          min="1"
          max="365"
          step="1"
          [(ngModel)]="rentalDays"
          [ngModelOptions]="{ standalone: true }"
          [disabled]="busy()"
      /></label>
    }
    <div class="actions">
      <button
        mat-stroked-button
        type="button"
        (click)="analyze()"
        [disabled]="busy() || !categoryId() || !validDuration()"
      >
        {{ 'ai.pricing.analyze' | translate }}
      </button>
      @if (busy()) {
        <span role="status">{{ 'ai.thinking' | translate }}</span><button
          mat-button
          type="button"
          (click)="cancel()"
        >
          {{ 'ai.cancel' | translate }}
        </button>
      }
    </div>
    @if (error()) {
      <p class="error" role="alert">{{ error()! | translate }}</p>
    }
    @if (kind() === 'product') {
      <div class="web">
        <p class="small">
          {{
            (error() === 'ai.pricing.noData' ? 'priceSearch.noLocalData' : 'priceSearch.hint')
              | translate
          }}
        </p>
        <div class="actions">
          <button
            mat-stroked-button
            type="button"
            (click)="searchWeb()"
            [disabled]="webBusy() || name().trim().length < 2"
          >
            {{ 'priceSearch.button' | translate }}
          </button>
          @if (webBusy()) {
            <span role="status">{{ 'priceSearch.searching' | translate }}</span>
          }
        </div>
        @if (webError()) {
          <p class="error" role="alert">{{ 'priceSearch.errors.' + webError() | translate }}</p>
        }
        @if (web(); as w) {
          @if (w.summary; as s) {
            <dl>
              <dt>{{ 'priceSearch.found' | translate: { n: s.count } }}</dt>
              <dd>{{ s.low | money }} — {{ s.high | money }}</dd>
              <dt>{{ 'priceSearch.suggested' | translate }}</dt>
              <dd>
                <strong>{{ s.median | money }}</strong>
              </dd>
            </dl>
            <p class="small">{{ 'priceSearch.disclaimer' | translate }}</p>
            <div class="actions">
              <button
                mat-flat-button
                type="button"
                (click)="apply.emit({ mode: webMode, price: s.median })"
              >
                {{ 'ai.pricing.apply' | translate }}
              </button>
            </div>
          } @else {
            <p class="small">{{ 'priceSearch.notEnough' | translate }}</p>
          }
          @if (w.sources.length) {
            <ul class="sources">
              @for (src of w.sources; track src.url) {
                <li>
                  <a [href]="src.url" target="_blank" rel="noopener noreferrer nofollow">{{
                    src.title
                  }}</a>
                  · {{ src.prices.join('، ') }} JOD
                </li>
              }
            </ul>
          }
        }
      </div>
    }
    @if (result(); as r) {
      <dl>
        <dt>{{ 'ai.pricing.market' | translate: { n: r.sampleCount } }}</dt>
        <dd>
          @if (r.sampleCount) {
            {{ r.low | money }} — {{ r.high | money }}
          } @else {
            {{ 'ai.pricing.insufficient' | translate }}
          }
        </dd>
        <dt>{{ 'ai.pricing.history' | translate }}</dt>
        <dd>{{ r.historyCount }}</dd>
        <dt>{{ 'ai.pricing.recent' | translate }}</dt>
        <dd>{{ r.recentUnits }} / {{ r.previousUnits }}</dd>
        <dt>{{ 'ai.pricing.seasonal' | translate }}</dt>
        <dd>
          {{
            (r.seasonal === null ? 'ai.pricing.insufficient' : 'ai.pricing.observed') | translate
          }}
        </dd>
        <dt>{{ 'ai.pricing.suggestion' | translate }}</dt>
        <dd>
          <strong>{{ r.suggested | money }}</strong>
        </dd>
      </dl>
      @if (kind() === 'product' && mode === 'rent') {
        <p>
          {{ 'ai.pricing.durationHistory' | translate }}:
          {{
            r.averageRentalDays === null
              ? ('ai.pricing.insufficient' | translate)
              : r.averageRentalDays.toFixed(1)
          }}
        </p>
        <p>
          {{ 'ai.pricing.periodEstimate' | translate: { days: rentalDays } }}:
          {{ periodCost(r.suggested) | money }}
        </p>
      }
      <p class="small">{{ 'ai.pricing.estimate' | translate }}</p>
      <div class="actions">
        <button
          mat-flat-button
          type="button"
          [disabled]="busy() || !sameContext()"
          (click)="
            apply.emit({ mode: kind() === 'service' ? 'service' : mode, price: r.suggested })
          "
        >
          {{ 'ai.pricing.apply' | translate }}</button><button
          mat-button
          type="button"
          [disabled]="busy()"
          (click)="explain()"
        >
          {{ 'ai.pricing.explain' | translate }}
        </button>
      </div>
      <ul>
        @for (reason of reasons(); track reason) {
          <li>{{ 'ai.pricing.reason.' + reason | translate }}</li>
        }
      </ul>
    }
  </section>`,
  styles: `
    .advisor {
      padding: var(--space-4);
      background: var(--surface-subtle);
      border-radius: var(--radius);
      margin-block: var(--space-3);
    }
    .actions {
      display: flex;
      gap: var(--space-2);
      align-items: center;
      flex-wrap: wrap;
      margin-block: var(--space-2);
    }
    select {
      padding: var(--space-2);
      background: var(--surface);
      color: var(--text);
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      font: inherit;
    }
    dl {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: var(--space-2);
    }
    dd {
      margin: 0;
    }
    .small {
      font-size: var(--fs-sm);
      color: var(--muted);
    }
    .error {
      color: var(--danger);
    }
    .web {
      margin-block-start: var(--space-3);
      padding-block-start: var(--space-3);
      border-block-start: 1px solid var(--border);
    }
    .sources {
      margin: var(--space-2) 0 0;
      padding-inline-start: var(--space-4);
      font-size: var(--fs-sm);
    }
    .sources a {
      overflow-wrap: anywhere;
    }
  `,
})
export class PricingAdvisorComponent {
  private readonly catalog = inject(CatalogService);
  private readonly auth = inject(AuthService);
  private readonly orders = inject(OrdersApiService);
  private readonly rentals = inject(RentalsApiService);
  private readonly bookings = inject(BookingsApiService);
  private readonly ai = inject(AiOwnerService);
  private readonly priceSearch = inject(PriceSearchService);
  /** اسم المنتج للبحث عن أسعاره في الويب. */
  readonly name = input('');
  protected readonly webBusy = signal(false);
  protected readonly web = signal<WebPriceReport | null>(null);
  protected readonly webError = signal<PriceSearchError | null>(null);
  protected webMode: 'sale' | 'rent' = 'rent';
  private webRun?: Subscription;

  /** يبحث عن أسعار المنتج في الأردن عبر الويب. الاقتراح هو الوسيط ويطبَّق بضغط المالك فقط. */
  protected searchWeb(): void {
    const name = this.name().trim();
    if (name.length < 2 || this.webBusy()) return;
    this.webMode = this.mode;
    this.web.set(null);
    this.webError.set(null);
    this.webBusy.set(true);
    this.webRun?.unsubscribe();
    this.webRun = this.priceSearch.search(name, this.webMode).subscribe({
      next: (report) => {
        this.web.set(report);
        this.webBusy.set(false);
      },
      error: (code: PriceSearchError) => {
        this.webError.set(code);
        this.webBusy.set(false);
      },
    });
  }
  readonly kind = input<'product' | 'service'>('product');
  readonly itemId = input<string>();
  readonly categoryId = input('');
  readonly serviceType = input<'service' | 'venue' | 'catering'>('service');
  readonly pricingModel = input('perBooking');
  readonly salePrice = input<number | null>(null);
  readonly dailyPrice = input<number | null>(null);
  readonly weeklyPrice = input<number | null>(null);
  readonly basePrice = input<number | null>(null);
  readonly stock = input(0);
  readonly apply = output<{ mode: 'sale' | 'rent' | 'service'; price: number }>();
  protected mode: 'sale' | 'rent' = 'rent';
  protected rentalDays = 1;
  protected validDuration(): boolean {
    return (
      this.kind() !== 'product' ||
      this.mode !== 'rent' ||
      (Number.isInteger(this.rentalDays) && this.rentalDays >= 1 && this.rentalDays <= 365)
    );
  }
  protected periodCost(dailyPrice: number): number {
    if (!this.validDuration()) return 0;
    const start = todayLocal();
    return calculateRentalCost(
      {
        dailyPrice,
        weeklyPrice: this.weeklyPrice() ?? dailyPrice * 7,
        deposit: 0,
      },
      start,
      addDays(start, this.rentalDays - 1),
      1,
    ).rentalCost;
  }
  protected readonly busy = signal(false);
  protected readonly result = signal<PricingAdvice | null>(null);
  protected readonly reasons = signal<string[]>([]);
  protected readonly error = signal<string | null>(null);
  private running?: Subscription;
  private context = '';
  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.running?.unsubscribe();
      this.webRun?.unsubscribe();
    });
  }
  private key(): string {
    return [
      this.kind(),
      this.itemId(),
      this.categoryId(),
      this.pricingModel(),
      this.serviceType(),
      this.mode,
      this.rentalDays,
      this.weeklyPrice(),
    ].join('|');
  }
  protected sameContext(): boolean {
    return this.context === this.key();
  }
  protected analyze(): void {
    const me = this.auth.currentUser();
    if (!me || this.busy() || !this.categoryId() || !this.validDuration()) return;
    this.context = this.key();
    this.result.set(null);
    this.reasons.set([]);
    this.error.set(null);
    this.busy.set(true);
    const product = this.kind() === 'product';
    this.running = forkJoin({
      products: product ? this.catalog.products() : of(null),
      services: !product ? this.catalog.services(this.serviceType()) : of(null),
      orders: product ? this.orders.getAll({ companyId: me.id }) : of([]),
      rentals: product ? this.rentals.getAll({ companyId: me.id }) : of([]),
      bookings: !product ? this.bookings.getAll({ providerId: me.id }) : of([]),
    }).subscribe({
      next: (c) => {
        if (!this.sameContext()) {
          this.busy.set(false);
          return;
        }
        const history: PricingObservation[] = [];
        const accepted = new Set([
          'Confirmed',
          'Delivered',
          'EarlyReturnRequested',
          'Returned',
          'Completed',
        ]);
        const knownIds = new Set(
          product
            ? c
                .products!.items.filter(
                  (x) => x.categoryId === this.categoryId() && x.companyId === me.id,
                )
                .map((x) => x.id)
            : c
                .services!.items.filter(
                  (x) =>
                    x.categoryId === this.categoryId() &&
                    x.providerId === me.id &&
                    x.pricingModel === this.pricingModel(),
                )
                .map((x) => x.id),
        );
        const matches = (id: string) => (this.itemId() ? id === this.itemId() : knownIds.has(id));
        if (product && this.mode === 'sale')
          for (const o of c.orders.filter((o) => accepted.has(o.status) && !!o.paidAt))
            for (const i of o.items.filter((i) => matches(i.productId)))
              history.push({ date: localDayOf(o.createdAt), units: i.quantity });
        if (product && this.mode === 'rent')
          for (const r of c.rentals.filter((r) => matches(r.productId) && accepted.has(r.status)))
            history.push({
              date: r.startDate,
              units: r.quantity,
              durationDays: daysInclusive(r.startDate, r.endDate),
            });
        if (!product)
          for (const b of c.bookings.filter((b) => matches(b.serviceId) && accepted.has(b.status)))
            history.push({ date: b.date, units: 1 });
        let occupancy: number | null = null;
        if (product && this.mode === 'rent' && this.itemId() && this.stock() > 0) {
          const today = todayLocal();
          let used = 0;
          for (const r of c.rentals.filter(
            (r) => r.productId === this.itemId() && holdsCapacity(r),
          )) {
            if (r.startDate <= today && effectiveRentalEnd(r, today) >= today) used += r.quantity;
          }
          occupancy = used / this.stock();
        }
        const prices = product
          ? c
              .products!.items.filter(
                (p) =>
                  p.id !== this.itemId() &&
                  p.categoryId === this.categoryId() &&
                  (this.mode === 'sale' ? p.offerType !== 'rent' : p.offerType !== 'sale'),
              )
              .map((p) => (this.mode === 'sale' ? (p.salePrice ?? 0) : dailyRateOf(p)))
          : c
              .services!.items.filter(
                (s) =>
                  s.id !== this.itemId() &&
                  s.categoryId === this.categoryId() &&
                  s.pricingModel === this.pricingModel(),
              )
              .map((s) => s.basePrice);
        this.result.set(
          advisePrice(
            prices,
            (product
              ? this.mode === 'sale'
                ? this.salePrice()
                : this.dailyPrice()
              : this.basePrice()) ?? 0,
            history,
            occupancy,
            todayLocal(),
            product && this.mode === 'rent' ? this.rentalDays : undefined,
          ),
        );
        if (!this.result()) this.error.set('ai.pricing.noData');
        this.busy.set(false);
      },
      error: () => {
        this.error.set('ai.errors.failed');
        this.busy.set(false);
      },
    });
  }
  protected explain(): void {
    const r = this.result();
    if (!r || this.busy() || !this.sameContext()) return;
    this.busy.set(true);
    this.running = this.ai.pricingReasons(r).subscribe({
      next: (reasons) => {
        this.reasons.set(reasons);
        this.busy.set(false);
      },
      error: (e) => {
        this.error.set(aiErrorKey(e));
        this.busy.set(false);
      },
    });
  }
  protected cancel(): void {
    this.running?.unsubscribe();
    this.busy.set(false);
  }
}
