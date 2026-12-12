import { CityNamePipe } from '../../../shared/pipes/city-name.pipe';
import { CartInsightsComponent } from '../../../shared/components/cart-insights/cart-insights.component';
import { ReviewDigestComponent } from '../../../shared/components/review-digest/review-digest.component';
import {
  LatLng,
  LocationPickerComponent,
} from '../../../shared/components/location-picker/location-picker.component';
import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { DeliveryInfo, ShoppingCoachService } from '../../../core/services/shopping-coach.service';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatRadioModule } from '@angular/material/radio';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { Address, User } from '../../../core/models';
import { UsersApiService } from '../../../core/services/api';
import { AuthService } from '../../../core/services/auth.service';
import { CartService, shipmentsOf } from '../../../core/services/cart.service';
import { DeliveryService } from '../../../core/services/delivery.service';
import { DeliveryChoices, RequestFlowService } from '../../../core/services/request-flow.service';
import { ToastService } from '../../../core/services/toast.service';
import { addDays, todayLocal } from '../../../core/utils/date.utils';
import { DeliveryQuote } from '../../../core/utils/delivery.utils';
import { flowErrorKey } from '../../../core/utils/request.utils';
import { DeliveryPickerComponent } from '../../../shared/components/delivery-picker/delivery-picker.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';

export interface SubmittedState {
  orders: number;
  rentals: number;
  /** طلبات الشراء الجاهزة للدفع (لا تحتاج موافقة الشركة). */
  orderIds?: string[];
}

/**
 * مراجعة الطلب وإرساله (بدون دفع). [الدليل: 11 + 12 + 31]
 * الدفع يأتي بعد موافقة الشركة من صفحة «طلباتي».
 */
import { JORDAN_CITIES } from '../../../core/utils/delivery.utils';

@Component({
  selector: 'app-checkout-page',
  imports: [
    CityNamePipe,
    FormsModule,
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatRadioModule,
    MatIconModule,
    TranslatePipe,
    LocationPickerComponent,
    MoneyPipe,
    EmptyStateComponent,
    DeliveryPickerComponent,
    ReviewDigestComponent,
    CartInsightsComponent,
  ],
  template: `
    <section class="container page">
      <h1>{{ 'checkout.title' | translate }}</h1>

      @if (cart.items().length === 0) {
        <app-empty-state icon="shopping_cart" message="cart.empty">
          <a mat-flat-button routerLink="/products">{{ 'home.browseProducts' | translate }}</a>
        </app-empty-state>
      } @else {
        <app-cart-insights />
        <div class="layout">
          <div class="panel">
            <h2>{{ 'checkout.address' | translate }}</h2>
            @if (addresses().length) {
              <mat-radio-group class="addresses" [(ngModel)]="addressId">
                @for (a of addresses(); track a.id) {
                  <mat-radio-button [value]="a.id">
                    <b>{{ a.label }}</b> — {{ a.city | cityName | translate }}، {{ a.street }}
                  </mat-radio-button>
                }
              </mat-radio-group>
            }

            @if (showAddressForm() || !addresses().length) {
              <form class="address-form" [formGroup]="addressForm" (ngSubmit)="saveAddress()">
                <mat-form-field appearance="outline">
                  <mat-label>{{ 'checkout.addressLabel' | translate }}</mat-label>
                  <input matInput formControlName="label" />
                </mat-form-field>
                <mat-form-field appearance="outline">
                  <mat-label>{{ 'auth.city' | translate }}</mat-label>
                  <mat-select formControlName="city">
                    @for (c of cities; track c) {
                      <mat-option [value]="c">{{ c | cityName | translate }}</mat-option>
                    }
                  </mat-select>
                </mat-form-field>
                <mat-form-field appearance="outline" class="wide">
                  <mat-label>{{ 'checkout.street' | translate }}</mat-label>
                  <input matInput formControlName="street" />
                </mat-form-field>
                <app-location-picker [value]="location()" (picked)="location.set($event)" />
                <mat-form-field appearance="outline" class="wide">
                  <mat-label>{{ 'checkout.details' | translate }}</mat-label>
                  <input matInput formControlName="details" />
                </mat-form-field>
                <div class="wide">
                  <button
                    mat-stroked-button
                    type="submit"
                    [disabled]="addressForm.invalid || savingAddress()"
                  >
                    {{ 'checkout.saveAddress' | translate }}
                  </button>
                </div>
              </form>
            } @else {
              <button mat-button (click)="showAddressForm.set(true)">
                <mat-icon>add_location_alt</mat-icon>{{ 'checkout.newAddress' | translate }}
              </button>
            }
          </div>

          <div class="panel">
            <h2>{{ 'delivery.chooseTitle' | translate }}</h2>
            <p class="muted">{{ 'delivery.chooseHint' | translate }}</p>
            @for (sh of shipments(); track sh.key) {
              <div class="shipment">
                <h3>
                  {{
                    (sh.kind === 'order' ? 'delivery.shipmentOrder' : 'delivery.shipmentRental')
                      | translate
                  }}
                </h3>
                <p class="muted">{{ namesOf(sh.items) }}</p>
                <app-delivery-picker
                  [companies]="companies()"
                  [allowedIds]="sh.allowedIds"
                  [city]="city()"
                  (chosen)="choose(sh.key, $event)"
                />
              </div>
            }
          </div>

          <aside class="panel">
            <app-review-digest [items]="digestItems()" />
            <h2>{{ 'cost.summary' | translate }}</h2>
            <p>
              {{
                'checkout.willCreate' | translate: { orders: orderCount(), rentals: rentalCount() }
              }}
            </p>
            <p>{{ 'cost.items' | translate }}: {{ cart.total() | money }}</p>
            <p>{{ 'cost.delivery' | translate }}: {{ deliveryTotal() | money }}</p>
            <p class="amount">
              {{ 'cost.total' | translate }}: {{ cart.total() + deliveryTotal() | money }}
            </p>
            <p class="muted note">
              {{ (rentalCount() === 0 && orderCount() === 1 ? 'checkout.payNext' : 'checkout.noPaymentNow') | translate }}
            </p>
            @if (staleRentals().length) {
              <p class="error" role="alert">
                {{ 'checkout.staleRentals' | translate: { names: staleRentalNames() } }}
              </p>
            }
            <button
              mat-flat-button
              class="full"
              [disabled]="!addressId() || sending() || staleRentals().length > 0 || !allChosen()"
              (click)="submit()"
            >
              <mat-icon>send</mat-icon>{{ 'checkout.send' | translate }}
            </button>
          </aside>
        </div>
      }
    </section>
  `,
  styleUrl: '../customer.scss',
})
export class CheckoutPage {
  protected readonly location = signal<LatLng | null>(null);
  protected readonly cities = JORDAN_CITIES;
  protected readonly cart = inject(CartService);
  private readonly auth = inject(AuthService);
  private readonly usersApi = inject(UsersApiService);
  private readonly flow = inject(RequestFlowService);
  private readonly delivery = inject(DeliveryService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  protected readonly addresses = computed<Address[]>(
    () => this.auth.currentUser()?.addresses ?? [],
  );
  protected readonly addressId = signal(this.addresses()[0]?.id ?? '');
  /** مدينة العنوان المختار: تحدد شركات التوصيل التي تخدمه ورسومها. */
  protected readonly city = computed(
    () => this.addresses().find((a) => a.id === this.addressId())?.city ?? '',
  );
  protected readonly companies = signal<User[]>([]);
  protected readonly shipments = computed(() => shipmentsOf(this.cart.items()));
  /** «ما رأي الناس؟» لكل منتج قبل الدفع. */
  protected readonly digestItems = computed(() =>
    this.cart.items().map((i) => ({ productId: i.productId, name: i.name })),
  );
  /** اختيار كل رحلة: المفتاح = Shipment.key. */
  private readonly offers = signal<Record<string, DeliveryQuote | null>>({});
  protected readonly deliveryTotal = computed(() =>
    this.shipments().reduce((sum, sh) => sum + (this.offers()[sh.key]?.fee ?? 0), 0),
  );
  protected readonly allChosen = computed(
    () => this.shipments().length > 0 && this.shipments().every((sh) => !!this.offers()[sh.key]),
  );
  protected readonly showAddressForm = signal(false);
  protected readonly savingAddress = signal(false);
  protected readonly sending = signal(false);

  protected readonly orderCount = computed(
    () => this.cart.groups().filter((g) => g.buy.length).length,
  );
  protected readonly rentalCount = computed(() =>
    this.cart.groups().reduce((s, g) => s + g.rent.length, 0),
  );

  /** تأجيرات محفوظة في السلة من أيام سابقة وبدايتها قبل الغد. [ملحق §6.2] */
  protected readonly staleRentals = computed(() => {
    const minStart = addDays(todayLocal(), 1);
    return this.cart.items().filter((i) => i.kind === 'rent' && i.startDate < minStart);
  });
  protected readonly staleRentalNames = computed(() =>
    this.staleRentals()
      .map((i) => i.name)
      .join('، '),
  );

  protected readonly addressForm = inject(FormBuilder).nonNullable.group({
    label: ['', Validators.required],
    city: ['', Validators.required],
    street: ['', Validators.required],
    details: [''],
  });

  private readonly coach = inject(ShoppingCoachService);

  constructor() {
    this.delivery.companies().subscribe((list) => this.companies.set(list));
    const destroyRef = inject(DestroyRef);
    // توقف طويل قبل الإرسال: نوضح الرسوم والخطوات المتبقية.
    this.coach.watchIdle(destroyRef, () =>
      this.cart.items().length
        ? {
            stage: 'checkout',
            rows: [
              { label: 'cost.items', amount: this.cart.total() },
              { label: 'cost.delivery', amount: this.deliveryTotal() },
            ],
            total: this.cart.total() + this.deliveryTotal(),
            needsSignature: false,
            missing: [
              ...(this.addressId() ? [] : (['address'] as const)),
              ...(this.allChosen() ? [] : (['delivery'] as const)),
            ],
          }
        : null,
    );
    // بقاء عند اختيار التوصيل مع أكثر من شحنة: اقتراح تقليل الشحنات.
    const t = setTimeout(() => {
      if (this.shipments().length > 1) this.coach.deliveryHesitation(this.deliveryInfo(), 'idle');
    }, 40_000);
    destroyRef.onDestroy(() => clearTimeout(t));
  }

  private deliveryInfo(): DeliveryInfo {
    return { shipments: this.shipments(), deliveryTotal: this.deliveryTotal(), companyNames: new Map() };
  }

  protected choose(key: string, offer: DeliveryQuote | null): void {
    // تغيير اختيار سبق تحديده (لا الاختيار الأول التلقائي) يُعدّ تردداً.
    const prev = this.offers()[key];
    const changed = key in this.offers() && (prev?.fee !== offer?.fee || prev?.candidateIds.join() !== offer?.candidateIds.join());
    this.offers.update((o) => ({ ...o, [key]: offer }));
    if (changed) this.coach.deliveryHesitation(this.deliveryInfo(), 'changes');
  }

  protected namesOf(items: { name: string }[]): string {
    return items.map((i) => i.name).join('، ');
  }

  protected saveAddress(): void {
    const user = this.auth.currentUser();
    if (!user || this.addressForm.invalid) return;
    const v = this.addressForm.getRawValue();
    const address: Address = {
      id: crypto.randomUUID(),
      label: v.label.trim(),
      city: v.city.trim(),
      street: v.street.trim(),
      ...(this.location() ?? {}),
      details: v.details.trim() || undefined,
    };
    this.savingAddress.set(true);
    this.usersApi.patch(user.id, { addresses: [...(user.addresses ?? []), address] }).subscribe({
      next: (updated) => {
        this.auth.setCurrentUser(updated);
        this.addressId.set(address.id);
        this.addressForm.reset();
        this.location.set(null);
        this.showAddressForm.set(false);
        this.savingAddress.set(false);
      },
      error: () => this.savingAddress.set(false),
    });
  }

  protected submit(): void {
    const user = this.auth.currentUser();
    const address = this.addresses().find((a) => a.id === this.addressId());
    if (!user || !address || this.staleRentals().length || !this.allChosen()) return;
    this.sending.set(true);
    const groups = this.cart.groups();
    const choices: DeliveryChoices = {};
    for (const sh of this.shipments()) {
      const o = this.offers()[sh.key];
      if (o) choices[sh.key] = { fee: o.fee, candidateIds: o.candidateIds };
    }
    this.flow.submitCart(user.id, address, groups, choices).subscribe({
      next: (res) => {
        // ما أُرسل يُحذف من السلة دائماً، حتى لا يتكرر عند إعادة المحاولة.
        this.cart.removeMany(res.submittedKeys);
        if (res.failed > 0) {
          this.sending.set(false);
          this.toast.error('checkout.partialFailed', { n: res.failed });
          return;
        }
        // شراء واحد بلا تأجير: مباشرة لصفحة الدفع، فالشراء لا ينتظر موافقة الشركة.
        if (res.orders.length === 1 && res.rentals.length === 0) {
          void this.router.navigate(['/pay', 'order', res.orders[0].id], { replaceUrl: true });
          return;
        }
        const state: SubmittedState = {
          orders: res.orders.length,
          rentals: res.rentals.length,
          orderIds: res.orders.map((o) => o.id),
        };
        void this.router.navigateByUrl('/checkout/submitted', { state });
      },
      error: (err: unknown) => {
        this.sending.set(false);
        this.toast.error(flowErrorKey(err));
      },
    });
  }
}
