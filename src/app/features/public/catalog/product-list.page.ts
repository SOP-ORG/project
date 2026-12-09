import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { TranslatePipe } from '@ngx-translate/core';
import { Product } from '../../../core/models';
import { Catalog, CatalogService, matchesText } from '../../../core/services/catalog.service';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import {
  ItemCardComponent,
  ItemCardPrice,
} from '../../../shared/components/item-card/item-card.component';
import { CategoryNamePipe } from '../../../shared/pipes/category-name.pipe';

type OfferFilter = 'all' | 'sale' | 'rent';
type Sort = 'newest' | 'priceAsc' | 'priceDesc' | 'rating';

const PAGE_SIZE = 12;

/** أقل سعر ظاهر للمنتج، للترتيب. */
function displayPrice(p: Product): number {
  return Math.min(p.salePrice ?? Infinity, p.dailyPrice ?? Infinity);
}

/** قائمة المنتجات + الفلاتر. [الدليل: صفحة 6] */
@Component({
  selector: 'app-product-list-page',
  imports: [
    FormsModule,
    MatButtonModule,
    MatButtonToggleModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatIconModule,
    TranslatePipe,
    CategoryNamePipe,
    ItemCardComponent,
    EmptyStateComponent,
  ],
  template: `
    <section class="container page">
      <header class="page-head">
        <h1>{{ 'catalog.productsTitle' | translate }}</h1>
        <p class="muted">{{ 'catalog.productsSubtitle' | translate }}</p>
      </header>

      <div class="filters">
        <mat-form-field appearance="outline" subscriptSizing="dynamic" class="search">
          <mat-icon matPrefix>search</mat-icon>
          <input
            matInput
            [placeholder]="'catalog.searchPlaceholder' | translate"
            [(ngModel)]="text"
          />
        </mat-form-field>
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>{{ 'catalog.category' | translate }}</mat-label>
          <mat-select [(ngModel)]="categoryId">
            <mat-option value="">{{ 'common.all' | translate }}</mat-option>
            @for (c of catalog()?.categories ?? []; track c.id) {
              <mat-option [value]="c.id">{{ c | categoryName }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>{{ 'catalog.sort' | translate }}</mat-label>
          <mat-select [(ngModel)]="sort">
            @for (s of sorts; track s) {
              <mat-option [value]="s">{{ 'catalog.sort_' + s | translate }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
        <mat-button-toggle-group
          class="segmented"
          hideSingleSelectionIndicator
          [(ngModel)]="offer"
          [attr.aria-label]="'catalog.offerType' | translate"
        >
          <mat-button-toggle value="all">{{ 'common.all' | translate }}</mat-button-toggle>
          <mat-button-toggle value="sale">{{ 'offer.sale' | translate }}</mat-button-toggle>
          <mat-button-toggle value="rent">{{ 'offer.rent' | translate }}</mat-button-toggle>
        </mat-button-toggle-group>
      </div>

      @if (catalog()) {
        <div class="results-bar">
          <p class="result-count">
            {{ 'catalog.resultCount' | translate: { n: filtered().length } }}
          </p>
          @if (hasFilters()) {
            <div class="active-filters">
              @if (text().trim()) {
                <button type="button" class="filter-chip" (click)="text.set('')">
                  <mat-icon>search</mat-icon>{{ text().trim() }}<mat-icon>close</mat-icon>
                </button>
              }
              @if (selectedCategory(); as c) {
                <button type="button" class="filter-chip" (click)="categoryId.set('')">
                  {{ c | categoryName }}<mat-icon>close</mat-icon>
                </button>
              }
              @if (offer() !== 'all') {
                <button type="button" class="filter-chip" (click)="offer.set('all')">
                  {{ 'offer.' + offer() | translate }}<mat-icon>close</mat-icon>
                </button>
              }
              <button mat-button type="button" class="clear" (click)="clearFilters()">
                <mat-icon>filter_alt_off</mat-icon>{{ 'catalog.clearFilters' | translate }}
              </button>
            </div>
          }
        </div>
        <div class="grid">
          @for (p of visible(); track p.id) {
            <app-item-card
              [link]="['/products', p.id]"
              [title]="p.name"
              [subtitle]="ownerName(p.companyId)"
              [image]="p.images[0]"
              [prices]="pricesOf(p)"
              [rating]="p.ratingAvg"
              [ratingCount]="p.ratingCount"
              [badge]="'offer.' + p.offerType"
            />
          } @empty {
            <app-empty-state icon="search_off" message="catalog.noResults" />
          }
        </div>
        @if (visible().length < filtered().length) {
          <div class="more">
            <button mat-stroked-button (click)="limit.set(limit() + pageSize)">
              {{ 'common.loadMore' | translate }}
            </button>
          </div>
        }
      }
    </section>
  `,
  styleUrl: './catalog.scss',
})
export class ProductListPage {
  /** ?q= من البحث العام في الشريط العلوي. */
  readonly q = input<string>('');

  protected readonly catalog = signal<Catalog<Product> | null>(null);
  protected readonly text = linkedSignal(() => this.q() ?? '');
  /** ?category= من روابط «ابحث عن مزوّد» (الاحتياجات ومحلل الفعالية). */
  readonly category = input<string>('');
  protected readonly categoryId = linkedSignal(() => this.category() ?? '');
  protected readonly offer = signal<OfferFilter>('all');
  protected readonly sort = signal<Sort>('newest');
  protected readonly limit = signal(PAGE_SIZE);
  protected readonly pageSize = PAGE_SIZE;
  protected readonly sorts: Sort[] = ['newest', 'priceAsc', 'priceDesc', 'rating'];

  protected readonly filtered = computed(() => {
    const c = this.catalog();
    if (!c) return [];
    const offer = this.offer();
    const list = c.items.filter(
      (p) =>
        matchesText(this.text(), p.name, p.description, p.keywords) &&
        (!this.categoryId() || p.categoryId === this.categoryId()) &&
        (offer === 'all' || p.offerType === offer || p.offerType === 'both'),
    );
    const sorters: Record<Sort, (a: Product, b: Product) => number> = {
      newest: (a, b) => b.createdAt.localeCompare(a.createdAt),
      priceAsc: (a, b) => displayPrice(a) - displayPrice(b),
      priceDesc: (a, b) => displayPrice(b) - displayPrice(a),
      rating: (a, b) => b.ratingAvg - a.ratingAvg,
    };
    return [...list].sort(sorters[this.sort()]);
  });

  protected readonly visible = computed(() => this.filtered().slice(0, this.limit()));

  protected readonly selectedCategory = computed(
    () => this.catalog()?.categories.find((c) => c.id === this.categoryId()) ?? null,
  );
  /** فلاتر مفعّلة تظهر كشرائح قابلة للإزالة (الترتيب ليس فلتراً). */
  protected readonly hasFilters = computed(
    () => !!this.text().trim() || !!this.categoryId() || this.offer() !== 'all',
  );

  protected clearFilters(): void {
    this.text.set('');
    this.categoryId.set('');
    this.offer.set('all');
    this.limit.set(PAGE_SIZE);
  }

  constructor() {
    inject(CatalogService)
      .products()
      .subscribe((c) => this.catalog.set(c));
  }

  protected ownerName(id: string): string {
    const owner = this.catalog()?.owners.get(id);
    return owner?.business?.name ?? owner?.fullName ?? '';
  }

  protected pricesOf(p: Product): ItemCardPrice[] {
    const prices: ItemCardPrice[] = [];
    if (p.offerType !== 'rent' && p.salePrice) prices.push({ amount: p.salePrice });
    if (p.offerType !== 'sale' && p.dailyPrice)
      prices.push({ amount: p.dailyPrice, unit: 'price.perDay' });
    return prices;
  }
}
