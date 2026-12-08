import { Component, inject } from '@angular/core';
import { MatBadgeModule } from '@angular/material/badge';
import { CartService } from '../../../core/services/cart.service';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatToolbarModule } from '@angular/material/toolbar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import {
  CurrencySwitcherComponent,
  LanguageSwitcherComponent,
  ThemeToggleComponent,
} from '../switchers/switchers';
import { NotificationBellComponent } from '../notification-bell/notification-bell.component';
import { UserMenuComponent } from '../user-menu/user-menu.component';

export interface NavLink {
  path: string;
  label: string; // مفتاح ترجمة
}

export const PUBLIC_NAV_LINKS: NavLink[] = [
  { path: '/products', label: 'nav.products' },
  { path: '/services', label: 'nav.services' },
  { path: '/venues', label: 'nav.venues' },
  { path: '/catering', label: 'nav.catering' },
  { path: '/packages', label: 'nav.packages' },
  { path: '/businesses', label: 'nav.businesses' },
];

/** الشعار، الروابط، البحث العام، السلة، الإشعارات، اللغة، العملة، الثيم، قائمة الحساب. */
@Component({
  selector: 'app-navbar',
  imports: [
    MatBadgeModule,
    MatToolbarModule,
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    MatTooltipModule,
    RouterLink,
    RouterLinkActive,
    TranslatePipe,
    LanguageSwitcherComponent,
    CurrencySwitcherComponent,
    ThemeToggleComponent,
    UserMenuComponent,
    NotificationBellComponent,
  ],
  templateUrl: './navbar.component.html',
  styleUrl: './navbar.component.scss',
})
export class NavbarComponent {
  protected readonly cart = inject(CartService);
  private readonly router = inject(Router);
  protected readonly links = PUBLIC_NAV_LINKS;

  protected search(event: Event, input: HTMLInputElement): void {
    event.preventDefault();
    const q = input.value.trim();
    if (q) void this.router.navigate(['/search'], { queryParams: { q } });
  }
}
