import { DetailIconComponent } from '../../../shared/components/detail-icon/detail-icon.component';
import { MarketCardComponent } from '../../../shared/components/market-card/market-card.component';
import { ImageFallbackDirective } from '../../../shared/directives/image-fallback.directive';
import { Component, inject, input, OnInit, signal } from '@angular/core';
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
import { SupplierScoreComponent } from '../../../shared/components/supplier-score/supplier-score.component';
import { StatsService } from '../../../core/services/stats.service';
import { SupplierScore } from '../../../core/utils/supplier-score.utils';
import { ItemCardPrice } from '../../../shared/components/item-card/item-card.component';
import { priceUnitKey } from '../catalog/service-list.page';
import { areaLabel } from '../../../core/utils/governorates';
import { isOutOfStock } from '../../../core/services/availability.service';
import { rentDisplay } from '../../../core/utils/rent-price.utils';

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
  imports: [
    DetailIconComponent,
    RouterLink,
    TranslatePipe,
    MarketCardComponent,
    ImageFallbackDirective,
    EmptyStateComponent,
    SupplierScoreComponent,
  ],
  templateUrl: './business-details.page.html',
  styleUrls: ['../detail-page.scss', './business-details.page.scss'],
})
export class BusinessDetailsPage implements OnInit {
  protected readonly areaLabel = areaLabel;
  private readonly usersApi = inject(UsersApiService);
  private readonly productsApi = inject(ProductsApiService);
  private readonly servicesApi = inject(ServicesApiService);
  private readonly stats = inject(StatsService);

  readonly id = input.required<string>();

  protected readonly owner = signal<User | null>(null);
  protected readonly products = signal<Product[]>([]);
  protected readonly services = signal<ServiceItem[]>([]);
  protected readonly notFound = signal(false);
  /** undefined = قيد التحميل، null = تعذّر الحساب (لا يُعرض شيء). */
  protected readonly score = signal<SupplierScore | null | undefined>(undefined);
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
        this.stats.supplierScoreOf(u).subscribe({
          next: (sc) => this.score.set(sc),
          error: () => this.score.set(null),
        });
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

  protected readonly outOfStock = isOutOfStock;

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
