import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { catchError, forkJoin, of } from 'rxjs';
import { Category, ServiceItem, ServiceType, User } from '../../../core/models';
import {
  CategoriesApiService,
  ServicesApiService,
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

type TypeFilter = 'all' | ServiceType;
const PAGE = 8;
const TYPES: ServiceType[] = ['service', 'venue', 'catering'];
const TYPE_ICON: Record<ServiceType, string> = {
  service: 'design_services',
  venue: 'apartment',
  catering: 'restaurant',
};

/** رابط الصفحة العامة للعنصر حسب نوعه. */
function publicLink(s: ServiceItem): unknown[] {
  const base = s.type === 'venue' ? '/venues' : s.type === 'catering' ? '/catering' : '/services';
  return [base, s.id];
}

/**
 * إدارة الخدمات والقاعات والتموين للأدمن (قراءة فقط): أرقام، بحث، فلتر بالنوع والتصنيف، وجدول مرقّم.
 * الإشراف على المحتوى في /admin/moderation. [الدليل: صفحات الأدمن 54–58]
 */
@Component({
  selector: 'app-admin-services-page',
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
      [title]="'sidebar.services' | translate"
      [subtitle]="'adminLists.subtitle.services' | translate"
      [kpis]="kpis()"
    />

    <app-kit-toolbar
      [placeholder]="'adminServices.search' | translate"
      [q]="q()"
      (qChange)="reset(q, $event)"
    >
      <label class="kit-select">
        <select [value]="type()" (change)="setType($any($event.target).value)">
          <option value="all">{{ 'adminServices.allTypes' | translate }}</option>
          @for (t of types; track t) {
            <option [value]="t">{{ 'catalog.' + t + 'Title' | translate }}</option>
          }
        </select>
      </label>
      <label class="kit-select">
        <select [value]="category()" (change)="reset(category, $any($event.target).value)">
          <option value="all">{{ 'adminProducts.allCategories' | translate }}</option>
          @for (c of categoryOptions(); track c.id) {
            <option [value]="c.id">{{ catName(c) }}</option>
          }
        </select>
      </label>
    </app-kit-toolbar>

    @if (loaded()) {
      <section
        class="kit-table kit-glass"
        role="table"
        style="--cols: 2.2fr 1.4fr 1.4fr 1.3fr 1.2fr 1.4fr 64px"
      >
        <div class="kit-row head" role="row">
          <span role="columnheader">{{ 'adminServices.colService' | translate }}</span>
          <span role="columnheader">{{ 'adminServices.colProvider' | translate }}</span>
          <span role="columnheader">{{ 'listing.category' | translate }}</span>
          <span role="columnheader">{{ 'reports.colKind' | translate }}</span>
          <span role="columnheader">{{ 'adminProducts.colPrice' | translate }}</span>
          <span role="columnheader">{{ 'reports.rating' | translate }}</span>
          <span role="columnheader" class="end">{{ 'admin.colActions' | translate }}</span>
        </div>

        @for (s of visible(); track s.id) {
          <div class="kit-row" role="row">
            <span class="kit-cell prod" role="cell">
              <img
                appImageFallback
                class="thumb"
                [src]="s.images[0] || 'images/placeholder.svg'"
                [alt]="s.name"
                loading="lazy"
              />
              <a class="name" [routerLink]="link(s)">{{ s.name }}</a>
            </span>
            <span class="kit-cell" role="cell">{{ owner(s.providerId) }}</span>
            <span class="kit-cell" role="cell">
              <span class="kit-pill"
                ><mat-icon aria-hidden="true">{{ catIcon(s.categoryId) }}</mat-icon>
                {{ catLabel(s.categoryId) }}</span
              >
            </span>
            <span class="kit-cell" role="cell">
              <span class="kit-pill tone" [class]="typeTone(s.type)"
                ><mat-icon aria-hidden="true">{{ icon(s.type) }}</mat-icon>
                {{ 'catalog.' + s.type + 'Title' | translate }}</span
              >
            </span>
            <span class="kit-cell price" role="cell">
              {{ s.basePrice | money }}
              <small>{{ 'adminServices.model.' + s.pricingModel | translate }}</small>
            </span>
            <span class="kit-cell" role="cell">
              <app-kit-stars [value]="s.ratingAvg" [count]="s.ratingCount" />
            </span>
            <span class="kit-cell end" role="cell">
              <button
                type="button"
                class="kit-more"
                [matMenuTriggerFor]="menu"
                [matMenuTriggerData]="{ s: s }"
                [attr.aria-label]="'admin.colActions' | translate"
              >
                <mat-icon>more_horiz</mat-icon>
              </button>
            </span>
          </div>
        } @empty {
          <app-empty-state icon="design_services" />
        }
      </section>

      <mat-menu #menu="matMenu">
        <ng-template matMenuContent let-s="s">
          <a mat-menu-item [routerLink]="link(s)">
            <mat-icon>open_in_new</mat-icon>{{ 'adminServices.openPage' | translate }}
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
      flex-wrap: wrap;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
    }
    .price small {
      color: var(--muted);
      font-weight: 400;
    }
  `,
})
export class AdminServicesPage implements OnInit {
  private readonly servicesApi = inject(ServicesApiService);
  private readonly usersApi = inject(UsersApiService);
  private readonly categoriesApi = inject(CategoriesApiService);
  private readonly translate = inject(TranslateService);
  private readonly language = inject(LanguageService);

  protected readonly types = TYPES;
  protected readonly pageSize = PAGE;
  protected readonly icon = (t: ServiceType) => TYPE_ICON[t];
  protected readonly link = publicLink;

  private readonly items = signal<ServiceItem[]>([]);
  private readonly categories = signal(new Map<string, Category>());
  private readonly owners = signal(new Map<string, string>());
  protected readonly loaded = signal(false);
  protected readonly failed = signal(false);

  protected readonly q = signal('');
  protected readonly type = signal<TypeFilter>('all');
  protected readonly category = signal('all');
  protected readonly current = signal(1);

  /** تصنيفات تخص الخدمات والقاعات والتموين (بدون تصنيفات المنتجات). */
  protected readonly categoryOptions = computed(() =>
    [...this.categories().values()].filter(
      (c) => c.appliesTo !== 'product' && (this.type() === 'all' || c.appliesTo === this.type()),
    ),
  );

  protected readonly filtered = computed(() =>
    this.items()
      .filter((s) => this.type() === 'all' || s.type === this.type())
      .filter((s) => this.category() === 'all' || s.categoryId === this.category())
      .filter((s) =>
        matchesText(this.q(), s.name, this.owner(s.providerId), this.catLabel(s.categoryId)),
      ),
  );

  protected readonly visible = computed(() => {
    const start = (this.current() - 1) * PAGE;
    return this.filtered().slice(start, start + PAGE);
  });

  protected readonly kpis = computed<KitKpi[]>(() => {
    this.language.lang(); // تبعية: تُعاد الترجمة عند تبديل اللغة
    const t = (k: string) => this.translate.instant(k);
    const all = this.items();
    const count = (ty: ServiceType) => all.filter((s) => s.type === ty).length;
    const rated = all.filter((s) => s.ratingCount > 0);
    const avg = rated.length ? rated.reduce((n, s) => n + s.ratingAvg, 0) / rated.length : 0;
    return [
      {
        label: t('adminLists.kpiTotal'),
        icon: 'design_services',
        tone: 'kit-t-accent',
        value: all.length,
      },
      {
        label: t('catalog.venueTitle'),
        icon: 'apartment',
        tone: 'kit-t-success',
        value: count('venue'),
      },
      {
        label: t('catalog.cateringTitle'),
        icon: 'restaurant',
        tone: 'kit-t-info',
        value: count('catering'),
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
      services: this.servicesApi.getAll(),
      users: this.usersApi.getAll().pipe(catchError(() => of([] as User[]))),
      categories: this.categoriesApi.getAll().pipe(catchError(() => of([] as Category[]))),
    }).subscribe({
      next: ({ services, users, categories }) => {
        this.items.set(services);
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

  /** تغيير النوع قد يجعل التصنيف المختار غير صالح، فيُصفَّر. */
  protected setType(value: TypeFilter): void {
    this.reset(this.type, value);
    this.category.set('all');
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

  protected typeTone(t: ServiceType): string {
    return t === 'venue' ? 'kit-t-success' : t === 'catering' ? 'kit-t-info' : 'kit-t-accent';
  }
}
