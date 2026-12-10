import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { catchError, forkJoin, of } from 'rxjs';
import { Package, Product, ServiceItem } from '../../core/models';
import {
  PackagesApiService,
  ProductsApiService,
  ServicesApiService,
} from '../../core/services/api';
import { AuthService } from '../../core/services/auth.service';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import {
  ItemCardComponent,
  ItemCardPrice,
} from '../../shared/components/item-card/item-card.component';
import { WishlistButtonComponent } from '../../shared/components/wishlist-button/wishlist-button.component';
import { priceUnitKey } from '../public/catalog/service-list.page';
import { rentDisplay } from '../../core/utils/rent-price.utils';

interface WishCard {
  key: string;
  type: 'product' | 'service' | 'package';
  id: string;
  link: unknown[];
  title: string;
  image?: string;
  prices: ItemCardPrice[];
}

/**
 * المفضلة: منتجات وخدمات وباقات. العناصر المحذوفة من المنصّة لا تظهر.
 * [الدليل: /me/wishlist]
 */
@Component({
  selector: 'app-wishlist-page',
  imports: [
    RouterLink,
    MatIconModule,
    TranslatePipe,
    ItemCardComponent,
    EmptyStateComponent,
    WishlistButtonComponent,
  ],
  template: `
    <section class="container page">
      <a class="back" routerLink="/me"
        ><mat-icon class="flip">arrow_forward</mat-icon> {{ 'nav.myAccount' | translate }}</a
      >
      <h1>{{ 'me.wishlist' | translate }}</h1>
      @if (loaded()) {
        <div class="grid">
          @for (c of cards(); track c.key) {
            <div class="cell">
              <app-item-card
                [link]="c.link"
                [title]="c.title"
                [image]="c.image"
                [prices]="c.prices"
              />
              <app-wishlist-button class="heart" [itemType]="c.type" [itemId]="c.id" />
            </div>
          } @empty {
            <app-empty-state icon="favorite_border" message="me.noWishlist">
              <a routerLink="/products">{{ 'about.browse' | translate }}</a>
            </app-empty-state>
          }
        </div>
      }
    </section>
  `,
  styleUrl: './account.scss',
  styles: `
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 220px), 1fr));
      gap: var(--space-4);
      margin-top: var(--space-4);
    }
    .cell {
      position: relative;
    }
    .heart {
      position: absolute;
      inset-block-start: 6px;
      inset-inline-end: 6px;
      border-radius: 50%;
      background: var(--surface);
    }
  `,
})
export class WishlistPage implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly productsApi = inject(ProductsApiService);
  private readonly servicesApi = inject(ServicesApiService);
  private readonly packagesApi = inject(PackagesApiService);

  private readonly products = signal<Product[]>([]);
  private readonly services = signal<ServiceItem[]>([]);
  private readonly packages = signal<Package[]>([]);
  protected readonly loaded = signal(false);

  /** تتبع المفضلة الحالية: الحذف بالقلب يُخفي البطاقة فوراً. */
  protected readonly cards = computed<WishCard[]>(() => {
    const list = this.auth.currentUser()?.wishlist ?? [];
    const cards: WishCard[] = [];
    for (const w of list) {
      if (w.itemType === 'product') {
        const p = this.products().find((x) => x.id === w.itemId);
        if (p) {
          const prices: ItemCardPrice[] = [];
          if (p.offerType !== 'rent' && p.salePrice) prices.push({ amount: p.salePrice });
          const rent = rentDisplay(p);
          if (rent) prices.push(rent);
          cards.push({
            key: 'p' + p.id,
            type: 'product',
            id: p.id,
            link: ['/products', p.id],
            title: p.name,
            image: p.images[0],
            prices,
          });
        }
      } else if (w.itemType === 'service') {
        const s = this.services().find((x) => x.id === w.itemId);
        if (s) {
          const base =
            s.type === 'venue' ? '/venues' : s.type === 'catering' ? '/catering' : '/services';
          cards.push({
            key: 's' + s.id,
            type: 'service',
            id: s.id,
            link: [base, s.id],
            title: s.name,
            image: s.images[0],
            prices: [{ amount: s.basePrice, unit: priceUnitKey(s) }],
          });
        }
      } else {
        const k = this.packages().find((x) => x.id === w.itemId);
        if (k) {
          cards.push({
            key: 'k' + k.id,
            type: 'package',
            id: k.id,
            link: ['/packages', k.id],
            title: k.name,
            image: k.images[0],
            prices: [
              { amount: k.price, unit: k.offerType === 'rent' ? 'price.perDay' : undefined },
            ],
          });
        }
      }
    }
    return cards;
  });

  ngOnInit(): void {
    const list = this.auth.currentUser()?.wishlist ?? [];
    const has = (t: string) => list.some((w) => w.itemType === t);
    forkJoin({
      products: has('product') ? this.productsApi.getAll().pipe(catchError(() => of([]))) : of([]),
      services: has('service') ? this.servicesApi.getAll().pipe(catchError(() => of([]))) : of([]),
      packages: has('package') ? this.packagesApi.getAll().pipe(catchError(() => of([]))) : of([]),
    }).subscribe(({ products, services, packages }) => {
      this.products.set(products);
      this.services.set(services);
      this.packages.set(packages);
      this.loaded.set(true);
    });
  }
}
