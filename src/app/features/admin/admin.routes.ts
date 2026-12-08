import { Routes } from '@angular/router';
import { soon } from '../../shared/routing/coming-soon.route';

/** لوحة الأدمن (/admin). الرقم = العضو المسؤول حسب الدليل. */
export const ADMIN_ROUTES: Routes = [
  soon('', 7, { pathMatch: 'full' }),
  soon('users', 2),
  {
    path: 'businesses',
    loadComponent: () =>
      import('./businesses/manage-businesses.page').then((m) => m.ManageBusinessesPage),
  },
  soon('categories', 3),
  soon('products', 3),
  soon('services', 3),
  soon('orders', 4),
  soon('bookings', 4),
  soon('moderation', 7),
  soon('reports', 7),
  soon('**', 1),
];
