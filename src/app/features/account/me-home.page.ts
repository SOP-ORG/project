import { Component, inject } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { AuthService } from '../../core/services/auth.service';

interface Tile {
  link: string;
  icon: string;
  key: string;
}

/** صفحات حساب العميل. */
export const ACCOUNT_TILES: Tile[] = [
  { link: '/me/profile', icon: 'person', key: 'me.profile' },
  { link: '/me/addresses', icon: 'home_pin', key: 'me.addresses' },
  { link: '/me/wishlist', icon: 'favorite', key: 'me.wishlist' },
  { link: '/me/reviews', icon: 'rate_review', key: 'me.reviews' },
  { link: '/me/orders', icon: 'shopping_bag', key: 'me.orders' },
  { link: '/me/rentals', icon: 'event_repeat', key: 'me.rentals' },
  { link: '/me/bookings', icon: 'event_available', key: 'me.bookings' },
  { link: '/events', icon: 'celebration', key: 'nav.myEvents' },
  { link: '/me/rfqs', icon: 'request_quote', key: 'nav.myRfqs' },
  { link: '/me/repeat', icon: 'replay', key: 'nav.repeatEvent' },
  { link: '/me/messages', icon: 'chat', key: 'me.messages' },
  { link: '/me/notifications', icon: 'notifications', key: 'me.notifications' },
  { link: '/ai', icon: 'auto_awesome', key: 'ai.hub.title' },
];

/** رئيسية حساب العميل. [الدليل: /me] */
@Component({
  selector: 'app-me-home-page',
  imports: [RouterLink, MatIconModule, TranslatePipe],
  template: `
    <section class="container page">
      <h1>{{ 'me.hello' | translate: { name: auth.currentUser()?.fullName } }}</h1>
      <p class="muted">{{ auth.currentUser()?.email }}</p>
      <div class="tiles">
        @for (t of tiles; track t.link) {
          <a class="tile" [routerLink]="t.link">
            <mat-icon>{{ t.icon }}</mat-icon>
            <strong>{{ t.key | translate }}</strong>
          </a>
        }
      </div>
    </section>
  `,
  styleUrl: './account.scss',
})
export class MeHomePage {
  protected readonly auth = inject(AuthService);
  protected readonly tiles = ACCOUNT_TILES;
}
