import { Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { CartItem, cartItemTotal, CartService } from '../../../core/services/cart.service';
import { calculateRentalCost } from '../../../core/services/pricing.service';
import { CartItemEditorComponent } from './cart-item-editor.component';
import { CartInsightsComponent } from '../../../shared/components/cart-insights/cart-insights.component';
import { SharedCartPanelComponent } from '../../../shared/components/shared-cart/shared-cart-panel.component';
import { SharedCartService } from '../../../core/services/shared-cart.service';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ImageFallbackDirective } from '../../../shared/directives/image-fallback.directive';
import { LocalDatePipe } from '../../../shared/pipes/local-date.pipe';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';

/** السلة (شراء + تأجير) مجمّعة حسب الشركة. [الدليل: صفحة 30] */
@Component({
  selector: 'app-cart-page',
  imports: [
    RouterLink,
    MatButtonModule,
    MatCheckboxModule,
    MatIconModule,
    TranslatePipe,
    MoneyPipe,
    LocalDatePipe,
    ImageFallbackDirective,
    EmptyStateComponent,
    SharedCartPanelComponent,
    CartInsightsComponent,
    CartItemEditorComponent,
  ],
  template: `
    <section class="container page">
      <h1>{{ 'cart.title' | translate }}</h1>
      <app-shared-cart-panel />

      @if (cart.items().length === 0) {
        <app-empty-state icon="shopping_cart" message="cart.empty">
          <a mat-flat-button routerLink="/products">{{ 'home.browseProducts' | translate }}</a>
        </app-empty-state>
      } @else {
        <div class="layout">
          <div>
            <app-cart-insights />
            @for (g of cart.groups(); track g.companyId; let gi = $index) {
              <div class="group">
                <h2 class="group-title">
                  <mat-icon>storefront</mat-icon>{{ 'cart.fromCompany' | translate: { n: gi + 1 } }}
                </h2>
                @for (i of [...g.buy, ...g.rent]; track i.key) {
                  <article class="line">
                    <img
                      appImageFallback
                      [src]="i.image || 'images/placeholder.svg'"
                      [alt]="i.name"
                    />
                    <div>
                      <h3>{{ i.name }}</h3>
                      @if (i.kind === 'rent') {
                        <p class="muted">
                          {{ 'offer.rent' | translate }} · {{ i.startDate | localDate }} ←
                          {{ i.endDate | localDate }} ({{
                            'cost.days' | translate: { n: days(i) }
                          }})
                        </p>
                        <p class="muted">{{ 'cart.rentIncludes' | translate }}</p>
                        @if (i.setupFee > 0) {
                          <p class="muted">
                            {{
                              'delivery.setupIncludedAmount'
                                | translate: { fee: (i.setupFee * i.quantity | money) }
                            }}
                          </p>
                        }
                      } @else {
                        <p class="muted">
                          {{ 'offer.sale' | translate }} · {{ i.unitPrice | money }}
                        </p>
                        @if (i.setupFee > 0) {
                          <mat-checkbox
                            [checked]="i.setup"
                            (change)="cart.setSetup(i.key, $event.checked)"
                          >
                            {{
                              'delivery.setupOptional' | translate: { fee: (i.setupFee | money) }
                            }}
                          </mat-checkbox>
                        }
                      }
                    </div>
                    <div class="line-end">
                      <span class="qty">
                        <button
                          mat-icon-button
                          (click)="cart.setQuantity(i.key, i.quantity - 1)"
                          [attr.aria-label]="'cart.decrease' | translate"
                        >
                          <mat-icon>remove</mat-icon>
                        </button>
                        <span>{{ i.quantity }}</span>
                        <button
                          mat-icon-button
                          (click)="cart.setQuantity(i.key, i.quantity + 1)"
                          [attr.aria-label]="'cart.increase' | translate"
                        >
                          <mat-icon>add</mat-icon>
                        </button>
                      </span>
                      <span class="amount">{{ total(i) | money }}</span>
                      <button
                        mat-button
                        (click)="editing.set(editing() === i.key ? null : i.key)"
                        [attr.aria-expanded]="editing() === i.key"
                      >
                        <mat-icon>edit</mat-icon>{{ 'cart.edit.button' | translate }}
                      </button>
                      <button mat-button class="error" (click)="cart.remove(i.key)">
                        {{ 'common.remove' | translate }}
                      </button>
                    </div>
                    @if (editing() === i.key) {
                      <app-cart-item-editor [item]="i" (closed)="editing.set(null)" />
                    }
                  </article>
                }
                <p class="muted note">{{ 'cart.deliveryAtCheckout' | translate }}</p>
              </div>
            }
          </div>

          <aside class="panel">
            <h2>{{ 'cost.summary' | translate }}</h2>
            <p class="amount">{{ 'cost.total' | translate }}: {{ cart.total() | money }}</p>
            <p class="muted note">{{ 'cart.splitNote' | translate }}</p>
            @if (!shared.guest()) {
              <a mat-flat-button class="full" routerLink="/checkout">{{
                'cart.checkout' | translate
              }}</a>
            }
          </aside>
        </div>
      }
    </section>
  `,
  styleUrl: '../customer.scss',
})
export class CartPage {
  protected readonly cart = inject(CartService);
  protected readonly shared = inject(SharedCartService);
  /** مفتاح البند المفتوح للتعديل الآن. */
  protected readonly editing = signal<string | null>(null);

  protected total(i: CartItem): number {
    return cartItemTotal(i);
  }

  protected days(i: CartItem): number {
    return i.kind === 'rent' ? calculateRentalCost(i.pricing, i.startDate, i.endDate, 1).days : 0;
  }
}
