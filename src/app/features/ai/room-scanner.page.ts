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
import { aiErrorKey, stripDataUrl } from '../../core/services/ai.service';
import { AiFeaturesService } from '../../core/services/ai-features.service';
import { Catalog, CatalogService } from '../../core/services/catalog.service';
import { RoomPlacement, RoomPlan } from '../../core/utils/ai-room.utils';
import { inferCategoryIds, rankProducts } from '../../core/utils/ai-shopping.utils';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { loadAndDownscale } from './image-load';

interface PlacementView extends RoomPlacement {
  products: Product[];
}

/**
 * ماسح القاعة (الميزة 9). [الدليل: /ai/room-scanner]
 * الصورة تُصغَّر على Canvas قبل الإرسال لنموذج الرؤية. النموذج يعطي مواضع نسبية،
 * والكود يرسم العلامات فوق الصورة ويجلب منتجات حقيقية لكل قطعة.
 */
@Component({
  selector: 'app-room-scanner-page',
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
      <h1>{{ 'ai.tools.roomScanner.title' | translate }}</h1>
      <p class="muted">{{ 'ai.room.intro' | translate }}</p>

      <div class="controls">
        <label class="upload">
          <input type="file" accept="image/*" (change)="pick($event)" hidden />
          <mat-icon>add_a_photo</mat-icon>
          {{ (image() ? 'ai.room.change' : 'ai.room.upload') | translate }}
        </label>
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>{{ 'ai.room.eventType' | translate }}</mat-label>
          <input matInput [(ngModel)]="eventType" name="eventType" maxlength="60" />
        </mat-form-field>
        <mat-form-field appearance="outline" subscriptSizing="dynamic" class="small">
          <mat-label>{{ 'booking.guests' | translate }}</mat-label>
          <input matInput type="number" min="1" [(ngModel)]="guests" name="guests" />
        </mat-form-field>
        @if (busy()) {
          <span class="busy">
            <mat-spinner diameter="20" />
            {{ 'ai.room.analyzing' | translate }}
            <button mat-button (click)="cancel()">{{ 'ai.cancel' | translate }}</button>
          </span>
        } @else {
          <button mat-flat-button [disabled]="!image()" (click)="analyze()">
            <mat-icon>auto_awesome</mat-icon>
            {{ 'ai.room.analyze' | translate }}
          </button>
        }
      </div>

      @if (error()) {
        <p class="error">{{ error()! | translate }}</p>
      }

      @if (image(); as src) {
        <div class="result">
          <div class="photo">
            <img [src]="src" [alt]="'ai.room.photoAlt' | translate" />
            @for (p of placements(); track $index) {
              <span
                class="marker"
                [style.left.%]="p.x * 100"
                [style.top.%]="p.y * 100"
                [attr.title]="p.item"
                >{{ $index + 1 }}</span
              >
            }
          </div>

          @if (plan(); as pl) {
            <div class="plan">
              @if (pl.summary) {
                <p class="summary">{{ pl.summary }}</p>
              }
              @if (!placements().length) {
                <p class="muted">{{ 'ai.room.nothing' | translate }}</p>
              }
              <ol>
                @for (p of placements(); track $index) {
                  <li>
                    <strong>{{ p.item }}</strong> × {{ p.quantity }}
                    <p class="muted">{{ p.reason }}</p>
                    @if (p.products.length) {
                      <ul class="products">
                        @for (prod of p.products; track prod.id) {
                          <li>
                            <a [routerLink]="['/products', prod.id]">{{ prod.name }}</a>
                            <span class="muted">
                              @if (prod.dailyPrice) {
                                {{ prod.dailyPrice | money }} {{ 'price.perDay' | translate }}
                              } @else if (prod.salePrice) {
                                {{ prod.salePrice | money }}
                              }
                            </span>
                          </li>
                        }
                      </ul>
                    } @else {
                      <p class="muted small-text">{{ 'ai.room.noProducts' | translate }}</p>
                    }
                  </li>
                }
              </ol>
            </div>
          }
        </div>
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
    .controls {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 12px;
      margin: 16px 0;
    }
    .small {
      width: 120px;
    }
    .upload {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 10px 16px;
      border: 1px dashed var(--primary);
      border-radius: var(--radius);
      color: var(--primary);
      cursor: pointer;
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
    .result {
      display: grid;
      grid-template-columns: minmax(0, 3fr) minmax(260px, 2fr);
      gap: 16px;
      align-items: start;
    }
    @media (max-width: 800px) {
      .result {
        grid-template-columns: 1fr;
      }
    }
    .photo {
      position: relative;
      border-radius: var(--radius);
      overflow: hidden;
      border: 1px solid var(--border);
    }
    .photo img {
      display: block;
      width: 100%;
    }
    /* الإحداثيات من النموذج بالنسبة للصورة نفسها (يسار ← يمين) في كل اللغات */
    .marker {
      position: absolute;
      transform: translate(-50%, -50%);
      width: 28px;
      height: 28px;
      border-radius: 50%;
      display: grid;
      place-items: center;
      background: var(--primary);
      color: var(--on-primary);
      font-weight: 700;
      box-shadow: 0 0 0 3px var(--surface);
    }
    .plan {
      display: grid;
      gap: 8px;
    }
    .summary {
      margin: 0;
      padding: 10px 12px;
      border-radius: 8px;
      background: var(--primary-soft);
    }
    ol {
      margin: 0;
      padding-inline-start: 20px;
      display: grid;
      gap: 12px;
    }
    li p {
      margin: 2px 0;
    }
    .products {
      list-style: none;
      padding: 0;
      margin: 4px 0 0;
      display: grid;
      gap: 2px;
    }
    .products li {
      display: flex;
      justify-content: space-between;
      gap: 8px;
    }
    .products a {
      color: var(--primary);
      text-decoration: none;
    }
    .small-text {
      font-size: 0.85rem;
    }
  `,
})
export class RoomScannerPage {
  private readonly ai = inject(AiFeaturesService);
  private readonly catalogService = inject(CatalogService);

  protected readonly image = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly plan = signal<RoomPlan | null>(null);
  protected readonly placements = signal<PlacementView[]>([]);
  protected eventType = '';
  protected guests: number | null = null;

  private catalog: Catalog<Product> | null = null;
  private running?: Subscription;

  protected async pick(event: Event): Promise<void> {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    this.error.set(null);
    this.plan.set(null);
    this.placements.set([]);
    if (!file.type.startsWith('image/')) {
      this.error.set('ai.room.notImage');
      return;
    }
    try {
      this.image.set(await loadAndDownscale(file));
    } catch {
      this.error.set('ai.room.notImage');
    }
  }

  protected analyze(): void {
    const src = this.image();
    if (!src) return;
    this.busy.set(true);
    this.error.set(null);
    const guests = this.guests && this.guests > 0 ? Math.round(this.guests) : null;
    this.running = this.ai
      .roomPlan(stripDataUrl(src), this.eventType.trim(), guests)
      .pipe(
        switchMap((plan) =>
          this.loadCatalog().pipe(
            tap((catalog) => {
              this.plan.set(plan);
              this.placements.set(
                plan.placements.map((p) => ({
                  ...p,
                  products: rankProducts(
                    catalog.items,
                    {
                      reply: '',
                      keywords: p.keywords,
                      categoryIds: inferCategoryIds(p.keywords, catalog.categories),
                      maxPrice: null,
                      offer: 'any',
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
