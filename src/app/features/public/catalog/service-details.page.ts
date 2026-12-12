import { serviceIllustration } from '../../../core/utils/service-media.utils';
import { DetailIconComponent } from '../../../shared/components/detail-icon/detail-icon.component';
import { CommentsSectionComponent } from '../../../shared/components/comments-section/comments-section.component';
import { ReviewsSectionComponent } from '../../../shared/components/reviews-section/reviews-section.component';
import { Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { forkJoin, map, of, switchMap } from 'rxjs';
import { ServiceItem, ServiceType, User } from '../../../core/models';
import { ServicesApiService, UsersApiService } from '../../../core/services/api';
import { AuthService } from '../../../core/services/auth.service';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ImageFallbackDirective } from '../../../shared/directives/image-fallback.directive';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';
import { priceUnitKey, SERVICE_BASE } from './service-list.page';

/** تفاصيل الخدمة أو القاعة أو التموين. [الدليل: 17، 21، 24] التقييمات: المرحلة 3. */
import { WishlistButtonComponent } from '../../../shared/components/wishlist-button/wishlist-button.component';
@Component({
  selector: 'app-service-details-page',
  imports: [
    DetailIconComponent,
    WishlistButtonComponent,
    RouterLink,
    MatButtonModule,
    TranslatePipe,
    MoneyPipe,
    ImageFallbackDirective,
    EmptyStateComponent,
    ReviewsSectionComponent,
    CommentsSectionComponent,
  ],
  templateUrl: './service-details.page.html',
  styleUrls: ['../detail-page.scss', '../listing-detail.scss'],
})
export class ServiceDetailsPage implements OnInit {
  protected readonly galleryImages = computed(() => {
    const service = this.service();
    if (!service) return [];
    const illustration = serviceIllustration(service);
    return illustration ? [illustration, ...service.images] : service.images;
  });
  protected readonly serviceIllustration = serviceIllustration;
  private readonly servicesApi = inject(ServicesApiService);
  private readonly usersApi = inject(UsersApiService);
  private readonly auth = inject(AuthService);

  readonly id = input.required<string>();
  readonly type = input<ServiceType>('service');

  protected readonly service = signal<ServiceItem | null>(null);
  protected readonly owner = signal<User | null>(null);
  protected readonly notFound = signal(false);
  protected readonly imageIndex = signal(0);
  protected readonly base = computed(() => SERVICE_BASE[this.type()]);
  protected readonly unitKey = computed(() =>
    this.service() ? priceUnitKey(this.service()!) : '',
  );
  protected readonly canOrder = computed(
    () => !this.auth.isLoggedIn() || this.auth.role() === 'Customer',
  );

  ngOnInit(): void {
    this.servicesApi
      .getById(this.id())
      .pipe(
        switchMap((service) =>
          forkJoin({
            service: of(service),
            owner: this.usersApi.getById(service.providerId).pipe(map((u) => u as User)),
          }),
        ),
      )
      .subscribe({
        next: ({ service, owner }) => {
          if (owner.status !== 'Approved' || service.type !== this.type()) {
            this.notFound.set(true);
            return;
          }
          this.service.set(service);
          this.owner.set(owner);
        },
        error: () => this.notFound.set(true),
      });
  }

  protected ownerName(): string {
    const o = this.owner();
    return o?.business?.name ?? o?.fullName ?? '';
  }

  /** أسماء أيام العمل بلغة الواجهة. */
  protected workingDaysText(): string {
    const s = this.service();
    if (!s) return '';
    const fmt = new Intl.DateTimeFormat(document.documentElement.lang || 'ar', { weekday: 'long' });
    // 2023-01-01 كان يوم أحد (0).
    return s.workingDays.map((d) => fmt.format(new Date(2023, 0, 1 + d))).join('، ');
  }
}
