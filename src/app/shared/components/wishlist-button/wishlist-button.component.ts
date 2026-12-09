import { Component, computed, inject, input, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { WishlistItem } from '../../../core/models';
import { AccountService } from '../../../core/services/account.service';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';
import { inWishlist } from '../../../core/utils/account.utils';

/**
 * زر المفضلة (قلب) للمنتج أو الخدمة أو الباقة. للعميل فقط؛ الزائر يُحوَّل لتسجيل الدخول.
 * [الدليل: /me/wishlist]
 */
@Component({
  selector: 'app-wishlist-button',
  imports: [MatButtonModule, MatIconModule, MatTooltipModule, TranslatePipe],
  template: `
    @if (visible()) {
      <button
        mat-icon-button
        type="button"
        (click)="toggle()"
        [disabled]="busy()"
        [class.on]="active()"
        [matTooltip]="(active() ? 'me.wishlistRemove' : 'me.wishlistAdd') | translate"
        [attr.aria-label]="(active() ? 'me.wishlistRemove' : 'me.wishlistAdd') | translate"
        [attr.aria-pressed]="active()"
      >
        <mat-icon>{{ active() ? 'favorite' : 'favorite_border' }}</mat-icon>
      </button>
    }
  `,
  styles: `
    .on mat-icon {
      color: var(--danger);
    }
  `,
})
export class WishlistButtonComponent {
  private readonly auth = inject(AuthService);
  private readonly account = inject(AccountService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  readonly itemType = input.required<WishlistItem['itemType']>();
  readonly itemId = input.required<string>();

  protected readonly busy = signal(false);
  protected readonly visible = computed(() => {
    const role = this.auth.currentUser()?.role;
    return !role || role === 'Customer';
  });
  protected readonly active = computed(() =>
    inWishlist(this.auth.currentUser()?.wishlist, {
      itemType: this.itemType(),
      itemId: this.itemId(),
    }),
  );

  protected toggle(): void {
    const user = this.auth.currentUser();
    if (!user) {
      void this.router.navigate(['/login'], { queryParams: { returnUrl: this.router.url } });
      return;
    }
    const wasActive = this.active();
    this.busy.set(true);
    this.account
      .toggleWishlist(user, { itemType: this.itemType(), itemId: this.itemId() })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.toast.success(wasActive ? 'me.wishlistRemoved' : 'me.wishlistAdded');
        },
        error: () => {
          this.busy.set(false);
          this.toast.error('errors.generic');
        },
      });
  }
}
