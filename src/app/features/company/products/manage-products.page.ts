import { Component, computed, effect, inject, OnInit, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { Product } from '../../../core/models';
import { AuthService } from '../../../core/services/auth.service';
import { ListingService } from '../../../core/services/listing.service';
import { ToastService } from '../../../core/services/toast.service';
import { flowErrorKey } from '../../../core/utils/request.utils';
import { openConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { KitPagerComponent } from '../../../shared/admin-kit/kit-pager.component';
import { openQrLabel } from '../../../shared/components/qr-label/qr-label-dialog.component';
import { ImageFallbackDirective } from '../../../shared/directives/image-fallback.directive';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';
import { sampleProductImage, productDisplayName } from './sample-product-display';
import { rentRates } from '../../../core/utils/rent-price.utils';

/** منتجات الشركة: بحث، إضافة، تعديل، ملصق QR، حذف. [الدليل: ManageProductsPage] */
@Component({
  selector: 'app-manage-products-page',
  imports: [
    RouterLink,
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
    TranslatePipe,
    MoneyPipe,
    ImageFallbackDirective,
    EmptyStateComponent,
    KitPagerComponent,
  ],
  template: `
    <header class="dashboard-page-header">
      <h2>{{ 'listing.productsTitle' | translate }}</h2>
      <div class="tools">
        <label class="search">
          <mat-icon>search</mat-icon>
          <input
            #query
            type="search"
            [attr.aria-label]="'listing.search' | translate"
            [placeholder]="'common.search' | translate"
            [value]="q()"
            (input)="q.set(query.value)"
          />
        </label>
        <a mat-flat-button class="add" routerLink="new">
          <mat-icon>add</mat-icon>{{ 'listing.addProduct' | translate }}
        </a>
      </div>
    </header>

    @if (loaded()) {
      <div class="catalog">
        <aside class="card filters">
          <label for="product-offer">{{ 'listing.offerType' | translate }}</label>
          <select id="product-offer" #offers [value]="offer()" (change)="offer.set(offers.value)">
            <option value="">{{ 'common.all' | translate }}</option>
            @for (type of offerTypes; track type) {
              <option [value]="type">{{ 'offer.' + type | translate }}</option>
            }
          </select>
        </aside>

        <section class="results" [attr.aria-label]="'listing.productsTitle' | translate">
          <p class="result-count" aria-live="polite">
            {{ 'listing.productsTitle' | translate }} · {{ visible().length }}
          </p>
          <div class="product-grid">
            @for (p of paged(); track p.id) {
              @let title = productDisplayName(p.name);
              @let illustration = sampleProductImage(p.name);
              <article class="card product">
                <a class="preview" [routerLink]="['/products', p.id]" [attr.aria-label]="title">
                  <img
                    appImageFallback
                    [src]="illustration || p.images[0] || 'images/placeholder.svg'"
                    alt=""
                    loading="lazy"
                  />
                  @if (illustration) {
                    <span class="photo-note">{{ 'listing.samplePhoto' | translate }}</span>
                  }
                </a>
                <div class="info">
                  <h3>
                    <a [routerLink]="['/products', p.id]"
                      ><bdi>{{ title }}</bdi></a
                    >
                  </h3>
                  <p class="muted">{{ 'offer.' + p.offerType | translate }}</p>
                  <p class="prices">
                    @if (p.offerType !== 'rent' && p.salePrice) {
                      <span>{{ 'listing.sale' | translate }} {{ p.salePrice | money }}</span>
                    }
                    @for (r of ratesOf(p); track r.unit) {
                      <span>{{ r.amount | money }} {{ r.label | translate }}</span>
                    }
                  </p>
                  <p class="muted">
                    {{
                      'listing.stock' | translate: { total: p.totalQuantity, sold: p.soldQuantity }
                    }}
                    @if (p.ratingCount) {
                      · ★ {{ p.ratingAvg.toFixed(1) }} ({{ p.ratingCount }})
                    }
                  </p>
                </div>
                <div class="actions">
                  <a
                    mat-icon-button
                    [routerLink]="[p.id, 'edit']"
                    [matTooltip]="'listing.edit' | translate"
                    [attr.aria-label]="'listing.edit' | translate"
                  >
                    <mat-icon>edit</mat-icon>
                  </a>
                  <button
                    mat-icon-button
                    [matTooltip]="'listing.delete' | translate"
                    [attr.aria-label]="'listing.delete' | translate"
                    [disabled]="busyId() === p.id"
                    (click)="remove(p)"
                  >
                    <mat-icon>delete_outline</mat-icon>
                  </button>
                  <button
                    mat-icon-button
                    class="qr-action"
                    [matTooltip]="'listing.qr' | translate"
                    [attr.aria-label]="'listing.qr' | translate"
                    (click)="qr(p)"
                  >
                    <mat-icon>qr_code_2</mat-icon>
                  </button>
                </div>
              </article>
            } @empty {
              <app-empty-state
                icon="inventory_2"
                [message]="q() || offer() ? 'listing.noMatch' : 'listing.noProducts'"
              >
                @if (!q() && !offer()) {
                  <a mat-flat-button routerLink="new">{{ 'listing.addProduct' | translate }}</a>
                }
              </app-empty-state>
            }
          </div>
          <app-kit-pager [total]="visible().length" [pageSize]="pageSize" [(page)]="page" />
        </section>
      </div>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: 20px;
      container-type: inline-size;
      max-inline-size: 1360px;
      margin-inline: auto;
    }
    .tools {
      --control-size: 46px;
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
      min-inline-size: 0;
      max-inline-size: 100%;
    }
    .search,
    .add {
      box-sizing: border-box;
      min-block-size: var(--control-size);
      border-radius: var(--radius-sm);
    }
    .search {
      display: flex;
      align-items: center;
      gap: 8px;
      flex: 1 1 160px;
      min-inline-size: 0;
      padding-inline: 12px;
      border: 1px solid var(--field-border);
      background: var(--surface);
      color: var(--muted);
    }
    .search:focus-within {
      outline: 2px solid var(--accent);
      outline-offset: 2px;
    }
    .search mat-icon {
      flex: none;
    }
    .search input {
      inline-size: 100%;
      min-inline-size: 0;
      border: 0;
      outline: 0;
      color: var(--text);
      background: transparent;
      font: inherit;
    }
    .search input::placeholder {
      color: var(--muted);
      text-overflow: ellipsis;
    }
    .catalog {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 152px;
      grid-template-areas: 'results filters';
      align-items: start;
      gap: 16px;
    }
    :host:dir(rtl) .catalog {
      grid-template-columns: 152px minmax(0, 1fr);
      grid-template-areas: 'filters results';
    }
    .filters {
      grid-area: filters;
    }
    .results {
      grid-area: results;
      min-inline-size: 0;
    }
    .filters,
    .product {
      border: 1px solid var(--border);
      border-radius: var(--radius);
    }
    .filters {
      display: grid;
      gap: 8px;
      padding: 14px;
      font-size: 0.875rem;
    }
    .filters select {
      min-inline-size: 0;
      inline-size: 100%;
      padding: 8px;
      border: 1px solid var(--field-border);
      border-radius: var(--radius-sm);
      background: var(--surface);
      color: var(--text);
      font: inherit;
    }
    .result-count {
      margin: 0 0 10px;
      color: var(--muted);
      font-size: 0.875rem;
    }
    .product-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 200px), 1fr));
      gap: 12px;
    }
    .product-grid app-empty-state {
      grid-column: 1 / -1;
    }
    .product {
      display: flex;
      flex-direction: column;
      gap: 8px;
      min-inline-size: 0;
      padding: 8px;
    }
    .preview {
      position: relative;
      display: block;
      aspect-ratio: 3 / 2;
      border-radius: var(--radius-sm);
      background: var(--neutral-soft);
      overflow: hidden;
    }
    .photo-note {
      position: absolute;
      inset-block-end: 6px;
      inset-inline-start: 6px;
      padding: 3px 6px;
      border-radius: 999px;
      background: var(--surface);
      color: var(--muted);
      font-size: 0.7rem;
    }
    .preview img {
      display: block;
      inline-size: 100%;
      block-size: 100%;
      object-fit: contain;
    }
    .info {
      display: grid;
      gap: 4px;
      padding-inline: 5px;
      overflow-wrap: anywhere;
    }
    h3,
    p {
      margin: 0;
    }
    h3 {
      font-size: 1rem;
    }
    h3 a {
      color: inherit;
      text-decoration: none;
    }
    h3 a:is(:hover, :focus-visible) {
      color: var(--accent-ink, var(--text));
    }
    .info p {
      font-size: 0.8rem;
    }
    .prices {
      display: flex;
      flex-wrap: wrap;
      gap: 4px 8px;
      font-weight: 700;
    }
    .prices:empty {
      display: none;
    }
    .actions {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 2px;
      margin-block-start: auto;
      padding: 3px;
      border-block-start: 1px solid var(--border);
    }
    .actions .mat-mdc-icon-button {
      display: grid;
      place-items: center;
      inline-size: 36px;
      block-size: 36px;
      padding: 0;
    }
    .actions mat-icon {
      inline-size: 18px;
      block-size: 18px;
      font-size: 18px;
    }
    .actions .qr-action {
      margin-inline-start: auto;
      color: var(--accent-ink);
    }
    @container (max-width: 590px) {
      .catalog,
      :host:dir(rtl) .catalog {
        grid-template-columns: minmax(0, 1fr);
        grid-template-areas: 'filters' 'results';
      }
    }
  `,
})
export class ManageProductsPage implements OnInit {
  protected readonly ratesOf = rentRates;
  private readonly auth = inject(AuthService);
  private readonly listings = inject(ListingService);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(ToastService);

  protected readonly products = signal<Product[]>([]);
  protected readonly loaded = signal(false);
  protected readonly busyId = signal<string | null>(null);
  protected readonly q = signal('');
  protected readonly offer = signal('');
  protected readonly pageSize = 8;
  protected readonly page = signal(1);
  protected readonly productDisplayName = productDisplayName;
  protected readonly sampleProductImage = sampleProductImage;
  protected readonly offerTypes: Product['offerType'][] = ['sale', 'rent', 'both'];

  protected readonly visible = computed(() => {
    const q = this.q().trim().toLowerCase();
    const offer = this.offer();
    return this.products().filter((p) => {
      if (offer && p.offerType !== offer) return false;
      if (!q) return true;
      return [p.name, productDisplayName(p.name), ...p.keywords]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  });
  protected readonly paged = computed(() => {
    const start = (this.page() - 1) * this.pageSize;
    return this.visible().slice(start, start + this.pageSize);
  });

  constructor() {
    effect(() => {
      this.visible();
      this.page.set(1);
    });
  }

  ngOnInit(): void {
    const me = this.auth.currentUser();
    if (!me) return;
    this.listings.myProducts(me.id).subscribe({
      next: (list) => {
        this.products.set(list);
        this.loaded.set(true);
      },
      error: () => this.loaded.set(true),
    });
  }

  protected qr(p: Product): void {
    openQrLabel(this.dialog, { code: p.qrCode, name: productDisplayName(p.name) });
  }

  protected remove(p: Product): void {
    openConfirmDialog(this.dialog, {
      title: 'listing.deleteTitle',
      message: 'listing.deleteMessage',
      confirmText: 'listing.delete',
      danger: true,
    }).subscribe((ok) => {
      if (!ok) return;
      this.busyId.set(p.id);
      this.listings.deleteProduct(p).subscribe({
        next: () => {
          this.products.update((list) => list.filter((x) => x.id !== p.id));
          this.busyId.set(null);
          this.toast.success('listing.deleted');
        },
        error: (err: unknown) => {
          this.busyId.set(null);
          this.toast.error(flowErrorKey(err));
        },
      });
    });
  }
}
