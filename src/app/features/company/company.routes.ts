import { Routes } from '@angular/router';
import { soon } from '../../shared/routing/coming-soon.route';

const requestList = () => import('../requests/request-list.page').then((m) => m.RequestListPage);

/** لوحة الشركة (/company). الرقم = العضو المسؤول حسب الدليل. */
export const COMPANY_ROUTES: Routes = [
  soon('', 7, { pathMatch: 'full' }),
  soon('profile', 2),
  soon('products', 3),
  soon('inventory', 3),
  soon('packages', 5),
  { path: 'orders', data: { kind: 'order', perspective: 'owner' }, loadComponent: requestList },
  { path: 'rentals', data: { kind: 'rental', perspective: 'owner' }, loadComponent: requestList },
  soon('calendar', 4),
  soon('rfqs', 6),
  soon('messages', 6),
  soon('reports', 7),
  soon('**', 1),
];
