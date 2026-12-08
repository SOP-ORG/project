import { Routes } from '@angular/router';
import { authGuard, customerGuards, guestGuard } from '../../core/guards/auth.guards';
import { soon } from '../../shared/routing/coming-soon.route';

/** الصفحات العامة وحساب العميل داخل PublicLayout. */
export const PUBLIC_ROUTES: Routes = [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () => import('./home/home.page').then((m) => m.HomePage),
  },

  // الدخول والتسجيل (العضو 2)
  soon('login', 2, { canActivate: [guestGuard] }),
  soon('register', 2, { canActivate: [guestGuard] }),
  {
    path: 'account/pending',
    canActivate: [authGuard],
    data: { kind: 'pending' },
    loadComponent: () =>
      import('../auth/account-status/account-status.page').then((m) => m.AccountStatusPage),
  },
  {
    path: 'account/suspended',
    canActivate: [authGuard],
    data: { kind: 'suspended' },
    loadComponent: () =>
      import('../auth/account-status/account-status.page').then((m) => m.AccountStatusPage),
  },

  // التصفّح العام (العضو 3 والعضو 5)
  soon('products', 3),
  soon('products/:id', 3),
  soon('services', 3),
  soon('services/:id', 3),
  soon('venues', 3),
  soon('catering', 3),
  soon('businesses', 3),
  soon('businesses/:id', 3),
  soon('packages', 5),
  soon('packages/:id', 5),
  soon('search', 5),
  soon('about', 5),
  soon('contact', 5),

  // العميل (العضو 4 والعضو 5 والعضو 6)
  soon('cart', 4, { canActivate: customerGuards, data: { owner: 4, roles: ['Customer'] } }),
  soon('checkout', 4, { canActivate: customerGuards, data: { owner: 4, roles: ['Customer'] } }),
  soon('me', 4, { canActivate: customerGuards, data: { owner: 4, roles: ['Customer'] } }),
  soon('me/orders', 4, { canActivate: customerGuards, data: { owner: 4, roles: ['Customer'] } }),
  soon('me/rentals', 4, { canActivate: customerGuards, data: { owner: 4, roles: ['Customer'] } }),
  soon('me/bookings', 4, { canActivate: customerGuards, data: { owner: 4, roles: ['Customer'] } }),
  soon('me/rfqs', 6, { canActivate: customerGuards, data: { owner: 6, roles: ['Customer'] } }),
  soon('me/messages', 6, { canActivate: customerGuards, data: { owner: 6, roles: ['Customer'] } }),
  soon('planner', 5, { canActivate: customerGuards, data: { owner: 5, roles: ['Customer'] } }),

  {
    path: '**',
    loadComponent: () => import('./not-found/not-found.page').then((m) => m.NotFoundPage),
  },
];
