import { DetailIconComponent } from '../../../shared/components/detail-icon/detail-icon.component';
import { Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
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
    DetailIconComponent,
    WishlistButtonComponent,
    RouterLink,
    MatButtonModule,
    TranslatePipe,
    MoneyPipe,
    ImageFallbackDirective,
    EmptyStateComponent,
  ],
  templateUrl: './package-details.page.html',
  styleUrls: ['../detail-page.scss', '../listing-detail.scss'],
})
export class PackageDetailsPage implements OnInit {
  private readonly packages = inject(PackageService);
  private readonly usersApi = inject(UsersApiService);
  private readonly auth = inject(AuthService);

  readonly id = input.required<string>();

  protected readonly imageIndex = signal(0);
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
