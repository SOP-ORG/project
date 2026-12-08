import { Routes } from '@angular/router';
import { soon } from '../../shared/routing/coming-soon.route';

/** لوحة الشركة (/company). الرقم = العضو المسؤول حسب الدليل. */
export const COMPANY_ROUTES: Routes = [
  soon('', 7, { pathMatch: 'full' }),
  soon('profile', 2),
  soon('products', 3),
  soon('inventory', 3),
  soon('packages', 5),
  soon('orders', 4),
  soon('rentals', 4),
  soon('calendar', 4),
  soon('rfqs', 6),
  soon('messages', 6),
  soon('reports', 7),
  soon('**', 1),
];
