import { Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { VoiceFillDirective } from '../../shared/components/voice-fill/voice-fill.directive';
import { VoiceFillComponent } from '../../shared/components/voice-fill/voice-fill.component';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { Subscription } from 'rxjs';
import { Product } from '../../core/models';
import { aiErrorKey } from '../../core/services/ai.service';
import { AiToolsService } from '../../core/services/ai-tools.service';
import { CatalogService } from '../../core/services/catalog.service';
import { rentOrBuy, RentOrBuyResult } from '../../core/utils/ai-tools.utils';
import { MoneyPipe } from '../../shared/pipes/money.pipe';

/**
 * شراء أم تأجير؟ (الميزة 3). المقارنة كلها بالكود (rentOrBuy بنفس دالة تسعير التأجير)،
 * والنموذج يكتب شرحاً قصيراً اختيارياً فقط. [الدليل: /ai/rent-or-buy]
 */
@Component({
  selector: 'app-rent-or-buy-page',
  imports: [
    VoiceFillDirective,
    VoiceFillComponent,
    FormsModule,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
    MatSelectModule,
    TranslatePipe,
    MoneyPipe,
  ],
  template: `
    <section class="container page" appVoiceFill>
      <a class="back" routerLink="/ai"
        ><mat-icon class="flip">arrow_forward</mat-icon> {{ 'ai.hub.title' | translate }}</a
      >
      <h1>{{ 'ai.tools.rentOrBuy.title' | translate }}</h1>
      <p class="muted">{{ 'ai.rentOrBuy.intro' | translate }}</p>
      <app-voice-fill />

      <div class="fields-grid">
        <mat-form-field appearance="outline" subscriptSizing="dynamic" class="grow">
          <mat-label>{{ 'ai.rentOrBuy.product' | translate }}</mat-label>
          <mat-select [ngModel]="productId()" (ngModelChange)="select($event)">
            @for (p of products(); track p.id) {
              <mat-option [value]="p.id">{{ p.name }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
        <mat-form-field appearance="outline" subscriptSizing="dynamic" class="narrow">
          <mat-label>{{ 'ai.rentOrBuy.quantity' | translate }}</mat-label>
          <input
            matInput
            type="number"
            min="1"
            [ngModel]="quantity()"
            (ngModelChange)="quantity.set(+$event)"
          />
        </mat-form-field>
        <mat-form-field appearance="outline" subscriptSizing="dynamic" class="narrow">
          <mat-label>{{ 'ai.rentOrBuy.usesPerYear' | translate }}</mat-label>
          <input
            matInput
            type="number"
            min="1"
            [ngModel]="usesPerYear()"
            (ngModelChange)="usesPerYear.set(+$event)"
          />
        </mat-form-field>
        <mat-form-field appearance="outline" subscriptSizing="dynamic" class="narrow">
          <mat-label>{{ 'ai.rentOrBuy.daysPerUse' | translate }}</mat-label>
          <input
            matInput
            type="number"
            min="1"
            [ngModel]="daysPerUse()"
            (ngModelChange)="daysPerUse.set(+$event)"
          />
        </mat-form-field>
        <mat-form-field appearance="outline" subscriptSizing="dynamic" class="narrow">
          <mat-label>{{ 'ai.rentOrBuy.years' | translate }}</mat-label>
          <input
            matInput
            type="number"
            min="1"
            [ngModel]="years()"
            (ngModelChange)="years.set(+$event)"
          />
        </mat-form-field>
      </div>

      @if (product(); as p) {
        @if (result(); as r) {
          <div class="grid2">
            <div class="panel">
              <h2>{{ 'ai.rentOrBuy.buy' | translate }}</h2>
              @if (r.buyTotal) {
                <p>
                  <strong>{{ r.buyTotal | money }}</strong>
                </p>
              } @else {
                <p class="muted">{{ 'ai.rentOrBuy.notForSale' | translate }}</p>
              }
            </div>
            <div class="panel">
              <h2>{{ 'ai.rentOrBuy.rent' | translate }}</h2>
              @if (r.rentPerUse) {
                <p>
                  <strong>{{ r.rentTotal | money }}</strong>
                  <span class="muted small">
                    ({{ r.totalUses }} × {{ r.rentPerUse | money }})
                  </span>
                </p>
                <p class="muted small">{{ 'ai.rentOrBuy.depositNote' | translate }}</p>
              } @else {
                <p class="muted">{{ 'ai.rentOrBuy.notForRent' | translate }}</p>
              }
            </div>
          </div>
          @if (r.cheaper) {
            <p class="highlight">
              {{ 'ai.rentOrBuy.verdict.' + r.cheaper | translate }}
              @if (r.breakEvenUses !== null) {
                {{ 'ai.rentOrBuy.breakEven' | translate: { n: r.breakEvenUses } }}
              }
            </p>
          }

          <div class="controls">
            @if (busy()) {
              <span class="busy">
                <mat-spinner diameter="20" />{{ 'ai.thinking' | translate }}
                <button mat-button (click)="cancel()">{{ 'ai.cancel' | translate }}</button>
              </span>
            } @else {
              <button mat-stroked-button (click)="explain(p, r)">
                <mat-icon>auto_awesome</mat-icon>{{ 'ai.rentOrBuy.explain' | translate }}
              </button>
            }
            <a mat-button [routerLink]="['/products', p.id]">{{
              'ai.rentOrBuy.open' | translate
            }}</a>
          </div>
          @if (error()) {
            <p class="error">{{ error()! | translate }}</p>
          }
          @if (advice()) {
            <div class="panel">
              <p>{{ advice() }}</p>
            </div>
          }
        }
      }
    </section>
  `,
  styleUrl: './ai-tool.scss',
})
export class RentOrBuyPage implements OnInit {
  private readonly ai = inject(AiToolsService);
  private readonly catalog = inject(CatalogService);

  /** ?item= من صفحة المنتج: يُختار المنتج مباشرة. */
  readonly item = input<string>();

  protected readonly products = signal<Product[]>([]);
  protected readonly productId = signal<string | null>(null);
  protected readonly quantity = signal(1);
  protected readonly usesPerYear = signal(4);
  protected readonly daysPerUse = signal(2);
  protected readonly years = signal(2);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly advice = signal('');
  private running?: Subscription;

  protected readonly product = computed(
    () => this.products().find((p) => p.id === this.productId()) ?? null,
  );
  protected readonly result = computed<RentOrBuyResult | null>(() => {
    const p = this.product();
    const n = [this.quantity(), this.usesPerYear(), this.daysPerUse(), this.years()];
    if (!p || n.some((x) => !Number.isFinite(x) || x < 1)) return null;
    return rentOrBuy(p, {
      quantity: this.quantity(),
      usesPerYear: this.usesPerYear(),
      daysPerUse: this.daysPerUse(),
      years: this.years(),
    });
  });

  ngOnInit(): void {
    // البيع والتأجير معاً هي ما تستحق المقارنة، ثم الباقي
    this.catalog.products().subscribe((c) => {
      this.products.set(
        [...c.items].sort(
          (a, b) =>
            Number(b.offerType === 'both') - Number(a.offerType === 'both') ||
            a.name.localeCompare(b.name),
        ),
      );
      const id = this.item();
      if (id && this.products().some((p) => p.id === id)) this.select(id);
    });
  }

  protected select(id: string): void {
    this.productId.set(id);
    this.advice.set('');
    this.error.set(null);
  }

  protected explain(p: Product, r: RentOrBuyResult): void {
    const facts = [
      `Quantity: ${this.quantity()}. Uses: ${r.totalUses} over ${this.years()} years, ${this.daysPerUse()} days each.`,
      r.buyTotal ? `Buy once: ${r.buyTotal}.` : 'Not for sale.',
      r.rentPerUse
        ? `Rent per use: ${r.rentPerUse}. Rent total: ${r.rentTotal} (refundable deposit excluded).`
        : 'Not for rent.',
      r.breakEvenUses !== null ? `Buying pays off after ${r.breakEvenUses} uses.` : '',
      `Cheaper: ${r.cheaper}.`,
    ].join('\n');
    this.busy.set(true);
    this.error.set(null);
    this.running = this.ai.rentOrBuyAdvice(p.name, facts).subscribe({
      next: (a) => this.advice.set(a),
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
}
