import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { CartService } from '../../../core/services/cart.service';
import { SharedCartService } from '../../../core/services/shared-cart.service';

/** شريط ثابت أثناء التسوق لسلة شخص آخر: من يدفع، وكم اخترت، وزر الإرسال. */
@Component({
  selector: 'app-shared-cart-banner',
  imports: [MatButtonModule, MatIconModule, RouterLink, TranslatePipe],
  template: `
    @if (shared.guest(); as g) {
      <div class="bar" role="status">
        <mat-icon aria-hidden="true">group</mat-icon>
        <span>{{ 'sharedCart.banner' | translate: { name: g.ownerName, n: cart.count() } }}</span>
        <a mat-flat-button routerLink="/cart">{{ 'sharedCart.review' | translate }}</a>
      </div>
    }
  `,
  styles: `
    .bar {
      position: sticky;
      top: 0;
      z-index: 20;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: center;
      gap: var(--space-3);
      padding: 8px var(--space-4);
      background: var(--primary);
      color: var(--on-primary, #fff);
      font-weight: 600;
    }
    .bar a {
      background: #fff !important;
      color: var(--primary) !important;
    }
  `,
})
export class SharedCartBannerComponent {
  protected readonly shared = inject(SharedCartService);
  protected readonly cart = inject(CartService);
}
