import { CommentsSectionComponent } from '../../../shared/components/comments-section/comments-section.component';
import { ReviewsSectionComponent } from '../../../shared/components/reviews-section/reviews-section.component';
import { Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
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
    WishlistButtonComponent,
    RouterLink,
    MatButtonModule,
    MatIconModule,
    TranslatePipe,
    MoneyPipe,
    ImageFallbackDirective,
    EmptyStateComponent,
    ReviewsSectionComponent,
    CommentsSectionComponent,
  ],
  template: `
    <section class="container page">
      @if (notFound()) {
        <app-empty-state icon="storefront" message="catalog.notFound">
          <a mat-stroked-button [routerLink]="base()">{{ 'common.back' | translate }}</a>
        </app-empty-state>
      } @else if (service(); as s) {
        <div class="details">
          <div class="gallery">
            <img
              class="main"
              appImageFallback
              [src]="s.images[imageIndex()] || 'images/placeholder.svg'"
              [alt]="s.name"
            />
            @if (s.images.length > 1) {
              <div class="thumbs">
                @for (img of s.images; track $index) {
                  <button
                    type="button"
                    [class.active]="$index === imageIndex()"
                    (click)="imageIndex.set($index)"
                    [attr.aria-label]="'catalog.image' | translate: { n: $index + 1 }"
                  >
                    <img appImageFallback [src]="img" alt="" />
                  </button>
                }
              </div>
            }
            <div class="section">
              <h2>{{ 'catalog.description' | translate }}</h2>
              <p class="description">{{ s.description }}</p>
            </div>
            @if (s.amenities?.length) {
              <div class="section">
                <h2>{{ 'catalog.amenities' | translate }}</h2>
                <ul class="chips">
                  @for (a of s.amenities; track a) {
                    <li>{{ a }}</li>
                  }
                </ul>
              </div>
            }
            @if (s.menu?.length) {
              <div class="section">
                <h2>{{ 'catalog.menu' | translate }}</h2>
                @for (m of s.menu; track m.name) {
                  <p>
                    <b>{{ m.name }}</b> — {{ m.pricePerPerson | money }}
                    {{ 'price.perPerson' | translate }}<br />
                    <span class="muted">{{ m.items.join('، ') }}</span>
                  </p>
                }
              </div>
            }
            @if (s.tiers.length) {
              <div class="section">
                <h2>{{ 'catalog.tiers' | translate }}</h2>
                @for (t of s.tiers; track t.name) {
                  <p>
                    <b>{{ t.name }}</b> — {{ t.price | money }}<br />
                    <span class="muted">{{ t.features.join('، ') }}</span>
                  </p>
                }
              </div>
            }
          </div>

          <div class="info">
            <h1 class="with-heart">
              {{ s.name }}<app-wishlist-button itemType="service" [itemId]="s.id" />
            </h1>
            <p>
              <a class="owner-link" [routerLink]="['/businesses', s.providerId]">{{
                ownerName()
              }}</a>
            </p>
            <div class="panel">
              <p class="price-line">
                {{ s.basePrice | money }} <small>{{ unitKey() | translate }}</small>
              </p>
              <dl class="specs">
                <dt>{{ 'catalog.workingHours' | translate }}</dt>
                <dd dir="ltr">{{ s.openTime }} – {{ s.closeTime }}</dd>
                <dt>{{ 'catalog.workingDays' | translate }}</dt>
                <dd>{{ workingDaysText() }}</dd>
                @if (s.maxGuests) {
                  <dt>{{ 'catalog.maxGuests' | translate }}</dt>
                  <dd>{{ s.maxGuests }}</dd>
                }
                @if (s.minOrder) {
                  <dt>{{ 'catalog.minOrder' | translate }}</dt>
                  <dd>{{ s.minOrder }}</dd>
                }
                @if (s.coveredAreas.length) {
                  <dt>{{ 'catalog.coveredAreas' | translate }}</dt>
                  <dd>{{ s.coveredAreas.join('، ') }}</dd>
                }
              </dl>
              @if (canOrder()) {
                <a mat-flat-button class="book" [routerLink]="[base(), s.id, 'book']">
                  <mat-icon>event</mat-icon>{{ 'booking.bookNow' | translate }}
                </a>
              } @else {
                <p class="muted">{{ 'catalog.browseOnly' | translate }}</p>
              }
            </div>
            @if (s.bookingTerms) {
              <div class="section">
                <h2>{{ 'catalog.bookingTerms' | translate }}</h2>
                <p class="description">{{ s.bookingTerms }}</p>
              </div>
            }
          </div>
        </div>

        <div class="feedback">
          <app-reviews-section targetType="service" [targetId]="s.id" />
          <app-comments-section targetType="service" [targetId]="s.id" />
        </div>
      }
    </section>
  `,
  styleUrl: './catalog.scss',
  styles: `
    .book {
      width: 100%;
      margin-block-start: var(--space-4);
    }
  `,
})
export class ServiceDetailsPage implements OnInit {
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
