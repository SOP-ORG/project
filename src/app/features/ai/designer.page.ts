import { Component, computed, DestroyRef, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { forkJoin, Observable, of, Subscription, switchMap, tap } from 'rxjs';
import { Product } from '../../core/models';
import { aiErrorKey, stripDataUrl } from '../../core/services/ai.service';
import { AiToolsService, EventDesign } from '../../core/services/ai-tools.service';
import { OrdersApiService, RentalsApiService } from '../../core/services/api';
import { availableForPeriod, availableForSale } from '../../core/services/availability.service';
import { CartService } from '../../core/services/cart.service';
import { Catalog, CatalogService } from '../../core/services/catalog.service';
import { pricingSnapshotOf } from '../../core/services/pricing.service';
import { ToastService } from '../../core/services/toast.service';
import { BudgetLineRaw } from '../../core/utils/ai-budget.utils';
import { layoutRoom, RoomLayout } from '../../core/utils/ai-layout.utils';
import { inferCategoryIds, rankProducts } from '../../core/utils/ai-shopping.utils';
import { addDays, todayLocal } from '../../core/utils/date.utils';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { RequirementsDraftComponent } from '../../shared/components/requirements-draft/requirements-draft.component';
import { loadAndDownscale } from './image-load';
import { canRent, rentDisplay } from '../../core/utils/rent-price.utils';

interface DesignLine extends BudgetLineRaw {
  products: Product[];
}

/**
 * مصمم الفعالية (الميزة 1). وصف حر وصورة اختيارية للمكان ← فكرة وألوان ومناطق توزيع
 * وقائمة احتياجات بالكميات، ولكل بند منتجات حقيقية تُضاف للسلة مباشرة. [الدليل: /ai/designer]
 * محسّن التوزيع: أبعاد القاعة + مناطق النموذج ← مخطط SVG يحسبه الكود (ai-layout.utils).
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
    RequirementsDraftComponent,
  ],
  template: `
    <section class="container page">
      <a class="back" routerLink="/ai"
        ><mat-icon class="flip">arrow_forward</mat-icon> {{ 'ai.hub.title' | translate }}</a
      >
      <h1>{{ 'ai.tools.designer.title' | translate }}</h1>
      <p class="muted">{{ 'ai.designer.intro' | translate }}</p>

      <form class="controls" (submit)="$event.preventDefault(); design()">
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
        <mat-form-field appearance="outline" subscriptSizing="dynamic"
          ><mat-label>{{ 'ai.room.eventType' | translate }}</mat-label
          ><input matInput [(ngModel)]="eventType" name="eventType" maxlength="60"
        /></mat-form-field>
        <mat-form-field appearance="outline" subscriptSizing="dynamic"
          ><mat-label>{{ 'ai.designer.preferredStyle' | translate }}</mat-label
          ><input matInput [(ngModel)]="preferredStyle" name="preferredStyle" maxlength="100"
        /></mat-form-field>
        <mat-form-field appearance="outline" subscriptSizing="dynamic"
          ><mat-label>{{ 'ai.designer.designBudget' | translate }}</mat-label
          ><input
            matInput
            type="number"
            min="1"
            max="10000000"
            [(ngModel)]="designBudget"
            name="designBudget"
        /></mat-form-field>
        <label class="upload">
          <input type="file" accept="image/*" (change)="pick($event)" hidden />
          <mat-icon>add_a_photo</mat-icon>
          {{ (image() ? 'ai.room.change' : 'ai.designer.photo') | translate }}
        </label>
        @if (image(); as src) {
          <span class="thumb">
            <img [src]="src" [alt]="'ai.room.photoAlt' | translate" />
            <button
              mat-icon-button
              type="button"
              [attr.aria-label]="'listing.delete' | translate"
              (click)="image.set(null)"
            >
              <mat-icon>close</mat-icon>
            </button>
          </span>
        }
        @if (busy()) {
          <span class="busy">
            <mat-spinner diameter="20" />{{ 'ai.thinking' | translate }}
            <button mat-button type="button" (click)="cancel()">
              {{ 'ai.cancel' | translate }}
            </button>
          </span>
        } @else {
          <button mat-flat-button type="submit" [disabled]="!validDesign()">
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

        <!-- محسّن توزيع القاعة: الأبعاد من المستخدم، والمخطط يحسبه الكود -->
        <div class="panel">
          <h2>{{ 'ai.designer.floorPlan' | translate }}</h2>
          <p class="muted small">{{ 'ai.designer.floorHint' | translate }}</p>
          <div class="controls">
            <mat-form-field appearance="outline" subscriptSizing="dynamic" class="narrow">
              <mat-label>{{ 'ai.designer.width' | translate }}</mat-label>
              <input
                matInput
                type="number"
                min="4"
                max="200"
                [ngModel]="widthM()"
                (ngModelChange)="widthM.set($event)"
                name="w"
              />
            </mat-form-field>
            <mat-form-field appearance="outline" subscriptSizing="dynamic" class="narrow">
              <mat-label>{{ 'ai.designer.length' | translate }}</mat-label>
              <input
                matInput
                type="number"
                min="4"
                max="200"
                [ngModel]="lengthM()"
                (ngModelChange)="lengthM.set($event)"
                name="l"
              />
            </mat-form-field>
            <mat-form-field appearance="outline" subscriptSizing="dynamic" class="narrow">
              <mat-label>{{ 'ai.designer.aisleWidth' | translate }}</mat-label>
              <input
                matInput
                type="number"
                min="1.2"
                max="3"
                step="0.1"
                [ngModel]="aisleWidth()"
                (ngModelChange)="aisleWidth.set($event)"
                name="aisle"
              />
            </mat-form-field>
            <mat-form-field appearance="outline" subscriptSizing="dynamic" class="narrow">
              <mat-label>{{ 'ai.designer.accessiblePlaces' | translate }}</mat-label>
              <input
                matInput
                type="number"
                min="0"
                max="20"
                step="1"
                [ngModel]="accessiblePlaces()"
                (ngModelChange)="accessiblePlaces.set($event)"
                name="accessible"
              />
            </mat-form-field>
          </div>
          <ul class="zones">
            @for (z of r.zones; track $index) {
              <li><span class="dot" [attr.data-k]="z.kind"></span>{{ z.name }} · {{ z.share }}%</li>
            }
          </ul>
          @if (plan(); as pl) {
            <figure class="floor">
              <svg
                [attr.viewBox]="'-0.5 -0.5 ' + (pl.width + 1) + ' ' + (pl.length + 2)"
                role="img"
                [attr.aria-label]="'ai.designer.floorPlan' | translate"
              >
                @for (z of pl.zones; track $index) {
                  <rect
                    class="zone"
                    [attr.data-k]="z.kind"
                    [attr.x]="z.x"
                    [attr.y]="z.y"
                    [attr.width]="z.w"
                    [attr.height]="z.h"
                  />
                }
                @for (t of pl.tables; track $index) {
                  <circle class="table" [attr.cx]="t.x" [attr.cy]="t.y" [attr.r]="t.r" />
                }
                <rect
                  class="aisle"
                  [attr.x]="pl.aisle.x"
                  [attr.y]="pl.aisle.y"
                  [attr.width]="pl.aisle.w"
                  [attr.height]="pl.aisle.h"
                />
                @for (a of pl.accessible; track $index) {
                  <rect
                    class="accessible-space"
                    [attr.x]="a.x"
                    [attr.y]="a.y"
                    [attr.width]="a.w"
                    [attr.height]="a.h"
                  />
                }
                @for (z of pl.zones; track $index) {
                  <text
                    class="label"
                    [attr.x]="z.x + z.w / 2"
                    [attr.y]="z.y + labelY(z.h, pl)"
                    [attr.font-size]="labelSize(pl)"
                  >
                    {{ z.name }}
                  </text>
                }
                <rect
                  class="outline"
                  x="0"
                  y="0"
                  [attr.width]="pl.width"
                  [attr.height]="pl.length"
                />
                <line
                  class="door"
                  [attr.x1]="pl.width / 2 - Math.min(1, pl.width / 8)"
                  [attr.x2]="pl.width / 2 + Math.min(1, pl.width / 8)"
                  [attr.y1]="pl.length"
                  [attr.y2]="pl.length"
                />
                <text
                  class="dims"
                  [attr.x]="pl.width / 2"
                  [attr.y]="pl.length + 1.2"
                  [attr.font-size]="labelSize(pl)"
                >
                  ▲ {{ 'ai.designer.entrance' | translate }}
                </text>
              </svg>
              <figcaption dir="ltr">{{ pl.width }} × {{ pl.length }} m</figcaption>
            </figure>
            <p [class]="pl.capacity >= guestCount() ? 'ok' : 'warn'" aria-live="polite">
              {{
                (pl.capacity >= guestCount() ? 'ai.designer.fits' : 'ai.designer.tooSmall')
                  | translate
                    : { tables: pl.tables.length, seats: pl.capacity, guests: guestCount() }
              }}
            </p>
            <p class="muted small">
              {{
                'ai.designer.accessSummary'
                  | translate: { width: pl.aisle.w, count: pl.accessible.length }
              }}
            </p>
            @if (pl.accessible.length < pl.accessibleRequested) {
              <p class="warn">{{ 'ai.designer.accessShortage' | translate }}</p>
            }
            <p class="muted small">{{ 'ai.designer.planningOnly' | translate }}</p>
          } @else {
            <p class="muted">{{ 'ai.designer.enterDims' | translate }}</p>
          }
        </div>

        <div class="panel">
          <h2>{{ 'ai.designer.needs' | translate }}</h2>
          <div class="controls">
            <mat-form-field appearance="outline" subscriptSizing="dynamic" class="narrow">
              <mat-label>{{ 'ai.designer.eventDate' | translate }}</mat-label>
              <input
                matInput
                type="date"
                [min]="minRentDate"
                [(ngModel)]="eventDate"
                name="eventDate"
              />
            </mat-form-field>
            <span class="muted small">{{ 'ai.designer.dateHint' | translate }}</span>
          </div>
          <ol>
            @for (l of lines(); track $index; let i = $index) {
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
                        <span class="buy">
                          <span class="muted">
                            @if (l.rent && rentOf(p); as rp) {
                              {{ rp.amount | money }} {{ rp.unit | translate }}
                            } @else if (p.salePrice) {
                              {{ p.salePrice | money }}
                            }
                          </span>
                          @if (added().has(i + ':' + p.id)) {
                            <span class="added"
                              ><mat-icon>check</mat-icon
                              >{{ 'ai.designer.inCart' | translate }}</span
                            >
                          } @else {
                            <button
                              mat-stroked-button
                              type="button"
                              [disabled]="adding() === p.id"
                              (click)="addToCart(l, p, i)"
                            >
                              <mat-icon>add_shopping_cart</mat-icon
                              >{{ 'ai.designer.addToCart' | translate }}
                            </button>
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
          @if (added().size) {
            <a mat-flat-button routerLink="/cart">
              <mat-icon>shopping_cart</mat-icon>{{ 'ai.designer.toCart' | translate }}
            </a>
          }
        </div>
        <app-requirements-draft [draft]="requirementDraft()" [eventId]="event()" />
        <a mat-stroked-button routerLink="/ai/budget" [queryParams]="{ guests, event: event() }">
          <mat-icon>savings</mat-icon>{{ 'ai.designer.toBudget' | translate }}
        </a>
      }
    </section>
  `,
  styleUrls: ['./ai-tool.scss', './designer.page.scss'],
})
export class DesignerPage {
  protected readonly rentOf = rentDisplay;
  readonly event = input<string>();
  private readonly ai = inject(AiToolsService);
  private readonly catalogService = inject(CatalogService);
  private readonly cart = inject(CartService);
  private readonly toast = inject(ToastService);
  private readonly rentalsApi = inject(RentalsApiService);
  private readonly ordersApi = inject(OrdersApiService);

  protected readonly Math = Math;
  protected description = '';
  protected guests = 50;
  protected eventType = '';
  protected preferredStyle = '';
  protected designBudget: number | null = null;
  protected validDesign(): boolean {
    return (
      this.description.trim().length >= 10 &&
      Number.isInteger(this.guests) &&
      this.guests > 0 &&
      this.guests <= 5000 &&
      (this.designBudget === null ||
        (Number.isFinite(this.designBudget) &&
          this.designBudget > 0 &&
          this.designBudget <= 10000000))
    );
  }
  protected readonly image = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly result = signal<EventDesign | null>(null);
  protected readonly lines = signal<DesignLine[]>([]);
  protected readonly requirementDraft = computed(() =>
    this.lines()
      .filter((l) => l.products.length)
      .map((l) => ({ title: l.item, quantity: l.quantity, categoryId: l.products[0].categoryId })),
  );

  // ===== محسّن التوزيع: الأبعاد بالمتر، والمخطط يُعاد حسابه فور تغييرها =====
  protected readonly widthM = signal<number | null>(null);
  protected readonly lengthM = signal<number | null>(null);
  protected readonly aisleWidth = signal(1.5);
  protected readonly accessiblePlaces = signal(2);
  /** عدد الضيوف الذي صُمّم عليه الاقتراح (لا يتغير بتعديل الحقل بعده). */
  protected readonly guestCount = signal(50);
  protected readonly plan = computed<RoomLayout | null>(() => {
    const r = this.result();
    const w = Number(this.widthM());
    const l = Number(this.lengthM());
    if (
      !r ||
      !(w >= 4 && w <= 200) ||
      !(l >= 4 && l <= 200) ||
      !(this.aisleWidth() >= 1.2 && this.aisleWidth() <= 3) ||
      !Number.isInteger(this.accessiblePlaces()) ||
      this.accessiblePlaces() < 0 ||
      this.accessiblePlaces() > 20
    )
      return null;
    return layoutRoom(w, l, r.zones, this.guestCount(), {
      aisleWidth: this.aisleWidth(),
      accessiblePlaces: this.accessiblePlaces(),
    });
  });

  // ===== السلة: التأجير ليوم الفعالية (من الغد على الأقل، مثل صفحة المنتج) =====
  protected readonly minRentDate = addDays(todayLocal(), 1);
  protected eventDate = '';
  protected readonly added = signal(new Set<string>());
  protected readonly adding = signal<string | null>(null);

  private catalog: Catalog<Product> | null = null;
  private running?: Subscription;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.running?.unsubscribe());
  }

  protected labelSize(pl: RoomLayout): number {
    return Math.max(0.45, Math.min(pl.width, pl.length) * 0.045);
  }

  /** اسم المنطقة في أعلاها (فوق الطاولات) إن كانت عالية، وفي منتصفها إن كانت شريطاً ضيقاً. */
  protected labelY(h: number, pl: RoomLayout): number {
    const size = this.labelSize(pl);
    return h > size * 3 ? size * 0.9 : h / 2;
  }

  protected async pick(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      this.error.set('ai.room.notImage');
      return;
    }
    try {
      this.image.set(await loadAndDownscale(file));
      this.error.set(null);
    } catch {
      this.error.set('ai.room.notImage');
    }
  }

  protected design(): void {
    if (this.busy() || !this.validDesign()) return;
    const guests = Math.max(1, Math.round(Number(this.guests)));
    const image = this.image();
    this.busy.set(true);
    this.error.set(null);
    this.running = this.loadCatalog()
      .pipe(
        switchMap((catalog) =>
          this.ai
            .eventDesign(
              this.description.trim(),
              guests,
              catalog.categories,
              image ? stripDataUrl(image) : undefined,
              {
                eventType: this.eventType.trim(),
                style: this.preferredStyle.trim(),
                budget: this.designBudget,
              },
            )
            .pipe(
              tap((r) => {
                this.guestCount.set(guests);
                this.added.set(new Set());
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

  /**
   * يضيف المنتج للسلة بكمية البند (أو المتاح إن كان أقل). التأجير ليوم الفعالية،
   * والشراء إن كان المنتج لا يؤجَّر. نفس فحوص صفحة المنتج: المتاح ناقص ما في السلة.
   */
  protected addToCart(l: DesignLine, p: Product, index: number): void {
    const rent = l.rent && canRent(p);
    const buy = !rent && p.offerType !== 'rent' && !!p.salePrice;
    const date = this.eventDate;
    if (!rent && !buy) {
      this.toast.error('ai.designer.notAvailable');
      return;
    }
    if (rent && (!date || date < this.minRentDate)) {
      this.toast.error('ai.designer.needDate');
      return;
    }
    this.adding.set(p.id);
    forkJoin({
      rentals: this.rentalsApi.getAll({ productId: p.id }),
      orders: this.ordersApi.getAll({ companyId: p.companyId }),
    }).subscribe({
      next: ({ rentals, orders }) => {
        this.adding.set(null);
        const available = rent
          ? availableForPeriod(p, rentals, orders, date, date)
          : availableForSale(p, rentals, orders);
        const key = rent ? `rent:${p.id}:${date}:${date}` : `buy:${p.id}`;
        const inCart = this.cart.items().find((i) => i.key === key)?.quantity ?? 0;
        const quantity = Math.min(l.quantity, available - inCart);
        if (quantity < 1) {
          this.toast.error('validation.maxQuantity', { max: Math.max(0, available - inCart) });
          return;
        }
        const base = {
          productId: p.id,
          companyId: p.companyId,
          name: p.name,
          image: p.images[0],
          quantity,
          deliveryCompanyIds: p.deliveryCompanyIds,
          setupFee: p.setupFee ?? 0,
        };
        this.cart.add(
          rent
            ? {
                ...base,
                kind: 'rent',
                startDate: date,
                endDate: date,
                pricing: pricingSnapshotOf(p),
              }
            : { ...base, kind: 'buy', unitPrice: p.salePrice!, setup: false },
        );
        // لكل بند علامته: نفس المنتج قد يظهر تحت بندين (تأجير لأحدهما وشراء للآخر)
        this.added.update((s) => new Set([...s, index + ':' + p.id]));
        if (quantity < l.quantity) {
          this.toast.success('ai.designer.addedPartial', { n: quantity, want: l.quantity });
        } else {
          this.toast.success('cart.added');
        }
      },
      error: () => {
        this.adding.set(null);
        this.toast.error('ai.errors.failed');
      },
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
