import { Component, computed, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatListModule } from '@angular/material/list';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { Role } from '../../../core/models';

export interface SidebarItem {
  path: string;
  label: string; // مفتاح ترجمة
  icon: string;
}

/** بنود اللوحة لكل دور، حسب جداول الصفحات في الدليل. */
export const SIDEBAR_ITEMS: Partial<Record<Role, SidebarItem[]>> = {
  Company: [
    { path: '/company', label: 'sidebar.home', icon: 'space_dashboard' },
    { path: '/company/products', label: 'sidebar.products', icon: 'inventory_2' },
    { path: '/company/orders', label: 'sidebar.orders', icon: 'shopping_bag' },
    { path: '/company/rentals', label: 'sidebar.rentals', icon: 'event_repeat' },
    { path: '/company/inventory', label: 'sidebar.inventory', icon: 'warehouse' },
    { path: '/company/calendar', label: 'sidebar.calendar', icon: 'calendar_month' },
    { path: '/company/packages', label: 'sidebar.packages', icon: 'redeem' },
    { path: '/company/rfqs', label: 'sidebar.rfqs', icon: 'request_quote' },
    { path: '/company/messages', label: 'sidebar.messages', icon: 'forum' },
    { path: '/company/reports', label: 'sidebar.reports', icon: 'bar_chart' },
    { path: '/company/profile', label: 'sidebar.profile', icon: 'storefront' },
  ],
  ServiceProvider: [
    { path: '/provider', label: 'sidebar.home', icon: 'space_dashboard' },
    { path: '/provider/services', label: 'sidebar.services', icon: 'room_service' },
    { path: '/provider/bookings', label: 'sidebar.bookings', icon: 'event_available' },
    { path: '/provider/calendar', label: 'sidebar.calendar', icon: 'calendar_month' },
    { path: '/provider/packages', label: 'sidebar.packages', icon: 'redeem' },
    { path: '/provider/rfqs', label: 'sidebar.rfqs', icon: 'request_quote' },
    { path: '/provider/messages', label: 'sidebar.messages', icon: 'forum' },
    { path: '/provider/reports', label: 'sidebar.reports', icon: 'bar_chart' },
    { path: '/provider/profile', label: 'sidebar.profile', icon: 'storefront' },
  ],
  DeliveryCompany: [
    { path: '/delivery', label: 'sidebar.home', icon: 'space_dashboard' },
    { path: '/delivery/requests', label: 'sidebar.deliveryRequests', icon: 'local_shipping' },
    { path: '/delivery/workers', label: 'sidebar.workers', icon: 'badge' },
    { path: '/delivery/zones', label: 'sidebar.zones', icon: 'map' },
    { path: '/delivery/profile', label: 'sidebar.profile', icon: 'storefront' },
  ],
  DeliveryWorker: [
    { path: '/worker', label: 'sidebar.myDeliveries', icon: 'local_shipping' },
    { path: '/worker/history', label: 'sidebar.deliveryHistory', icon: 'history' },
  ],
  Admin: [
    { path: '/admin', label: 'sidebar.home', icon: 'space_dashboard' },
    { path: '/admin/users', label: 'sidebar.users', icon: 'group' },
    { path: '/admin/businesses', label: 'sidebar.businesses', icon: 'verified_user' },
    { path: '/admin/products', label: 'sidebar.products', icon: 'inventory_2' },
    { path: '/admin/services', label: 'sidebar.services', icon: 'room_service' },
    { path: '/admin/categories', label: 'sidebar.categories', icon: 'category' },
    { path: '/admin/orders', label: 'sidebar.orders', icon: 'shopping_bag' },
    { path: '/admin/bookings', label: 'sidebar.bookings', icon: 'event_available' },
    { path: '/admin/reports', label: 'sidebar.reports', icon: 'bar_chart' },
    { path: '/admin/moderation', label: 'sidebar.moderation', icon: 'shield' },
  ],
};

/** قائمة اللوحة، تتغير بنودها حسب الدور. */
@Component({
  selector: 'app-sidebar',
  imports: [MatListModule, MatIconModule, RouterLink, RouterLinkActive, TranslatePipe],
  template: `
    @if (compact()) {
      <nav class="icon-rail" [attr.aria-label]="'nav.primary' | translate">
        @for (item of items(); track item.path) {
          <a
            [routerLink]="item.path"
            routerLinkActive="active"
            [routerLinkActiveOptions]="{ exact: isHome(item) }"
            ariaCurrentWhenActive="page"
            [attr.aria-label]="item.label | translate"
            [attr.title]="item.label | translate"
          >
            <mat-icon>{{ item.icon }}</mat-icon>
            <span>{{ item.label | translate }}</span>
          </a>
        }
      </nav>
    } @else {
      <mat-nav-list [attr.aria-label]="'nav.primary' | translate">
        @for (item of items(); track item.path) {
          <a
            mat-list-item
            [routerLink]="item.path"
            routerLinkActive="active"
            [routerLinkActiveOptions]="{ exact: isHome(item) }"
            #rla="routerLinkActive"
            [activated]="rla.isActive"
            ariaCurrentWhenActive="page"
          >
            <mat-icon matListItemIcon>{{ item.icon }}</mat-icon>
            <span matListItemTitle>{{ item.label | translate }}</span>
          </a>
        }
      </mat-nav-list>
    }
  `,
  styles: `
    .icon-rail {
      box-sizing: border-box;
      display: grid;
      align-content: safe center;
      gap: 4px;
      inline-size: 100%;
      block-size: 100%;
      padding: 6px;
      overflow-x: hidden;
      overflow-y: auto;
      scrollbar-width: thin;
      background: var(--glass-frost, var(--surface));
      border: 1px solid var(--glass-edge, var(--border));
      border-radius: 24px;
      backdrop-filter: var(--glass-blur, blur(22px));
      box-shadow: inset 0 0 0 1px var(--glass-edge, transparent);
    }
    .icon-rail a {
      display: grid;
      grid-template-columns: 44px minmax(0, 1fr);
      align-items: center;
      min-block-size: 42px;
      border-radius: 999px;
      color: var(--text);
      text-decoration: none;
    }
    .icon-rail a mat-icon {
      justify-self: center;
    }
    .icon-rail a span {
      overflow: hidden;
      padding-inline-end: 10px;
      font-size: 0.875rem;
      white-space: nowrap;
      text-overflow: ellipsis;
      opacity: var(--dashboard-rail-label-opacity, 0);
      transition: opacity var(--dashboard-rail-motion, 0s);
    }
    .icon-rail a:hover {
      background: var(--primary-soft);
    }
    .icon-rail a:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: -2px;
    }
    .icon-rail a.active {
      background: var(--accent-soft, var(--primary));
      color: var(--accent-ink, var(--on-primary));
    }
  `,
})
export class SidebarComponent {
  readonly role = input<Role | null>(null);
  readonly compact = input(false);
  protected readonly items = computed(() => SIDEBAR_ITEMS[this.role() ?? 'Customer'] ?? []);

  /** رابط الرئيسية يُفعَّل فقط عند التطابق التام، وإلا يبقى مفعّلاً في كل الصفحات. */
  protected isHome(item: SidebarItem): boolean {
    return item.path.split('/').length === 2;
  }
}
