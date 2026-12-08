import { Routes } from '@angular/router';
import { soon } from '../../shared/routing/coming-soon.route';

const requestList = () => import('../requests/request-list.page').then((m) => m.RequestListPage);

/** لوحة مزوّد الخدمة (/provider). الرقم = العضو المسؤول حسب الدليل. */
export const PROVIDER_ROUTES: Routes = [
  soon('', 7, { pathMatch: 'full' }),
  soon('profile', 2),
  soon('services', 3),
  soon('packages', 5),
  { path: 'bookings', data: { kind: 'booking', perspective: 'owner' }, loadComponent: requestList },
  soon('calendar', 4),
  soon('rfqs', 6),
  soon('messages', 6),
  soon('reports', 7),
  soon('**', 1),
];
