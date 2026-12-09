import { Component, inject, signal } from '@angular/core';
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
import { AiFeaturesService, EventDesign } from '../../core/services/ai-features.service';
import { Catalog, CatalogService } from '../../core/services/catalog.service';
import { BudgetLineRaw } from '../../core/utils/ai-budget.utils';
import { inferCategoryIds, rankProducts } from '../../core/utils/ai-shopping.utils';
import { MoneyPipe } from '../../shared/pipes/money.pipe';

interface DesignLine extends BudgetLineRaw {
  products: Product[];
}

/**
 * مصمم الفعالية (الميزة 1). وصف حر ← فكرة وألوان وتوزيع ونصائح وقائمة احتياجات،
 * ولكل بند منتجات حقيقية من المنصّة. [الدليل: /ai/designer]
 */
@Component({
  selector: 'app-designer-page',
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
  ],
  template: `
    <section class="container page">
      <a class="back" routerLink="/ai"
        ><mat-icon class="flip">arrow_forward</mat-icon> {{ 'ai.hub.title' | translate }}</a
      >
      <h1>{{ 'ai.tools.designer.title' | translate }}</h1>
      <p class="muted">{{ 'ai.designer.intro' | translate }}</p>

      <form class="controls" (ngSubmit)="design()">
        <mat-form-field appearance="outline" subscriptSizing="dynamic" class="grow">
          <mat-label>{{ 'ai.designer.describe' | translate }}</mat-label>
          <textarea
            matInput
            rows="3"
            [(ngModel)]="description"
            name="description"
            maxlength="600"
            [placeholder]="'ai.designer.placeholder' | translate"
          ></textarea>
        </mat-form-field>
        <mat-form-field appearance="outline" subscriptSizing="dynamic" class="narrow">
          <mat-label>{{ 'booking.guests' | translate }}</mat-label>
          <input matInput type="number" min="1" [(ngModel)]="guests" name="guests" />
        </mat-form-field>
        @if (busy()) {
          <span class="busy">
            <mat-spinner diameter="20" />{{ 'ai.thinking' | translate }}
            <button mat-button type="button" (click)="cancel()">
              {{ 'ai.cancel' | translate }}
            </button>
          </span>
        } @else {
          <button
            mat-flat-button
            type="submit"
            [disabled]="description.trim().length < 10 || !(guests > 0)"
          >
            <mat-icon>auto_awesome</mat-icon>{{ 'ai.designer.go' | translate }}
          </button>
        }
      </form>

      @if (error()) {
        <p class="error">{{ error()! | translate }}</p>
      }

      @if (result(); as r) {
        <div class="grid2">
          <div class="panel">
            <h2>{{ 'ai.designer.theme' | translate }}</h2>
            <p class="highlight">{{ r.theme }}</p>
            @if (r.colors.length) {
              <div class="chips">
                @for (c of r.colors; track c) {
                  <span class="chip">{{ c }}</span>
                }
              </div>
            }
          </div>
          <div class="panel">
            <h2>{{ 'ai.designer.layout' | translate }}</h2>
            <p>{{ r.layout }}</p>
            @if (r.tips.length) {
              <ul>
                @for (t of r.tips; track t) {
                  <li>{{ t }}</li>
                }
              </ul>
            }
          </div>
        </div>
        <div class="panel">
          <h2>{{ 'ai.designer.needs' | translate }}</h2>
          <ol>
            @for (l of lines(); track $index) {
              <li>
                <strong>{{ l.item }}</strong> × {{ l.quantity }}
                <span class="muted"
                  >· {{ (l.rent ? 'ai.budget.rent' : 'ai.budget.buy') | translate }}</span
                >
                @if (l.note) {
                  <div class="muted small">{{ l.note }}</div>
                }
                @if (l.products.length) {
                  <ul class="products">
                    @for (p of l.products; track p.id) {
                      <li>
                        <a [routerLink]="['/products', p.id]">{{ p.name }}</a>
                        <span class="muted">
                          @if (l.rent && p.dailyPrice) {
                            {{ p.dailyPrice | money }} {{ 'price.perDay' | translate }}
                          } @else if (p.salePrice) {
                            {{ p.salePrice | money }}
                          }
                        </span>
                      </li>
                    }
                  </ul>
                } @else {
                  <div class="muted small">{{ 'ai.room.noProducts' | translate }}</div>
                }
              </li>
            }
          </ol>
        </div>
        <a mat-stroked-button routerLink="/ai/budget" [queryParams]="{ guests }">
          <mat-icon>savings</mat-icon>{{ 'ai.designer.toBudget' | translate }}
        </a>
      }
    </section>
  `,
  styleUrl: './ai-tool.scss',
})
export class DesignerPage {
  private readonly ai = inject(AiFeaturesService);
  private readonly catalogService = inject(CatalogService);

  protected description = '';
  protected guests = 50;
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly result = signal<EventDesign | null>(null);
  protected readonly lines = signal<DesignLine[]>([]);
  private catalog: Catalog<Product> | null = null;
  private running?: Subscription;

  protected design(): void {
    if (this.busy()) return;
    const guests = Math.max(1, Math.round(Number(this.guests)));
    this.busy.set(true);
    this.error.set(null);
    this.running = this.loadCatalog()
      .pipe(
        switchMap((catalog) =>
          this.ai.eventDesign(this.description.trim(), guests, catalog.categories).pipe(
            tap((r) => {
              this.result.set(r);
              this.lines.set(
                r.lines.map((l) => ({
                  ...l,
                  products: rankProducts(
                    catalog.items,
                    {
                      reply: '',
                      keywords: l.keywords,
                      categoryIds: inferCategoryIds(l.keywords, catalog.categories),
                      maxPrice: null,
                      offer: l.rent ? 'rent' : 'any',
                      quantity: null,
                    },
                    3,
                  ),
                })),
              );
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
