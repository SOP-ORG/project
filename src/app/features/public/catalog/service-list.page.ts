import { Component, computed, inject, input, linkedSignal, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { TranslatePipe } from '@ngx-translate/core';
import { ServiceItem, ServiceType } from '../../../core/models';
import { Catalog, CatalogService, matchesText } from '../../../core/services/catalog.service';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import {
  ItemCardComponent,
  ItemCardPrice,
} from '../../../shared/components/item-card/item-card.component';
import { CategoryNamePipe } from '../../../shared/pipes/category-name.pipe';

const PAGE_SIZE = 12;

/** مسار كل نوع. */
export const SERVICE_BASE: Record<ServiceType, string> = {
  service: '/services',
  venue: '/venues',
  catering: '/catering',
};

/** وحدة السعر حسب نموذج التسعير. */
export function priceUnitKey(s: ServiceItem): string {
  return `price.${s.pricingModel}`;
}

/** قائمة الخدمات أو القاعات أو التموين: مكوّن واحد يقرأ نوعه من route.data.type. [الدليل: 16، 20، 23] */
@Component({
  selector: 'app-service-list-page',
  imports: [
    FormsModule,
    MatButtonModule,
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
        <h1>{{ 'catalog.' + type() + 'Title' | translate }}</h1>
        <p class="muted">{{ 'catalog.' + type() + 'Subtitle' | translate }}</p>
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
        @if (type() !== 'service') {
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>{{ 'catalog.guests' | translate }}</mat-label>
            <input matInput type="number" min="1" [(ngModel)]="guests" />
          </mat-form-field>
        }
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
              @if (guests()) {
                <button type="button" class="filter-chip" (click)="guests.set(null)">
                  {{ 'catalog.guests' | translate }}: {{ guests() }}<mat-icon>close</mat-icon>
                </button>
              }
              <button mat-button type="button" class="clear" (click)="clearFilters()">
                <mat-icon>filter_alt_off</mat-icon>{{ 'catalog.clearFilters' | translate }}
              </button>
            </div>
          }
        </div>
        <div class="grid">
          @for (s of visible(); track s.id) {
            <app-item-card
              [link]="[base(), s.id]"
              [title]="s.name"
              [subtitle]="ownerName(s.providerId)"
              [image]="s.images[0]"
              [prices]="pricesOf(s)"
              [rating]="s.ratingAvg"
              [ratingCount]="s.ratingCount"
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
export class ServiceListPage implements OnInit {
  private readonly catalogService = inject(CatalogService);

  /** من route.data. */
  readonly type = input<ServiceType>('service');

  protected readonly catalog = signal<Catalog<ServiceItem> | null>(null);
  protected readonly text = signal('');
  /** ?category= من روابط «ابحث عن مزوّد» (الاحتياجات ومحلل الفعالية). */
  readonly category = input<string>('');
  protected readonly categoryId = linkedSignal(() => this.category() ?? '');
  protected readonly guests = signal<number | null>(null);
  protected readonly limit = signal(PAGE_SIZE);
  protected readonly pageSize = PAGE_SIZE;
  protected readonly base = computed(() => SERVICE_BASE[this.type()]);

  protected readonly filtered = computed(() => {
    const c = this.catalog();
    if (!c) return [];
    const guests = this.guests();
    return c.items
      .filter(
        (s) =>
          matchesText(this.text(), s.name, s.description, s.amenities) &&
          (!this.categoryId() || s.categoryId === this.categoryId()) &&
          (!guests || !s.maxGuests || s.maxGuests >= guests) &&
          (!guests || !s.minOrder || s.minOrder <= guests),
      )
      .sort((a, b) => b.ratingAvg - a.ratingAvg);
  });

  protected readonly visible = computed(() => this.filtered().slice(0, this.limit()));

  protected readonly selectedCategory = computed(
    () => this.catalog()?.categories.find((c) => c.id === this.categoryId()) ?? null,
  );
  protected readonly hasFilters = computed(
    () => !!this.text().trim() || !!this.categoryId() || !!this.guests(),
  );

  protected clearFilters(): void {
    this.text.set('');
    this.categoryId.set('');
    this.guests.set(null);
    this.limit.set(PAGE_SIZE);
  }

  ngOnInit(): void {
    this.catalogService.services(this.type()).subscribe((c) => this.catalog.set(c));
  }

  protected ownerName(id: string): string {
    const owner = this.catalog()?.owners.get(id);
    return owner?.business?.name ?? owner?.fullName ?? '';
  }

  protected pricesOf(s: ServiceItem): ItemCardPrice[] {
    return [{ amount: s.basePrice, unit: priceUnitKey(s) }];
  }
}
