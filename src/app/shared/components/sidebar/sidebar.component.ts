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
    { path: '/company', label: 'nav.dashboard', icon: 'space_dashboard' },
    { path: '/company/ai', label: 'nav.ai', icon: 'auto_awesome' },
    { path: '/company/products', label: 'sidebar.products', icon: 'inventory_2' },
    { path: '/company/orders', label: 'sidebar.orders', icon: 'shopping_bag' },
    { path: '/company/rentals', label: 'sidebar.rentals', icon: 'event_repeat' },
    { path: '/company/inventory', label: 'sidebar.inventory', icon: 'warehouse' },
    { path: '/company/calendar', label: 'sidebar.calendar', icon: 'calendar_month' },
    { path: '/company/packages', label: 'sidebar.packages', icon: 'redeem' },
    { path: '/company/rfqs', label: 'sidebar.rfqs', icon: 'request_quote' },
    { path: '/company/opportunities', label: 'sidebar.opportunities', icon: 'insights' },
    { path: '/company/messages', label: 'sidebar.messages', icon: 'forum' },
    { path: '/company/reports', label: 'sidebar.reports', icon: 'bar_chart' },
    { path: '/company/profile', label: 'sidebar.profile', icon: 'storefront' },
  ],
  ServiceProvider: [
    { path: '/provider', label: 'nav.dashboard', icon: 'space_dashboard' },
    { path: '/provider/ai', label: 'nav.ai', icon: 'auto_awesome' },
    { path: '/provider/services', label: 'sidebar.services', icon: 'room_service' },
    { path: '/provider/bookings', label: 'sidebar.bookings', icon: 'event_available' },
    { path: '/provider/calendar', label: 'sidebar.calendar', icon: 'calendar_month' },
    { path: '/provider/packages', label: 'sidebar.packages', icon: 'redeem' },
    { path: '/provider/rfqs', label: 'sidebar.rfqs', icon: 'request_quote' },
    { path: '/provider/opportunities', label: 'sidebar.opportunities', icon: 'insights' },
    { path: '/provider/messages', label: 'sidebar.messages', icon: 'forum' },
    { path: '/provider/reports', label: 'sidebar.reports', icon: 'bar_chart' },
    { path: '/provider/profile', label: 'sidebar.profile', icon: 'storefront' },
  ],
  DeliveryCompany: [
    { path: '/delivery', label: 'nav.dashboard', icon: 'space_dashboard' },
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
    { path: '/admin', label: 'nav.dashboard', icon: 'space_dashboard' },
    { path: '/admin/users', label: 'sidebar.users', icon: 'group' },
    { path: '/admin/businesses', label: 'sidebar.businesses', icon: 'verified_user' },
    { path: '/admin/products', label: 'sidebar.products', icon: 'inventory_2' },
    { path: '/admin/services', label: 'sidebar.services', icon: 'room_service' },
    { path: '/admin/categories', label: 'sidebar.categories', icon: 'category' },
    { path: '/admin/orders', label: 'sidebar.orders', icon: 'shopping_bag' },
    { path: '/admin/bookings', label: 'sidebar.bookings', icon: 'event_available' },
    { path: '/admin/reports', label: 'sidebar.reports', icon: 'bar_chart' },
    { path: '/admin/opportunities', label: 'sidebar.opportunities', icon: 'insights' },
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
        <a routerLink="/" class="brand" [attr.aria-label]="'nav.brandAlt' | translate">
          <i class="brand-full" style="mask-image: url(images/rattiva-logo.png)"></i>
          <i class="brand-mark" style="mask-image: url(images/rattiva-logo.png)"></i>
        </a>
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
      <a routerLink="/" class="brand" [attr.aria-label]="'nav.brandAlt' | translate">
        <i class="brand-full" style="mask-image: url(images/rattiva-logo.png)"></i>
        <i class="brand-mark" style="mask-image: url(images/rattiva-logo.png)"></i>
      </a>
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
      display: flex;
      flex-direction: column;
      gap: 4px;
      inline-size: 100%;
      block-size: 100%;
      padding: 6px;
      overflow-x: hidden;
      overflow-y: auto;
      scrollbar-width: thin;
      background: var(--glass-frost, var(--surface));
      border: 1px solid var(--border);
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
    /* الشعار أعلى الإطار، والروابط تحته تتقاسم الارتفاع حتى لا يبقى فراغ كبير. */
    .icon-rail a {
      flex: 1 0 42px;
      max-block-size: 64px;
    }
    /* الشعار بلا خلفية: كامل عند التوسّع، والعلامة وحدها عند الضيق. */
    .icon-rail .brand {
      flex: none;
      min-block-size: 0;
      max-block-size: none;
      margin-block: 4px 12px;
    }
    .icon-rail .brand:hover {
      background: none;
    }
    .brand {
      --open: var(--dashboard-rail-label-opacity, 1);
      position: relative;
      display: block;
      block-size: calc(44px + 28px * var(--open));
      overflow: hidden;
    }
    /* الصورة قناع، فيأتي لون الشعار من الوضع: نبيذي في الفاتح وأبيض في الداكن. */
    .brand i {
      position: absolute;
      inset: 0;
      margin: auto;
      background-color: var(--brand-wine);
      mask-repeat: no-repeat;
      transition: opacity var(--dashboard-rail-motion, 0s);
    }
    :host-context(html.dark) .brand i {
      background-color: var(--brand-white);
    }
    .brand-full {
      width: 156px;
      height: 62px;
      mask-size: 100% 100%;
      opacity: var(--open);
    }
    /* قصّ العلامة "R" من يسار ملف الشعار. */
    .brand-mark {
      width: 30px;
      height: 35px;
      mask-size: 94.5px 37.6px;
      mask-position: 0 0;
      opacity: calc(1 - var(--open));
    }
    :host > .brand {
      margin: 10px 12px;
    }
    .icon-rail a:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: -2px;
    }
    .icon-rail a.active {
      background: var(--brand-wine);
      color: var(--brand-white);
    }

    /* --primary فضي في الداكن فيظهر رمادياً، لذا لون الوقوف من ألوان العلامة في الوضعين. */
    .icon-rail {
      --hover-tint: var(--brand-wine);
    }
    :host-context(html.dark) .icon-rail {
      --hover-tint: var(--brand-rose);
    }
    /* الخمري قاتم على الخلفية الداكنة، فالرابط النشط فيها وردي. */
    :host-context(html.dark) .icon-rail a.active {
      background: var(--brand-rose);
    }
    /* الوقوف على رابط: تدرّج ناعم من لون المشروع، وشريط يطلع من الحافة، والأيقونة تكبر. */
    .icon-rail a:not(.brand) {
      position: relative;
      transition:
        background-color 0.25s,
        box-shadow 0.25s;
    }
    .icon-rail a:not(.brand)::before {
      content: '';
      position: absolute;
      inset-inline-start: 4px;
      inline-size: 4px;
      block-size: 50%;
      inset-block-start: 25%;
      border-radius: 4px;
      background: var(--hover-tint);
      transform: scaleY(0);
      transition: transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1);
    }
    .icon-rail a:not(.brand) mat-icon,
    .icon-rail a:not(.brand) span {
      transition:
        transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1),
        opacity var(--dashboard-rail-motion, 0s);
    }
    .icon-rail a:not(.brand, .active):is(:hover, :focus-visible) {
      background: linear-gradient(
        to right,
        color-mix(in srgb, var(--hover-tint) 18%, transparent),
        color-mix(in srgb, var(--hover-tint) 5%, transparent)
      );
      box-shadow:
        inset 0 0 0 1px color-mix(in srgb, var(--hover-tint) 22%, transparent),
        0 6px 16px color-mix(in srgb, var(--hover-tint) 14%, transparent);
    }
    :host-context([dir='rtl']) .icon-rail a:not(.brand, .active):is(:hover, :focus-visible) {
      background: linear-gradient(
        to left,
        color-mix(in srgb, var(--hover-tint) 18%, transparent),
        color-mix(in srgb, var(--hover-tint) 5%, transparent)
      );
    }
    .icon-rail a:not(.brand, .active):is(:hover, :focus-visible)::before {
      transform: scaleY(1);
    }
    .icon-rail a:not(.brand):is(:hover, :focus-visible) mat-icon {
      transform: scale(1.18) rotate(-6deg);
    }
    .icon-rail a:not(.brand):is(:hover, :focus-visible) span {
      transform: translateX(4px);
    }
    :host-context([dir='rtl']) .icon-rail a:not(.brand):is(:hover, :focus-visible) span {
      transform: translateX(-4px);
    }
    .icon-rail a:not(.brand):active mat-icon {
      transform: scale(0.95);
    }
    @media (prefers-reduced-motion: reduce) {
      .icon-rail a:not(.brand)::before,
      .icon-rail a:not(.brand) mat-icon,
      .icon-rail a:not(.brand) span {
        transition: none;
      }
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
