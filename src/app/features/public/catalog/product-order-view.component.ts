import { ToastService } from '../../../core/services/toast.service';
import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { FormGroupDirective, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { CartService } from '../../../core/services/cart.service';
import { CostBreakdownComponent } from '../../../shared/components/cost-breakdown/cost-breakdown.component';
import { StarRatingComponent } from '../../../shared/components/star-rating/star-rating.component';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';
import { ProductDetailsPage } from './product-details.page';

/** Reuses the existing product controller: authorization, live availability, pricing and cart validation. */
@Component({
  selector: 'app-product-order-view',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    TranslatePipe,
    MoneyPipe,
    StarRatingComponent,
    CostBreakdownComponent,
  ],
  templateUrl: './product-order-view.component.html',
  styleUrl: './product-order-view.component.scss',
})
export class ProductOrderViewComponent extends ProductDetailsPage {
  readonly initialOffer = input<'sale' | 'rent'>('sale');
  readonly cartAdded = output<void>();
  protected readonly mode = signal<'buy' | 'rent'>('buy');
  protected readonly activeMode = computed(() => (this.canBuy() ? this.mode() : 'rent'));
  protected readonly added = signal(false);
  private readonly shelfRouter = inject(Router);
  private readonly shelfToast = inject(ToastService);
  private readonly shelfCart = inject(CartService);
  private timer?: ReturnType<typeof setTimeout>;

  constructor() {
    super();
    effect(() => this.mode.set(this.initialOffer() === 'rent' ? 'rent' : 'buy'));
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  protected changeQuantity(delta: number, rent = false): void {
    const control = rent ? this.rentForm.controls.quantity : this.buyForm.controls.quantity;
    const limit = rent ? this.rentAvailable() : this.saleAvailable();
    control.setValue(Math.max(1, Math.min(limit, (Number(control.value) || 1) + delta)));
    control.markAsTouched();
  }

  protected override addToCartBuy(form?: FormGroupDirective): void {
    if (!this.product() || !this.canOrder() || this.buyForm.invalid) return;
    if (this.loginRequired()) return;
    const before = this.shelfCart.count();
    super.addToCartBuy(form);
    this.confirmAdded(before);
  }
  protected override addToCartRent(form?: FormGroupDirective): void {
    if (!this.product() || !this.canOrder() || this.rentForm.invalid) return;
    if (this.loginRequired()) return;
    const before = this.shelfCart.count();
    super.addToCartRent(form);
    this.confirmAdded(before);
  }
  private loginRequired(): boolean {
    if (this.auth.isLoggedIn() || this.sharedCartSession.guest()) return false;
    this.shelfToast.info('cart.loginFirst');
    void this.shelfRouter.navigate(['/login'], {
      queryParams: { returnUrl: `/products/${this.id()}` },
    });
    return true;
  }
  private confirmAdded(before: number): void {
    if (this.shelfCart.count() <= before) return;
    this.added.set(true);
    this.cartAdded.emit();
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.added.set(false), 1800);
  }
}
