import { Component, computed, inject, signal } from '@angular/core';
import { VoiceFillDirective } from '../../../shared/components/voice-fill/voice-fill.directive';
import { VoiceFillComponent } from '../../../shared/components/voice-fill/voice-fill.component';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { Product } from '../../../core/models';
import { AiFeaturesService } from '../../../core/services/ai-features.service';
import { aiErrorKey } from '../../../core/services/ai.service';
import { Catalog, CatalogService } from '../../../core/services/catalog.service';
import { CompareService } from '../../../core/services/compare.service';
import {
  COMPARE_FOCUSES,
  CompareCriteria,
  CompareFocus,
  compareProducts,
  DEFAULT_CRITERIA,
  MAX_COMPARE_DAYS,
  MAX_COMPARE_QUANTITY,
  normalizeCriteria,
} from '../../../core/utils/ai-compare.utils';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';

/** مقارنة المنتجات (الصفحة 8 + الميزة 4): جدول من بيانات حقيقية، وترتيب وأسباب من الكود. */
@Component({
  selector: 'app-compare-page',
  imports: [VoiceFillDirective, VoiceFillComponent, 
    FormsModule,
    RouterLink,
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule,
    TranslatePipe,
    MoneyPipe,
    EmptyStateComponent,
  ],
  template: `
    <section class="page">
      <header>
        <h1>{{ 'compare.title' | translate }}</h1>
        <p class="lead">{{ 'compare.intro' | translate }}</p>
      </header>

      @if (!catalog()) {
        <mat-spinner diameter="32" />
      } @else if (products().length < 2) {
        <app-empty-state icon="compare_arrows" message="compare.needTwo" />
        <p class="center">
          <a mat-flat-button routerLink="/products">{{ 'compare.browse' | translate }}</a>
        </p>
      } @else {
        <form appVoiceFill class="criteria" (ngSubmit)="applyText()">
          <app-voice-fill />
          <div class="fields">
            <label class="field">
              <span>{{ 'compare.mode' | translate }}</span>
              <select
                name="mode"
                [ngModel]="criteria().mode"
                (ngModelChange)="patch({ mode: $event })"
              >
                <option value="buy">{{ 'offer.sale' | translate }}</option>
                <option value="rent">{{ 'offer.rent' | translate }}</option>
              </select>
            </label>
            <label class="field">
              <span>{{ 'compare.quantity' | translate }}</span>
              <input
                type="number"
                name="qty"
                min="1"
                [max]="maxQty"
                [ngModel]="criteria().quantity"
                (ngModelChange)="patch({ quantity: $event })"
              />
            </label>
            @if (criteria().mode === 'rent') {
              <label class="field">
                <span>{{ 'compare.days' | translate }}</span>
                <input
                  type="number"
                  name="days"
                  min="1"
                  [max]="maxDays"
                  [ngModel]="criteria().days"
                  (ngModelChange)="patch({ days: $event })"
                />
              </label>
            }
            <label class="field">
              <span>{{ 'compare.focus' | translate }}</span>
              <select
                name="focus"
                [ngModel]="criteria().focus"
                (ngModelChange)="patch({ focus: $event })"
              >
                @for (f of focuses; track f) {
                  <option [value]="f">{{ 'compare.focusOption.' + f | translate }}</option>
                }
              </select>
            </label>
          </div>
          <div class="ask">
            <input
              name="text"
              [(ngModel)]="text"
              [placeholder]="'compare.askPlaceholder' | translate"
              [disabled]="busy()"
              autocomplete="off"
            />
            <button mat-stroked-button type="submit" [disabled]="busy() || !text.trim()">
              <mat-icon>auto_awesome</mat-icon>
              {{ 'compare.askButton' | translate }}
            </button>
          </div>
          @if (errorKey()) {
            <p class="error" role="alert">{{ errorKey()! | translate }}</p>
          }
          @if (busy()) {
            <p class="hint"><mat-spinner diameter="16" /> {{ 'ai.thinking' | translate }}</p>
          }
        </form>

        @if (result().best; as best) {
          <aside class="verdict" aria-live="polite">
            <h2>{{ 'compare.bestTitle' | translate }}</h2>
            <p class="best-name">
              <a [routerLink]="['/products', best.product.id]">{{ best.product.name }}</a>
              <span class="by">· {{ ownerName(best.product.companyId) }}</span>
            </p>
            @if (best.reasons.length) {
              <ul>
                @for (r of best.reasons; track r) {
                  <li>{{ 'compare.reason.' + r | translate: reasonParams(best) }}</li>
                }
              </ul>
            }
            @if (!best.enough) {
              <p class="warn">{{ 'compare.noneEnough' | translate }}</p>
            }
          </aside>
        } @else {
          <p class="warn">{{ 'compare.noneComparable' | translate }}</p>
        }

        <div class="scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">{{ 'compare.attribute' | translate }}</th>
                @for (r of result().rows; track r.product.id) {
                  <th scope="col" [class.best]="r === result().best">
                    <a [routerLink]="['/products', r.product.id]">{{ r.product.name }}</a>
                    <button
                      mat-icon-button
                      type="button"
                      (click)="compare.remove(r.product.id)"
                      [attr.aria-label]="'compare.remove' | translate"
                    >
                      <mat-icon>close</mat-icon>
                    </button>
                  </th>
                }
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">{{ 'compare.company' | translate }}</th>
                @for (r of result().rows; track r.product.id) {
                  <td>{{ ownerName(r.product.companyId) }}</td>
                }
              </tr>
              <tr>
                <th scope="row">{{ 'compare.rank' | translate }}</th>
                @for (r of result().rows; track r.product.id) {
                  <td>
                    @if (r.rank) {
                      #{{ r.rank }} · {{ r.score }}/100
                    } @else {
                      <span class="muted">{{
                        'compare.notComparable.' + criteria().mode | translate
                      }}</span>
                    }
                  </td>
                }
              </tr>
              <tr>
                <th scope="row">
                  {{
                    (criteria().mode === 'rent' ? 'compare.costRent' : 'compare.costBuy')
                      | translate
                  }}
                </th>
                @for (r of result().rows; track r.product.id) {
                  <td>
                    @if (r.cost !== null) {
                      <strong>{{ r.cost | money }}</strong>
                    } @else {
                      —
                    }
                  </td>
                }
              </tr>
              @if (criteria().mode === 'rent') {
                <tr>
                  <th scope="row">{{ 'compare.deposit' | translate }}</th>
                  @for (r of result().rows; track r.product.id) {
                    <td>{{ r.comparable ? (r.deposit | money) : '—' }}</td>
                  }
                </tr>
              }
              <tr>
                <th scope="row">{{ 'compare.setup' | translate }}</th>
                @for (r of result().rows; track r.product.id) {
                  <td>{{ r.setupFee ? (r.setupFee | money) : ('compare.none' | translate) }}</td>
                }
              </tr>
              <tr>
                <th scope="row">{{ 'compare.stock' | translate }}</th>
                @for (r of result().rows; track r.product.id) {
                  <td [class.bad]="!r.enough">
                    {{ r.stock }}
                    {{ (r.enough ? 'compare.enough' : 'compare.notEnough') | translate }}
                  </td>
                }
              </tr>
              <tr>
                <th scope="row">{{ 'compare.rating' | translate }}</th>
                @for (r of result().rows; track r.product.id) {
                  <td>
                    @if (r.product.ratingCount) {
                      {{ r.product.ratingAvg.toFixed(1) }} / 5 ({{ r.product.ratingCount }})
                    } @else {
                      <span class="muted">{{ 'compare.noRatings' | translate }}</span>
                    }
                  </td>
                }
              </tr>
              <tr>
                <th scope="row">{{ 'compare.delivery' | translate }}</th>
                @for (r of result().rows; track r.product.id) {
                  <td>
                    {{
                      'compare.deliveryCompanies'
                        | translate: { n: r.product.deliveryCompanyIds.length }
                    }}
                  </td>
                }
              </tr>
              <tr>
                <th scope="row">{{ 'compare.condition' | translate }}</th>
                @for (r of result().rows; track r.product.id) {
                  <td>{{ 'condition.' + r.product.condition | translate }}</td>
                }
              </tr>
              <tr>
                <th scope="row">{{ 'compare.terms' | translate }}</th>
                @for (r of result().rows; track r.product.id) {
                  <td class="wrap">{{ r.product.rentalTerms || '—' }}</td>
                }
              </tr>
              <tr>
                <th scope="row">{{ 'compare.specs' | translate }}</th>
                @for (r of result().rows; track r.product.id) {
                  <td class="wrap">
                    @for (s of r.product.specifications.slice(0, 4); track s.key) {
                      <div>{{ s.key }}: {{ s.value }}</div>
                    } @empty {
                      —
                    }
                  </td>
                }
              </tr>
            </tbody>
          </table>
        </div>
        <p class="note">{{ 'compare.note' | translate }}</p>
        <button mat-button type="button" (click)="compare.clear()">
          {{ 'compare.clear' | translate }}
        </button>
      }
    </section>
  `,
  styles: `
    .page {
      max-width: 1100px;
      margin: 0 auto;
      padding: var(--space-6) var(--space-4);
      display: grid;
      gap: var(--space-4);
    }
    h1 {
      margin: 0;
    }
    .lead,
    .note,
    .muted {
      color: var(--text-muted);
    }
    .lead {
      margin: var(--space-1) 0 0;
    }
    .center {
      text-align: center;
    }
    .criteria {
      display: grid;
      gap: var(--space-3);
      padding: var(--space-4);
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
    }
    .fields {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-3);
    }
    .field {
      display: grid;
      gap: var(--space-1);
      font-size: 0.85rem;
    }
    .field select,
    .field input,
    .ask input {
      padding: var(--space-2) var(--space-3);
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      background: var(--bg);
      color: inherit;
      font: inherit;
    }
    .field input {
      width: 7rem;
    }
    .ask {
      display: flex;
      gap: var(--space-2);
    }
    .ask input {
      flex: 1;
      min-width: 0;
    }
    .hint {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      margin: 0;
    }
    .error,
    .warn {
      margin: 0;
      color: var(--danger);
    }
    .verdict {
      padding: var(--space-4);
      border: 1px solid var(--primary);
      border-radius: var(--radius-md);
      background: var(--primary-soft);
    }
    .verdict h2 {
      margin: 0 0 var(--space-2);
      font-size: 1rem;
    }
    .best-name {
      margin: 0;
      font-size: 1.15rem;
      font-weight: 600;
    }
    .by {
      font-weight: 400;
      color: var(--text-muted);
    }
    .verdict ul {
      margin: var(--space-2) 0 0;
      padding-inline-start: var(--space-5);
    }
    .scroll {
      overflow-x: auto;
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
    }
    table {
      width: 100%;
      border-collapse: collapse;
      min-width: 640px;
    }
    th,
    td {
      padding: var(--space-2) var(--space-3);
      text-align: start;
      border-bottom: 1px solid var(--border);
      vertical-align: top;
    }
    tbody th {
      font-weight: 500;
      color: var(--text-muted);
      white-space: nowrap;
      width: 9rem;
    }
    thead th.best {
      background: var(--primary-soft);
    }
    td.bad {
      color: var(--danger);
    }
    td.wrap {
      max-width: 14rem;
    }
  `,
})
export class ComparePage {
  protected readonly compare = inject(CompareService);
  private readonly features = inject(AiFeaturesService);
  protected readonly catalog = signal<Catalog<Product> | null>(null);
  protected readonly criteria = signal<CompareCriteria>(DEFAULT_CRITERIA);
  protected readonly busy = signal(false);
  protected readonly errorKey = signal('');
  protected text = '';
  protected readonly focuses = COMPARE_FOCUSES;
  protected readonly maxQty = MAX_COMPARE_QUANTITY;
  protected readonly maxDays = MAX_COMPARE_DAYS;

  protected readonly products = computed(() => {
    const items = this.catalog()?.items ?? [];
    return this.compare
      .ids()
      .map((id) => items.find((p) => p.id === id))
      .filter((p): p is Product => !!p);
  });
  protected readonly result = computed(() => compareProducts(this.products(), this.criteria()));

  constructor() {
    inject(CatalogService)
      .products()
      .subscribe((c) => this.catalog.set(c));
  }

  protected ownerName(id: string): string {
    const owner = this.catalog()?.owners.get(id);
    return owner?.business?.name ?? owner?.fullName ?? '';
  }

  protected patch(change: Partial<{ [K in keyof CompareCriteria]: unknown }>): void {
    this.criteria.update((c) => normalizeCriteria(change, c));
  }

  /** معاملات نص السبب من أرقام العرض الفعلية. */
  protected reasonParams(r: {
    cost: number | null;
    stock: number;
    deposit: number;
    product: Product;
  }) {
    return {
      stock: r.stock,
      rating: r.product.ratingAvg.toFixed(1),
      deposit: r.deposit.toFixed(2),
    };
  }

  protected applyText(): void {
    const text = this.text.trim();
    if (!text || this.busy()) return;
    this.busy.set(true);
    this.errorKey.set('');
    this.features.compareCriteria(text, this.criteria()).subscribe({
      next: (c) => {
        this.criteria.set(c);
        this.busy.set(false);
      },
      error: (err) => {
        this.errorKey.set(aiErrorKey(err));
        this.busy.set(false);
      },
    });
  }
}

export type { CompareFocus };
