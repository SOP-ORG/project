import { Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { catchError, forkJoin, of, switchMap } from 'rxjs';
import { Package, Product, ServiceItem, User } from '../../../core/models';
import { UsersApiService } from '../../../core/services/api';
import { AuthService } from '../../../core/services/auth.service';
import { companyItemsValue, PackageService } from '../../../core/services/package.service';
import { roundMoney } from '../../../core/utils/money.utils';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ImageFallbackDirective } from '../../../shared/directives/image-fallback.directive';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';
import { SERVICE_BASE } from '../catalog/service-list.page';

/** تفاصيل الباقة وبنودها، وزر الطلب للعميل. [الدليل: PackageDetailsPage + ملحق §9] */
import { WishlistButtonComponent } from '../../../shared/components/wishlist-button/wishlist-button.component';
@Component({
  selector: 'app-package-details-page',
  imports: [
    WishlistButtonComponent,
    RouterLink,
    MatButtonModule,
    MatIconModule,
    TranslatePipe,
    MoneyPipe,
    ImageFallbackDirective,
    EmptyStateComponent,
  ],
  template: `
    <section class="container page">
      @if (notFound()) {
        <app-empty-state icon="redeem" message="packages.notFound">
          <a mat-stroked-button routerLink="/packages">{{ 'packages.back' | translate }}</a>
        </app-empty-state>
      } @else if (pkg(); as p) {
        <a class="back muted" routerLink="/packages"
          ><mat-icon inline>arrow_back</mat-icon>{{ 'packages.back' | translate }}</a
        >
        <div class="details">
          <div class="gallery">
            <img
              class="main"
              appImageFallback
              [src]="p.images[0] || 'images/placeholder.svg'"
              [alt]="p.name"
            />
          </div>
          <div class="info">
            <span class="badge">{{ 'eventType.' + p.eventType | translate }}</span>
            <h1 class="with-heart">
              {{ p.name }}<app-wishlist-button itemType="package" [itemId]="p.id" />
            </h1>
            @if (owner(); as o) {
              <p class="muted">{{ o.business?.name ?? o.fullName }}</p>
            }
            <p class="price">
              {{ p.price | money }}
              @if (p.offerType === 'rent') {
                <span class="muted">{{ 'price.perDay' | translate }}</span>
              }
            </p>
            @if (saving() > 0) {
              <p class="save">
                {{ 'packages.saveVsSeparate' | translate: { amount: (saving() | money) } }}
              </p>
            }
            <p class="muted small">
              @if (p.offerType) {
                {{ 'offer.' + p.offerType | translate }} ·
              }
              {{ 'packages.forAttendees' | translate: { n: p.attendees } }}
            </p>
            <p class="description">{{ p.description }}</p>

            <h2>{{ 'packages.items' | translate }}</h2>
            <ul class="items">
              @for (i of p.items; track i.itemId) {
                <li>
                  <a
                    [routerLink]="[
                      i.itemType === 'product' ? '/products' : linkOf(i.itemId),
                      i.itemId,
                    ]"
                    >{{ i.name }}</a
                  >
                  @if (i.quantity > 1) {
                    <span class="muted">× {{ i.quantity }}</span>
                  }
                </li>
              }
            </ul>

            @if (!p.active) {
              <p class="muted">{{ 'packages.inactive' | translate }}</p>
            } @else if (canOrder()) {
              <a mat-flat-button [routerLink]="['/packages', p.id, 'request']">
                <mat-icon>redeem</mat-icon>{{ 'packages.request' | translate }}
              </a>
            } @else {
              <p class="muted">{{ 'catalog.browseOnly' | translate }}</p>
            }
          </div>
        </div>
      }
    </section>
  `,
  styleUrl: '../catalog/catalog.scss',
  styles: `
    .back {
      display: inline-flex;
      align-items: center;
      gap: var(--space-1);
      margin-block-end: var(--space-4);
    }
    .badge {
      display: inline-block;
      padding: 2px var(--space-3);
      border-radius: 999px;
      background: var(--primary-soft, var(--bg-soft));
      font-size: var(--fs-xs);
    }
    .price {
      margin: var(--space-3) 0 var(--space-1);
      font-size: var(--fs-2xl);
      font-weight: 700;
    }
    .price .muted {
      font-size: var(--fs-md);
      font-weight: 400;
    }
    .save {
      margin: 0 0 var(--space-2);
      color: var(--success, var(--primary));
      font-weight: 600;
    }
    .small {
      font-size: var(--fs-sm);
    }
    h2 {
      margin: var(--space-6) 0 var(--space-2);
      font-size: var(--fs-lg);
    }
    .items {
      margin: 0 0 var(--space-6);
      padding-inline-start: var(--space-5);
      line-height: 1.9;
    }
  `,
})
export class PackageDetailsPage implements OnInit {
  private readonly packages = inject(PackageService);
  private readonly usersApi = inject(UsersApiService);
  private readonly auth = inject(AuthService);

  readonly id = input.required<string>();

  protected readonly pkg = signal<Package | null>(null);
  protected readonly owner = signal<User | null>(null);
  protected readonly notFound = signal(false);
  private readonly products = signal<Product[]>([]);
  private readonly services = signal<ServiceItem[]>([]);

  protected readonly canOrder = computed(
    () => !this.auth.isLoggedIn() || this.auth.role() === 'Customer',
  );

  /** ما يوفّره العميل مقارنة بطلب بنود الشركة منفردة (لكل يوم في التأجير). */
  protected readonly saving = computed(() => {
    const p = this.pkg();
    if (!p || p.ownerRole !== 'Company') return 0;
    return roundMoney(companyItemsValue(p, this.products()) - p.price);
  });

  ngOnInit(): void {
    this.packages
      .getById(this.id())
      .pipe(
        switchMap((p) =>
          forkJoin({
            p: of(p),
            owner: this.usersApi.getById(p.ownerId).pipe(catchError(() => of(null))),
            items: this.packages.itemsOf(p),
          }),
        ),
      )
      .subscribe({
        next: ({ p, owner, items }) => {
          // باقة مالك غير معتمد لا تُعرض، كما في القوائم.
          if (!owner || owner.status !== 'Approved') {
            this.notFound.set(true);
            return;
          }
          this.pkg.set(p);
          this.owner.set(owner);
          this.products.set(items.products);
          this.services.set(items.services);
        },
        error: () => this.notFound.set(true),
      });
  }

  /** رابط الخدمة حسب نوعها (خدمة، قاعة، تموين). */
  protected linkOf(serviceId: string): string {
    return SERVICE_BASE[this.services().find((s) => s.id === serviceId)?.type ?? 'service'];
  }
}
