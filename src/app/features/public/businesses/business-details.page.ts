import { Component, inject, input, OnInit, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { catchError, forkJoin, of } from 'rxjs';
import { Product, ServiceItem, User } from '../../../core/models';
import {
  ProductsApiService,
  ServicesApiService,
  UsersApiService,
} from '../../../core/services/api';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import {
  ItemCardComponent,
  ItemCardPrice,
} from '../../../shared/components/item-card/item-card.component';
import { priceUnitKey } from '../catalog/service-list.page';

/** مسار تفاصيل الخدمة حسب نوعها. */
function serviceLink(s: ServiceItem): unknown[] {
  const base = s.type === 'venue' ? '/venues' : s.type === 'catering' ? '/catering' : '/services';
  return [base, s.id];
}

/**
 * صفحة الشركة أو المزوّد للعامة: الملف التجاري والمعرض وما يقدّمه.
 * تظهر للحسابات المعتمدة فقط. [الدليل: /businesses/:id + ملحق §3.1]
 */
@Component({
  selector: 'app-business-details-page',
  imports: [RouterLink, MatIconModule, TranslatePipe, ItemCardComponent, EmptyStateComponent],
  template: `
    @if (owner(); as u) {
      <section class="container page">
        <div class="hero">
          <div
            class="cover"
            [style.background-image]="
              u.business?.coverUrl ? 'url(' + u.business!.coverUrl + ')' : null
            "
          ></div>
          <div class="body">
            <img class="logo" [src]="u.business?.logoUrl || 'images/placeholder.svg'" alt="" />
            <div>
              <h1>{{ u.business?.name }}</h1>
              <span class="muted">{{ 'role.' + u.role | translate }}</span>
            </div>
          </div>
          <div class="meta">
            @if (u.business?.city) {
              <span
                ><mat-icon>location_on</mat-icon>{{ u.business!.city
                }}{{ u.business!.location ? ' — ' + u.business!.location : '' }}</span
              >
            }
            @if (u.business?.website) {
              <a [href]="u.business!.website" target="_blank" rel="noopener"
                ><mat-icon>language</mat-icon>{{ u.business!.website }}</a
              >
            }
          </div>
          @if (u.business?.description) {
            <p class="about">{{ u.business!.description }}</p>
          }
        </div>

        @if (u.business?.coveredAreas?.length) {
          <h2>{{ 'biz.coveredAreas' | translate }}</h2>
          <div class="chips">
            @for (a of u.business!.coveredAreas; track a) {
              <span class="chip">{{ a }}</span>
            }
          </div>
        }

        @if (u.business?.gallery?.length) {
          <h2>{{ 'biz.gallery' | translate }}</h2>
          <div class="gallery">
            @for (g of u.business!.gallery; track $index) {
              <img [src]="g" alt="" loading="lazy" />
            }
          </div>
        }

        <h2>{{ (u.role === 'Company' ? 'biz.products' : 'biz.services') | translate }}</h2>
        <div class="items">
          @for (p of products(); track p.id) {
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
          @for (s of services(); track s.id) {
            <app-item-card
              [link]="serviceLink(s)"
              [title]="s.name"
              [image]="s.images[0]"
              [prices]="servicePrices(s)"
              [rating]="s.ratingAvg"
              [ratingCount]="s.ratingCount"
            />
          }
          @if (!products().length && !services().length) {
            <app-empty-state icon="inventory_2" message="biz.noItems" />
          }
        </div>
      </section>
    } @else if (notFound()) {
      <app-empty-state icon="storefront" message="biz.notFound">
        <a routerLink="/businesses">{{ 'nav.businesses' | translate }}</a>
      </app-empty-state>
    }
  `,
  styleUrl: './businesses.scss',
  styles: `
    .items {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 220px), 1fr));
      gap: var(--space-4);
    }
  `,
})
export class BusinessDetailsPage implements OnInit {
  private readonly usersApi = inject(UsersApiService);
  private readonly productsApi = inject(ProductsApiService);
  private readonly servicesApi = inject(ServicesApiService);

  readonly id = input.required<string>();

  protected readonly owner = signal<User | null>(null);
  protected readonly products = signal<Product[]>([]);
  protected readonly services = signal<ServiceItem[]>([]);
  protected readonly notFound = signal(false);
  protected readonly serviceLink = serviceLink;

  ngOnInit(): void {
    this.usersApi.getById(this.id()).subscribe({
      next: (u) => {
        const isBusiness = u.role === 'Company' || u.role === 'ServiceProvider';
        if (!isBusiness || u.status !== 'Approved' || !u.business) {
          this.notFound.set(true);
          return;
        }
        this.owner.set(u);
        forkJoin({
          products:
            u.role === 'Company'
              ? this.productsApi.getAll({ companyId: u.id }).pipe(catchError(() => of([])))
              : of([]),
          services:
            u.role === 'ServiceProvider'
              ? this.servicesApi.getAll({ providerId: u.id }).pipe(catchError(() => of([])))
              : of([]),
        }).subscribe(({ products, services }) => {
          this.products.set(products);
          this.services.set(services);
        });
      },
      error: () => this.notFound.set(true),
    });
  }

  protected productPrices(p: Product): ItemCardPrice[] {
    const prices: ItemCardPrice[] = [];
    if (p.offerType !== 'rent' && p.salePrice) prices.push({ amount: p.salePrice });
    if (p.offerType !== 'sale' && p.dailyPrice) {
      prices.push({ amount: p.dailyPrice, unit: 'price.perDay' });
    }
    return prices;
  }

  protected servicePrices(s: ServiceItem): ItemCardPrice[] {
    return [{ amount: s.basePrice, unit: priceUnitKey(s) }];
  }
}
