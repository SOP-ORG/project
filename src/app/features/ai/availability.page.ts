import { AiToolWorkspaceComponent } from './ai-tool-workspace.component';
import { Component, computed, DestroyRef, inject, input, OnInit, signal } from '@angular/core';
import { VoiceFillDirective } from '../../shared/components/voice-fill/voice-fill.directive';
import { VoiceFillComponent } from '../../shared/components/voice-fill/voice-fill.component';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ReportDoc } from '../../core/utils/report.utils';
import {
  ReportDownloadComponent,
  reportMeta,
} from '../../shared/components/report-download/report-download.component';
import { forkJoin, Subscription } from 'rxjs';
import { Order, Product, Rental } from '../../core/models';
import { OrdersApiService, RentalsApiService } from '../../core/services/api';
import { AiFeaturesService } from '../../core/services/ai-features.service';
import { AiToolsService } from '../../core/services/ai-tools.service';
import { AuthService } from '../../core/services/auth.service';
import { CartService } from '../../core/services/cart.service';
import { pricingSnapshotOf } from '../../core/services/pricing.service';
import { ToastService } from '../../core/services/toast.service';
import { aiErrorKey } from '../../core/services/ai.service';
import { Catalog, CatalogService } from '../../core/services/catalog.service';
import {
  AvailabilityRequest,
  MAX_AVAIL_QUANTITY,
  missingFields,
  normalizeAvailabilityRequest,
  planAvailability,
} from '../../core/utils/ai-availability.utils';
import { addDays, todayLocal } from '../../core/utils/date.utils';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { rentDisplay } from '../../core/utils/rent-price.utils';

/**
 * مساعد التوفّر (الميزة 8). النموذج يفهم الجملة ويملأ الحقول، والتوفّر والتقسيم بين الشركات
 * والتاريخ البديل يحسبها الكود من الطلبات والإيجارات الحقيقية. الحقول قابلة للتعديل.
 */
@Component({
  selector: 'app-availability-page',
  imports: [
    AiToolWorkspaceComponent,
    VoiceFillDirective,
    VoiceFillComponent,
    FormsModule,
    RouterLink,
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule,
    TranslatePipe,
    ReportDownloadComponent,
    MoneyPipe,
  ],
  template: `
    <section class="container page workspace-page" appVoiceFill>
      <app-ai-tool-workspace tool="availability">
        <app-voice-fill />

        <form class="controls" (ngSubmit)="understand()">
          <textarea
            rows="3"
            class="ask"
            name="text"
            [attr.aria-label]="'ai.tools.availability.title' | translate"
            [(ngModel)]="text"
            [placeholder]="'ai.availability.placeholder' | translate"
            [disabled]="busy()"
            autocomplete="off"
          ></textarea>
          @if (busy()) {
            <span class="busy">
              <mat-spinner diameter="20" />{{ 'ai.thinking' | translate }}
              <button mat-button type="button" (click)="cancel()">
                {{ 'ai.cancel' | translate }}
              </button>
            </span>
          } @else {
            <button mat-flat-button type="submit" [disabled]="!text.trim() || !data()">
              <mat-icon>auto_awesome</mat-icon>{{ 'ai.availability.check' | translate }}
            </button>
          }
        </form>
      </app-ai-tool-workspace>

      @if (error()) {
        <p class="error" role="alert">{{ error()! | translate }}</p>
      }

      @if (request(); as r) {
        <div class="fields-grid fields">
          <label class="field">
            <span>{{ 'ai.availability.what' | translate }}</span>
            <input
              name="kw"
              [ngModel]="r.keywords.join(', ')"
              (ngModelChange)="setKeywords($event)"
            />
          </label>
          <label class="field">
            <span>{{ 'ai.availability.mode' | translate }}</span>
            <select name="mode" [ngModel]="r.mode" (ngModelChange)="patch({ mode: $event })">
              <option value="buy">{{ 'offer.sale' | translate }}</option>
              <option value="rent">{{ 'offer.rent' | translate }}</option>
            </select>
          </label>
          <label class="field">
            <span>{{ 'ai.availability.quantity' | translate }}</span>
            <input
              type="number"
              name="qty"
              min="1"
              [max]="maxQty"
              [ngModel]="r.quantity"
              (ngModelChange)="patch({ quantity: $event })"
            />
          </label>
          @if (r.mode === 'rent') {
            <label class="field">
              <span>{{ 'ai.availability.start' | translate }}</span>
              <input
                type="date"
                name="start"
                [min]="today"
                [ngModel]="r.start"
                (ngModelChange)="patch({ start: $event })"
              />
            </label>
            <label class="field">
              <span>{{ 'ai.availability.end' | translate }}</span>
              <input
                type="date"
                name="end"
                [min]="r.start || today"
                [ngModel]="r.end"
                (ngModelChange)="patch({ end: $event })"
              />
            </label>
          }
        </div>

        @if (missing(); as m) {
          <p class="warn">{{ 'ai.availability.missing.' + m | translate }}</p>
        } @else if (plan(); as p) {
          <div class="panel verdict" aria-live="polite">
            <h2>{{ 'ai.availability.status.' + p.status | translate }}</h2>
            @switch (p.status) {
              @case ('full') {
                <p>
                  {{
                    'ai.availability.fullText' | translate: { n: p.singles.length, qty: r.quantity }
                  }}
                </p>
              }
              @case ('split') {
                <p>{{ 'ai.availability.splitText' | translate: { n: p.split.length } }}</p>
                <ul>
                  @for (a of p.split; track a.product.id) {
                    <li>
                      <strong>{{ a.take }}</strong> ×
                      <a [routerLink]="['/products', a.product.id]">{{ a.product.name }}</a>
                      · {{ ownerName(a.product.companyId) }}
                    </li>
                  }
                </ul>
              }
              @case ('partial') {
                <p>
                  {{
                    'ai.availability.partialText'
                      | translate: { total: p.totalAvailable, qty: r.quantity }
                  }}
                </p>
                @if (p.alternativeStart) {
                  <p class="ok">
                    {{ 'ai.availability.altDate' | translate: { date: p.alternativeStart } }}
                    <button mat-button type="button" (click)="shiftTo(p.alternativeStart)">
                      {{ 'ai.availability.useDate' | translate }}
                    </button>
                  </p>
                }
                @if (r.quantity > p.totalAvailable && p.totalAvailable > 0) {
                  <button mat-button type="button" (click)="patch({ quantity: p.totalAvailable })">
                    {{ 'ai.availability.useMax' | translate: { n: p.totalAvailable } }}
                  </button>
                }
              }
              @case ('none') {
                <p>{{ 'ai.availability.noneText' | translate }}</p>
                @if (p.alternativeStart) {
                  <p class="ok">
                    {{ 'ai.availability.altDate' | translate: { date: p.alternativeStart } }}
                    <button mat-button type="button" (click)="shiftTo(p.alternativeStart)">
                      {{ 'ai.availability.useDate' | translate }}
                    </button>
                  </p>
                }
              }
              @case ('noMatch') {
                <p>{{ 'ai.availability.noMatchText' | translate }}</p>
              }
            }
            @if (p.status === 'split' && canOrder()) {
              <button mat-flat-button type="button" (click)="addSplit()">
                <mat-icon>add_shopping_cart</mat-icon>{{ 'ai.availability.addSplit' | translate }}
              </button>
            }
            @if (explaining()) {
              <span class="busy"><mat-spinner diameter="16" />{{ 'ai.thinking' | translate }}</span>
            } @else if (p.status !== 'noMatch') {
              <button mat-stroked-button type="button" (click)="explain()">
                <mat-icon>auto_awesome</mat-icon>{{ 'ai.availability.explain' | translate }}
              </button>
            }
            @if (explanation()) {
              <p>{{ explanation() }}</p>
            }
          </div>

          @if (p.offers.length) {
            <div class="panel">
              <h3>{{ 'ai.availability.offers' | translate }}</h3>
              <div class="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th scope="col">{{ 'ai.availability.product' | translate }}</th>
                      <th scope="col">{{ 'ai.availability.company' | translate }}</th>
                      <th scope="col">{{ 'ai.availability.price' | translate }}</th>
                      <th scope="col">{{ 'ai.availability.available' | translate }}</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (o of p.offers; track o.product.id) {
                      <tr>
                        <td>
                          <a [routerLink]="['/products', o.product.id]">{{ o.product.name }}</a>
                          <span class="match" [class.exact]="o.exact">{{
                            (o.exact ? 'ai.availability.exact' : 'ai.availability.similar')
                              | translate
                          }}</span>
                        </td>
                        <td>{{ ownerName(o.product.companyId) }}</td>
                        <td>
                          @if (r.mode === 'rent' && rentOf(o.product); as rp) {
                            {{ rp.amount | money }} {{ rp.unit | translate }}
                          } @else if (r.mode === 'buy' && o.product.salePrice) {
                            {{ o.product.salePrice | money }}
                          } @else {
                            —
                          }
                        </td>
                        <td
                          [class.warn]="o.available < r.quantity"
                          [class.ok]="o.available >= r.quantity"
                        >
                          {{ o.available }}
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
              <p class="muted small">{{ 'ai.availability.note' | translate }}</p>
            </div>
          }
          <app-report-download [build]="buildReport" />
        }
      } @else if (!data()) {
        <mat-spinner diameter="28" />
      }
    </section>
  `,
  styleUrls: ['./ai-tool.scss', './ai-workspace-fields.scss'],
  styles: `
    .match {
      display: inline-block;
      margin-inline-start: 6px;
      padding: 0 6px;
      border-radius: 999px;
      font-size: var(--fs-xs, 0.75rem);
      background: var(--surface-2, rgba(127, 127, 127, 0.12));
      color: var(--muted);
    }
    .match.exact {
      background: var(--success-soft, #e7f6ec);
      color: var(--success, #1b7f3b);
    }
    .ask {
      flex: 1;
      min-width: 240px;
    }
    .ask,
    .field input,
    .field select {
      padding: var(--space-2) var(--space-3);
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      background: var(--bg);
      color: inherit;
      font: inherit;
    }
    .field {
      display: grid;
      gap: var(--space-1);
      font-size: 0.85rem;
    }
    .field input,
    .field select {
      width: 100%;
      min-width: 0;
      box-sizing: border-box;
    }
    .table-scroll {
      overflow-x: auto;
    }
    .table-scroll table {
      min-width: 520px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
    }
    th,
    td {
      padding: var(--space-2);
      text-align: start;
      border-bottom: 1px solid var(--border);
    }
    .verdict h2 {
      margin: 0 0 var(--space-2);
    }
  `,
})
export class AvailabilityPage implements OnInit {
  protected readonly rentOf = rentDisplay;
  private readonly features = inject(AiFeaturesService);
  private readonly catalogs = inject(CatalogService);
  private readonly rentalsApi = inject(RentalsApiService);
  private readonly ordersApi = inject(OrdersApiService);
  private readonly i18n = inject(TranslateService);

  protected readonly today = todayLocal();
  protected readonly maxQty = MAX_AVAIL_QUANTITY;
  protected text = '';
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly request = signal<AvailabilityRequest | null>(null);
  protected readonly data = signal<{
    catalog: Catalog<Product>;
    rentals: Rental[];
    orders: Order[];
  } | null>(null);
  private running?: Subscription;
  readonly q = input<string>();
  constructor() {
    inject(DestroyRef).onDestroy(() => this.running?.unsubscribe());
  }

  protected readonly missing = computed(() => {
    const r = this.request();
    return r ? missingFields(r) : null;
  });
  protected readonly plan = computed(() => {
    const r = this.request();
    const d = this.data();
    return r && d && !missingFields(r)
      ? planAvailability(d.catalog.items, d.rentals, d.orders, r)
      : null;
  });

  /** تقرير PDF: الحكم، توزيع الكمية بين الشركات، وجدول كل العروض مع المتاح لكل منها. */
  protected readonly buildReport = (): ReportDoc | null => {
    const r = this.request();
    const p = this.plan();
    if (!r || !p) return null;
    const t = (k: string, o?: Record<string, unknown>) => this.i18n.instant(k, o) as string;
    const tone =
      p.status === 'full' ? 'good' : p.status === 'noMatch' || p.status === 'none' ? 'bad' : 'warn';
    const verdict =
      p.status === 'full'
        ? t('ai.availability.fullText', { n: p.singles.length, qty: r.quantity })
        : p.status === 'split'
          ? t('ai.availability.splitText', { n: p.split.length })
          : p.status === 'partial'
            ? t('ai.availability.partialText', { total: p.totalAvailable, qty: r.quantity })
            : p.status === 'none'
              ? t('ai.availability.noneText')
              : t('ai.availability.noMatchText');
    const blocks: ReportDoc['blocks'] = [
      { type: 'text', title: t('ai.availability.status.' + p.status), text: verdict, tone },
    ];
    if (p.alternativeStart)
      blocks.push({
        type: 'text',
        text: t('ai.availability.altDate', { date: p.alternativeStart }),
        tone: 'good',
      });
    if (p.split.length)
      blocks.push({
        type: 'list',
        title: t('ai.availability.status.split'),
        items: p.split.map(
          (a) => `${a.take} × ${a.product.name} · ${this.ownerName(a.product.companyId)}`,
        ),
      });
    if (p.offers.length)
      blocks.push({
        type: 'table',
        title: t('ai.availability.offers'),
        head: [
          t('ai.availability.product'),
          t('ai.availability.company'),
          t('ai.availability.price'),
          t('ai.availability.available'),
        ],
        rows: p.offers.map((o) => {
          const rp = r.mode === 'rent' ? rentDisplay(o.product) : null;
          const price = rp
            ? `${rp.amount} ${t(rp.unit)}`
            : r.mode === 'buy' && o.product.salePrice
              ? String(o.product.salePrice)
              : '—';
          return [o.product.name, this.ownerName(o.product.companyId), price, String(o.available)];
        }),
      });
    return {
      fileName: t('ai.tools.availability.title'),
      title: t('ai.tools.availability.title'),
      subtitle: `${r.quantity} × ${(r.keywords ?? []).join('، ')}${r.start ? ` · ${r.start}${r.end ? ' → ' + r.end : ''}` : ''}`,
      ...reportMeta(this.i18n),
      blocks,
    };
  };

  private readonly tools = inject(AiToolsService);
  private readonly cart = inject(CartService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  protected readonly explaining = signal(false);
  private readonly explained = signal({ facts: '', text: '' });
  private readonly facts = computed(() => {
    const p = this.plan();
    return JSON.stringify({
      request: this.request(),
      status: p?.status,
      totalAvailable: p?.totalAvailable,
      alternativeStart: p?.alternativeStart,
      split: p?.split.map((a) => ({
        name: a.product.name,
        company: this.ownerName(a.product.companyId),
        take: a.take,
      })),
    });
  });
  protected readonly explanation = computed(() =>
    this.explained().facts === this.facts() ? this.explained().text : '',
  );
  /** الزائر يُحوَّل للدخول، وحسابات الأعمال تتصفح فقط. */
  protected readonly canOrder = () => !this.auth.isLoggedIn() || this.auth.role() === 'Customer';

  protected explain(): void {
    const facts = this.facts();
    this.explaining.set(true);
    this.error.set(null);
    this.tools
      .explainResult('whether the requested quantity is available, and how to split it', facts)
      .subscribe({
        next: (text) => {
          this.explained.set({ facts, text });
          this.explaining.set(false);
        },
        error: (err: unknown) => {
          this.error.set(aiErrorKey(err));
          this.explaining.set(false);
        },
      });
  }

  /** يضيف التقسيمة المحسوبة للسلة. تكرار الضغط لا يضاعف الكمية. */
  protected addSplit(): void {
    const plan = this.plan();
    const req = this.request();
    if (!plan || plan.status !== 'split' || !req) return;
    if (!this.auth.isLoggedIn()) {
      this.toast.info('cart.loginFirst');
      void this.router.navigate(['/login'], { queryParams: { returnUrl: this.router.url } });
      return;
    }
    for (const { product: p, take } of plan.split) {
      const base = {
        productId: p.id,
        companyId: p.companyId,
        name: p.name,
        image: p.images[0],
        quantity: take,
        deliveryCompanyIds: p.deliveryCompanyIds,
        setupFee: p.setupFee ?? 0,
      };
      const key = req.mode === 'rent' ? `rent:${p.id}:${req.start}:${req.end}` : `buy:${p.id}`;
      if (this.cart.items().some((i) => i.key === key)) this.cart.setQuantity(key, take);
      else if (req.mode === 'rent')
        this.cart.add({
          ...base,
          kind: 'rent',
          startDate: req.start!,
          endDate: req.end!,
          pricing: pricingSnapshotOf(p),
        });
      else this.cart.add({ ...base, kind: 'buy', unitPrice: p.salePrice!, setup: false });
    }
    this.toast.success('cart.added');
  }

  ngOnInit(): void {
    this.text = this.q()?.slice(0, 500) ?? '';
    forkJoin({
      catalog: this.catalogs.products(),
      rentals: this.rentalsApi.getAll(),
      orders: this.ordersApi.getAll(),
    }).subscribe({
      next: (d) => this.data.set(d),
      error: () => this.error.set('ai.availability.loadFailed'),
    });
  }

  protected ownerName(id: string): string {
    const owner = this.data()?.catalog.owners.get(id);
    return owner?.business?.name ?? owner?.fullName ?? '';
  }

  protected understand(): void {
    const d = this.data();
    const text = this.text.trim();
    if (!d || !text || this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    this.running = this.features
      .availabilityRequest(text, d.catalog.categories, this.today)
      .subscribe({
        next: (r) => this.request.set(r),
        error: (err: unknown) => {
          this.busy.set(false);
          this.error.set(aiErrorKey(err));
        },
        complete: () => this.busy.set(false),
      });
  }

  protected cancel(): void {
    this.running?.unsubscribe();
    this.busy.set(false);
  }

  protected setKeywords(value: string): void {
    this.patch({ keywords: value.split(/[,،]/) });
  }

  protected patch(change: Record<string, unknown>): void {
    const cur = this.request();
    const d = this.data();
    if (!cur || !d) return;
    this.request.set(
      normalizeAvailabilityRequest({ ...cur, ...change }, d.catalog.categories, this.today),
    );
  }

  /** ينقل الفترة المطلوبة إلى تاريخ بديل بنفس المدة. */
  protected shiftTo(start: string): void {
    const cur = this.request();
    if (!cur?.start || !cur.end) return;
    const days = Math.round((Date.parse(cur.end) - Date.parse(cur.start)) / 86_400_000);
    this.patch({ start, end: addDays(start, days) });
  }
}
