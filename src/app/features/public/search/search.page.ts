import { Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { catchError, forkJoin, of } from 'rxjs';
import { Product, ServiceItem } from '../../../core/models';
import { ServicesApiService } from '../../../core/services/api';
import { CatalogService, matchesText } from '../../../core/services/catalog.service';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import {
  ItemCardComponent,
  ItemCardPrice,
} from '../../../shared/components/item-card/item-card.component';
import { priceUnitKey } from '../catalog/service-list.page';
import { rentDisplay } from '../../../core/utils/rent-price.utils';

const LIMIT = 24;

/**
 * البحث العام من شريط التنقل (/search?q=): منتجات وخدمات وقاعات وتموين من حسابات معتمدة.
 * [الدليل: /search]
 */
@Component({
  selector: 'app-search-page',
  imports: [RouterLink, MatIconModule, TranslatePipe, ItemCardComponent, EmptyStateComponent],
  template: `
    <section class="container page">
      <h1>{{ 'search.title' | translate: { q: query() } }}</h1>
      @if (!query()) {
        <app-empty-state icon="search" message="search.empty" />
      } @else if (loaded()) {
        <p class="muted">
          {{ 'search.count' | translate: { n: products().length + services().length } }}
        </p>

        @if (products().length) {
          <h2>
            {{ 'nav.products' | translate }}
            <a [routerLink]="['/products']" [queryParams]="{ q: query() }" class="more">{{
              'search.more' | translate
            }}</a>
          </h2>
          <div class="grid">
            @for (p of products().slice(0, limit); track p.id) {
              <app-item-card
                [link]="['/products', p.id]"
                [title]="p.name"
                [image]="p.images[0]"
                [prices]="productPrices(p)"
                [rating]="p.ratingAvg"
                [ratingCount]="p.ratingCount"
                [badge]="'offer.' + p.offerType"
              />
            }
          </div>
        }

        @if (services().length) {
          <h2>{{ 'nav.services' | translate }}</h2>
          <div class="grid">
            @for (s of services().slice(0, limit); track s.id) {
              <app-item-card
                [link]="serviceLink(s)"
                [title]="s.name"
                [subtitle]="'catalog.' + s.type + 'Title' | translate"
                [image]="s.images[0]"
                [prices]="servicePrices(s)"
                [rating]="s.ratingAvg"
                [ratingCount]="s.ratingCount"
              />
            }
          </div>
        }

        @if (!products().length && !services().length) {
          <app-empty-state icon="search_off" message="catalog.noResults" />
        }
      } @else if (failed()) {
        <app-empty-state icon="cloud_off" message="errors.generic" />
      }
    </section>
  `,
  styles: `
    .muted {
      color: var(--muted);
    }
    h2 {
      display: flex;
      align-items: baseline;
      gap: var(--space-3);
      margin: var(--space-6) 0 var(--space-3);
    }
    .more {
      font-size: var(--fs-md);
      font-weight: 400;
      color: var(--primary);
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 220px), 1fr));
      gap: var(--space-4);
    }
  `,
})
export class SearchPage implements OnInit {
  private readonly catalog = inject(CatalogService);
  private readonly servicesApi = inject(ServicesApiService);

  /** من الرابط ?q= */
  readonly q = input<string>('');
  protected readonly query = computed(() => (this.q() ?? '').trim());
  protected readonly limit = LIMIT;

  private readonly allProducts = signal<Product[]>([]);
  private readonly allServices = signal<ServiceItem[]>([]);
  protected readonly loaded = signal(false);
  protected readonly failed = signal(false);

  protected readonly products = computed(() =>
    this.allProducts().filter((p) => matchesText(this.query(), p.name, p.description, p.keywords)),
  );
  protected readonly services = computed(() =>
    this.allServices().filter((s) => matchesText(this.query(), s.name, s.description)),
  );

  ngOnInit(): void {
    forkJoin({
      products: this.catalog.products(),
      owners: this.catalog.approvedOwners(),
      services: this.servicesApi.getAll().pipe(catchError(() => of([]))),
    }).subscribe({
      next: ({ products, owners, services }) => {
        this.allProducts.set(products.items);
        this.allServices.set(services.filter((s) => owners.has(s.providerId)));
        this.loaded.set(true);
      },
      error: () => this.failed.set(true),
    });
  }

  protected serviceLink(s: ServiceItem): unknown[] {
    const base = s.type === 'venue' ? '/venues' : s.type === 'catering' ? '/catering' : '/services';
    return [base, s.id];
  }

  protected productPrices(p: Product): ItemCardPrice[] {
    const prices: ItemCardPrice[] = [];
    if (p.offerType !== 'rent' && p.salePrice) prices.push({ amount: p.salePrice });
    const rent = rentDisplay(p);
    if (rent) prices.push(rent);
    return prices;
  }

  protected servicePrices(s: ServiceItem): ItemCardPrice[] {
    return [{ amount: s.basePrice, unit: priceUnitKey(s) }];
  }
}
