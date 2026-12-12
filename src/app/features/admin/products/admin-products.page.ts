import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { catchError, forkJoin, of } from 'rxjs';
import { Category, Product, User } from '../../../core/models';
import {
  CategoriesApiService,
  ProductsApiService,
  UsersApiService,
} from '../../../core/services/api';
import { matchesText } from '../../../core/services/catalog.service';
import { LanguageService } from '../../../core/services/language.service';
import { businessNames } from '../../../core/services/stats.service';
import {
  KitHeroComponent,
  KitKpi,
  KitPagerComponent,
  KitStarsComponent,
  KitToolbarComponent,
} from '../../../shared/admin-kit';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ImageFallbackDirective } from '../../../shared/directives/image-fallback.directive';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';
import { rentDisplay } from '../../../core/utils/rent-price.utils';

type StockFilter = 'all' | 'in' | 'low' | 'out';
type OfferFilter = 'all' | Product['offerType'];
const PAGE = 8;
/** أقل من هذا العدد يُعدّ مخزوناً منخفضاً. */
const LOW_STOCK = 5;

const stockOf = (p: Product) => p.totalQuantity - p.soldQuantity;

/**
 * إدارة المنتجات للأدمن (قراءة فقط): أرقام، بحث، فلتر بالتصنيف ونوع العرض والمخزون، وجدول مرقّم.
 * التعديل للشركة صاحبة المنتج، والإشراف على المحتوى في /admin/moderation. [الدليل: صفحة 54]
 */
@Component({
  selector: 'app-admin-products-page',
  imports: [
    RouterLink,
    MatIconModule,
    MatMenuModule,
    TranslatePipe,
    MoneyPipe,
    ImageFallbackDirective,
    EmptyStateComponent,
    KitHeroComponent,
    KitToolbarComponent,
    KitPagerComponent,
    KitStarsComponent,
  ],
  template: `
    <app-kit-hero
      [title]="'sidebar.products' | translate"
      [subtitle]="'adminLists.subtitle.products' | translate"
      [kpis]="kpis()"
    />

    <app-kit-toolbar
      [placeholder]="'adminProducts.search' | translate"
      [q]="q()"
      (qChange)="reset(q, $event)"
    >
      <label class="kit-select">
        <select [value]="category()" (change)="reset(category, $any($event.target).value)">
          <option value="all">{{ 'adminProducts.allCategories' | translate }}</option>
          @for (c of productCategories(); track c.id) {
            <option [value]="c.id">{{ catName(c) }}</option>
          }
        </select>
      </label>
      <label class="kit-select">
        <select [value]="offer()" (change)="reset(offer, $any($event.target).value)">
          <option value="all">{{ 'adminProducts.allOffers' | translate }}</option>
          @for (o of offers; track o) {
            <option [value]="o">{{ 'offer.' + o | translate }}</option>
          }
        </select>
      </label>
      <label class="kit-select">
        <select [value]="stock()" (change)="reset(stock, $any($event.target).value)">
          @for (s of stocks; track s) {
            <option [value]="s">{{ 'adminProducts.stock.' + s | translate }}</option>
          }
        </select>
      </label>
    </app-kit-toolbar>

    @if (loaded()) {
      <section
        class="kit-table kit-glass"
        role="table"
        style="--cols: 2.2fr 1.4fr 1.6fr 1.2fr 1fr 1fr 1.4fr 64px"
      >
        <div class="kit-row head" role="row">
          <span role="columnheader">{{ 'adminProducts.colProduct' | translate }}</span>
          <span role="columnheader">{{ 'reports.colBusiness' | translate }}</span>
          <span role="columnheader">{{ 'listing.category' | translate }}</span>
          <span role="columnheader">{{ 'adminLists.offer' | translate }}</span>
          <span role="columnheader">{{ 'adminProducts.colPrice' | translate }}</span>
          <span role="columnheader">{{ 'adminLists.stock' | translate }}</span>
          <span role="columnheader">{{ 'reports.rating' | translate }}</span>
          <span role="columnheader" class="end">{{ 'admin.colActions' | translate }}</span>
        </div>

        @for (p of visible(); track p.id) {
          <div class="kit-row" role="row">
            <span class="kit-cell prod" role="cell">
              <img
                appImageFallback
                class="thumb"
                [src]="p.images[0] || 'images/placeholder.svg'"
                [alt]="p.name"
                loading="lazy"
              />
              <a class="name" [routerLink]="['/products', p.id]">{{ p.name }}</a>
            </span>
            <span class="kit-cell" role="cell">{{ owner(p.companyId) }}</span>
            <span class="kit-cell" role="cell">
              <span class="kit-pill"
                ><mat-icon aria-hidden="true">{{ catIcon(p.categoryId) }}</mat-icon>
                {{ catLabel(p.categoryId) }}</span
              >
            </span>
            <span class="kit-cell" role="cell">
              <span class="kit-pill">{{ 'offer.' + p.offerType | translate }}</span>
            </span>
            <span class="kit-cell price" role="cell">
              @if (p.offerType !== 'rent' && p.salePrice) {
                {{ p.salePrice | money }}
              } @else if (rentOf(p); as rp) {
                {{ rp.amount | money }} <small>{{ rp.unit | translate }}</small>
              }
            </span>
            <span class="kit-cell" role="cell">
              <span class="kit-pill tone" [class]="stockTone(p)">
                <span class="dot"></span>{{ stockOf(p) }}
              </span>
            </span>
            <span class="kit-cell" role="cell">
              <app-kit-stars [value]="p.ratingAvg" [count]="p.ratingCount" />
            </span>
            <span class="kit-cell end" role="cell">
              <button
                type="button"
                class="kit-more"
                [matMenuTriggerFor]="menu"
                [matMenuTriggerData]="{ id: p.id }"
                [attr.aria-label]="'admin.colActions' | translate"
              >
                <mat-icon>more_horiz</mat-icon>
              </button>
            </span>
          </div>
        } @empty {
          <app-empty-state icon="inventory_2" />
        }
      </section>

      <mat-menu #menu="matMenu">
        <ng-template matMenuContent let-id="id">
          <a mat-menu-item [routerLink]="['/products', id]">
            <mat-icon>open_in_new</mat-icon>{{ 'adminProducts.openPage' | translate }}
          </a>
        </ng-template>
      </mat-menu>

      <app-kit-pager [total]="filtered().length" [pageSize]="pageSize" [(page)]="current" />
    } @else if (failed()) {
      <app-empty-state icon="cloud_off" message="errors.generic" />
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: 18px;
    }
    .prod {
      gap: 12px;
    }
    .thumb {
      width: 46px;
      height: 46px;
      flex: none;
      border-radius: 12px;
      object-fit: cover;
      background: var(--neutral-soft);
    }
    .name {
      color: var(--text);
      font-weight: 700;
      text-decoration: none;
      overflow-wrap: anywhere;
    }
    .name:hover {
      color: var(--accent-ink);
    }
    .price {
      font-weight: 700;
      font-variant-numeric: tabular-nums;
    }
    .price small {
      color: var(--muted);
      font-weight: 400;
    }
    .dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: var(--c);
    }
  `,
})
export class AdminProductsPage implements OnInit {
  protected readonly rentOf = rentDisplay;
  private readonly productsApi = inject(ProductsApiService);
  private readonly usersApi = inject(UsersApiService);
  private readonly categoriesApi = inject(CategoriesApiService);
  private readonly translate = inject(TranslateService);
  private readonly language = inject(LanguageService);

  protected readonly offers: Product['offerType'][] = ['sale', 'rent', 'both'];
  protected readonly stocks: StockFilter[] = ['all', 'in', 'low', 'out'];
  protected readonly pageSize = PAGE;
  protected readonly stockOf = stockOf;

  protected readonly products = signal<Product[]>([]);
  private readonly categories = signal(new Map<string, Category>());
  private readonly owners = signal(new Map<string, string>());
  protected readonly loaded = signal(false);
  protected readonly failed = signal(false);

  protected readonly q = signal('');
  protected readonly category = signal('all');
  protected readonly offer = signal<OfferFilter>('all');
  protected readonly stock = signal<StockFilter>('all');
  protected readonly current = signal(1);

  protected readonly productCategories = computed(() =>
    [...this.categories().values()].filter((c) => c.appliesTo === 'product'),
  );

  protected readonly filtered = computed(() =>
    this.products()
      .filter((p) => this.category() === 'all' || p.categoryId === this.category())
      .filter((p) => this.offer() === 'all' || p.offerType === this.offer())
      .filter((p) => this.matchesStock(p))
      .filter((p) =>
        matchesText(this.q(), p.name, this.owner(p.companyId), this.catLabel(p.categoryId)),
      ),
  );

  protected readonly visible = computed(() => {
    const start = (this.current() - 1) * PAGE;
    return this.filtered().slice(start, start + PAGE);
  });

  protected readonly kpis = computed<KitKpi[]>(() => {
    this.language.lang(); // تبعية: تُعاد الترجمة عند تبديل اللغة
    const t = (k: string) => this.translate.instant(k);
    const all = this.products();
    const rated = all.filter((p) => p.ratingCount > 0);
    const avg = rated.length ? rated.reduce((n, p) => n + p.ratingAvg, 0) / rated.length : 0;
    return [
      {
        label: t('adminLists.kpiTotal'),
        icon: 'inventory_2',
        tone: 'kit-t-accent',
        value: all.length,
      },
      {
        label: t('adminLists.kpiInStock'),
        icon: 'check_circle',
        tone: 'kit-t-success',
        value: all.filter((p) => stockOf(p) > 0).length,
      },
      {
        label: t('adminLists.kpiOutOfStock'),
        icon: 'production_quantity_limits',
        tone: 'kit-t-danger',
        value: all.filter((p) => stockOf(p) <= 0).length,
      },
      {
        label: t('adminLists.kpiAvgRating'),
        icon: 'star',
        tone: 'kit-t-warn',
        value: rated.length ? avg.toFixed(1) : '—',
      },
    ];
  });

  ngOnInit(): void {
    forkJoin({
      products: this.productsApi.getAll(),
      users: this.usersApi.getAll().pipe(catchError(() => of([] as User[]))),
      categories: this.categoriesApi.getAll().pipe(catchError(() => of([] as Category[]))),
    }).subscribe({
      next: ({ products, users, categories }) => {
        this.products.set(products);
        this.owners.set(businessNames(users));
        this.categories.set(new Map(categories.map((c) => [c.id, c])));
        this.loaded.set(true);
      },
      error: () => this.failed.set(true),
    });
  }

  /** يضبط الفلتر ويعيد إلى الصفحة الأولى. */
  protected reset<T>(target: { set(v: T): void }, value: T): void {
    target.set(value);
    this.current.set(1);
  }

  protected owner(id: string): string {
    return this.owners().get(id) ?? id;
  }

  protected catName(c: Category): string {
    return this.language.lang() === 'en' ? c.nameEn : c.nameAr;
  }

  protected catLabel(id: string): string {
    const c = this.categories().get(id);
    return c ? this.catName(c) : id;
  }

  protected catIcon(id: string): string {
    return this.categories().get(id)?.icon || 'category';
  }

  protected stockTone(p: Product): string {
    const n = stockOf(p);
    return n <= 0 ? 'kit-t-danger' : n <= LOW_STOCK ? 'kit-t-warn' : 'kit-t-success';
  }

  private matchesStock(p: Product): boolean {
    const n = stockOf(p);
    switch (this.stock()) {
      case 'in':
        return n > LOW_STOCK;
      case 'low':
        return n > 0 && n <= LOW_STOCK;
      case 'out':
        return n <= 0;
      default:
        return true;
    }
  }
}
