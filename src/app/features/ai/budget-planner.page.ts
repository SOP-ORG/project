import { Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { Observable, of, Subscription, switchMap, tap } from 'rxjs';
import { Product } from '../../core/models';
import { aiErrorKey } from '../../core/services/ai.service';
import { AiFeaturesService } from '../../core/services/ai-features.service';
import { Catalog, CatalogService } from '../../core/services/catalog.service';
import { BudgetLine, planBudget } from '../../core/utils/ai-budget.utils';
import { roundMoney, sumMoney } from '../../core/utils/money.utils';
import {
  ChartCardComponent,
  ChartSeries,
} from '../../shared/components/chart-card/chart-card.component';
import { MoneyPipe } from '../../shared/pipes/money.pipe';

/**
 * مخطط الميزانية (الميزة 19). [الدليل: /ai/budget + تبويب الميزانية]
 * النموذج يقترح البنود وأوزانها فقط. الكود يوزّع الميزانية بدقة ويجد بدائل حقيقية أرخص.
 * يقبل budget و guests و type من الرابط (زر «خطّط بالذكاء الاصطناعي» في تبويب ميزانية الفعالية).
 */
@Component({
  selector: 'app-budget-planner-page',
  imports: [
    FormsModule,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
    TranslatePipe,
    MoneyPipe,
    ChartCardComponent,
  ],
  template: `
    <section class="container page">
      <a class="back" routerLink="/ai"
        ><mat-icon class="flip">arrow_forward</mat-icon> {{ 'ai.hub.title' | translate }}</a
      >
      <h1>{{ 'ai.tools.budget.title' | translate }}</h1>
      <p class="muted">{{ 'ai.budget.intro' | translate }}</p>

      <form class="controls" (ngSubmit)="plan()">
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>{{ 'ai.budget.total' | translate }}</mat-label>
          <input matInput type="number" min="1" [(ngModel)]="total" name="total" required />
        </mat-form-field>
        <mat-form-field appearance="outline" subscriptSizing="dynamic" class="small">
          <mat-label>{{ 'booking.guests' | translate }}</mat-label>
          <input matInput type="number" min="1" [(ngModel)]="guests" name="guests" required />
        </mat-form-field>
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>{{ 'ai.room.eventType' | translate }}</mat-label>
          <input matInput [(ngModel)]="eventType" name="eventType" maxlength="60" />
        </mat-form-field>
        <mat-form-field appearance="outline" subscriptSizing="dynamic" class="wide">
          <mat-label>{{ 'ai.budget.notes' | translate }}</mat-label>
          <input matInput [(ngModel)]="notes" name="notes" maxlength="300" />
        </mat-form-field>
        @if (busy()) {
          <span class="busy">
            <mat-spinner diameter="20" />
            {{ 'ai.thinking' | translate }}
            <button mat-button type="button" (click)="cancel()">
              {{ 'ai.cancel' | translate }}
            </button>
          </span>
        } @else {
          <button mat-flat-button type="submit" [disabled]="!valid()">
            <mat-icon>auto_awesome</mat-icon>
            {{ 'ai.budget.plan' | translate }}
          </button>
        }
      </form>

      @if (error()) {
        <p class="error">{{ error()! | translate }}</p>
      }

      @if (lines().length) {
        @if (advice()) {
          <p class="advice"><mat-icon>tips_and_updates</mat-icon> {{ advice() }}</p>
        }
        <div class="totals">
          <span
            >{{ 'ai.budget.total' | translate }}:
            <strong>{{ plannedTotal() | money }}</strong></span
          >
          <span
            >{{ 'ai.budget.cheapest' | translate }}:
            <strong>{{ cheapestTotal() | money }}</strong></span
          >
          @if (missing()) {
            <span class="warn">{{ 'ai.budget.missing' | translate: { n: missing() } }}</span>
          }
        </div>

        <div class="layout">
          <app-chart-card
            [title]="'ai.budget.split' | translate"
            type="doughnut"
            [labels]="chartLabels()"
            [series]="chartSeries()"
          />
          <ol class="lines">
            @for (l of lines(); track $index) {
              <li [class.nofit]="!l.fits">
                <div class="line-head">
                  <strong>{{ l.item }}</strong>
                  <span class="muted">× {{ l.quantity }}</span>
                  <span class="muted">{{
                    (l.rent ? 'ai.budget.rent' : 'ai.budget.buy') | translate
                  }}</span>
                  <span class="amount">{{ l.amount | money }}</span>
                </div>
                @if (l.note) {
                  <p class="muted note">{{ l.note }}</p>
                }
                @if (l.fits) {
                  <ul>
                    @for (a of l.alternatives; track a.product.id) {
                      <li>
                        <a [routerLink]="['/products', a.product.id]">{{ a.product.name }}</a>
                        <span class="muted"
                          >{{ a.unitPrice | money }} × {{ l.quantity }} =
                          {{ a.total | money }}</span
                        >
                      </li>
                    }
                  </ul>
                } @else {
                  <p class="warn small">{{ 'ai.budget.noFit' | translate }}</p>
                }
              </li>
            }
          </ol>
        </div>
        <p class="muted small">{{ 'ai.budget.disclaimer' | translate }}</p>
      } @else if (done()) {
        <p class="muted">{{ 'ai.budget.empty' | translate }}</p>
      }
    </section>
  `,
  styles: `
    .back {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      color: var(--primary);
      text-decoration: none;
    }
    .muted {
      color: var(--muted);
    }
    .small {
      font-size: 0.85rem;
    }
    .controls {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 12px;
      margin: 16px 0;
    }
    .controls .small {
      width: 120px;
    }
    .controls .wide {
      flex: 1;
      min-width: 220px;
    }
    .busy {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      color: var(--muted);
    }
    .error {
      color: var(--danger);
    }
    .advice {
      display: flex;
      gap: 8px;
      padding: 10px 12px;
      border-radius: 8px;
      background: var(--primary-soft);
    }
    .totals {
      display: flex;
      flex-wrap: wrap;
      gap: 20px;
      margin: 12px 0;
    }
    .warn {
      color: var(--warning);
    }
    .layout {
      display: grid;
      grid-template-columns: minmax(260px, 1fr) minmax(0, 2fr);
      gap: 16px;
      align-items: start;
    }
    @media (max-width: 800px) {
      .layout {
        grid-template-columns: 1fr;
      }
    }
    .lines {
      margin: 0;
      padding-inline-start: 20px;
      display: grid;
      gap: 12px;
    }
    .line-head {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 8px;
    }
    .amount {
      margin-inline-start: auto;
      font-weight: 700;
      color: var(--primary);
    }
    .nofit .amount {
      color: var(--warning);
    }
    .note {
      margin: 2px 0;
    }
    .lines ul {
      list-style: none;
      padding: 0;
      margin: 4px 0 0;
      display: grid;
      gap: 2px;
    }
    .lines ul li {
      display: flex;
      justify-content: space-between;
      gap: 8px;
    }
    .lines a {
      color: var(--primary);
      text-decoration: none;
    }
  `,
})
export class BudgetPlannerPage implements OnInit {
  private readonly ai = inject(AiFeaturesService);
  private readonly catalogService = inject(CatalogService);

  /** من الرابط (?budget=&guests=&type=). */
  readonly budget = input<string>();
  readonly guestsParam = input<string>(undefined, { alias: 'guests' });
  readonly type = input<string>();

  protected total: number | null = null;
  protected guests: number | null = null;
  protected eventType = '';
  protected notes = '';

  protected readonly busy = signal(false);
  protected readonly done = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly advice = signal('');
  protected readonly lines = signal<BudgetLine[]>([]);

  protected readonly plannedTotal = computed(() => sumMoney(this.lines().map((l) => l.amount)));
  protected readonly cheapestTotal = computed(() =>
    sumMoney(this.lines().map((l) => l.alternatives[0]?.total ?? 0)),
  );
  protected readonly missing = computed(() => this.lines().filter((l) => !l.fits).length);
  protected readonly chartLabels = computed(() => this.lines().map((l) => l.item));
  protected readonly chartSeries = computed<ChartSeries[]>(() => [
    { label: '', data: this.lines().map((l) => l.amount) },
  ]);

  private catalog: Catalog<Product> | null = null;
  private running?: Subscription;

  ngOnInit(): void {
    const b = Number(this.budget());
    const g = Number(this.guestsParam());
    if (b > 0) this.total = roundMoney(b);
    if (g > 0) this.guests = Math.round(g);
    if (this.type()) this.eventType = this.type()!;
  }

  protected valid(): boolean {
    return Number(this.total) > 0 && Number(this.guests) > 0;
  }

  protected plan(): void {
    if (!this.valid() || this.busy()) return;
    const total = roundMoney(Number(this.total));
    const guests = Math.round(Number(this.guests));
    this.busy.set(true);
    this.error.set(null);
    this.running = this.loadCatalog()
      .pipe(
        switchMap((catalog) =>
          this.ai
            .budgetLines(this.eventType.trim(), guests, this.notes.trim(), catalog.categories)
            .pipe(
              tap((res) => {
                this.advice.set(res.advice);
                this.lines.set(planBudget(total, res.lines, catalog.items, catalog.categories));
                this.done.set(true);
              }),
            ),
        ),
      )
      .subscribe({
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

  private loadCatalog(): Observable<Catalog<Product>> {
    if (this.catalog) return of(this.catalog);
    return this.catalogService.products().pipe(tap((c) => (this.catalog = c)));
  }
}
