import { Routes } from '@angular/router';
import { soon } from '../../shared/routing/coming-soon.route';

const adminList = () => import('./lists/admin-list.page').then((m) => m.AdminListPage);

/** لوحة الأدمن (/admin). الرقم = العضو المسؤول حسب الدليل. */
export const ADMIN_ROUTES: Routes = [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () => import('./home/admin-home.page').then((m) => m.AdminHomePage),
  },
  {
    path: 'users',
    loadComponent: () => import('./users/manage-users.page').then((m) => m.ManageUsersPage),
  },
  {
    path: 'businesses',
    loadComponent: () =>
      import('./businesses/manage-businesses.page').then((m) => m.ManageBusinessesPage),
  },
  {
    path: 'categories',
    loadComponent: () =>
      import('./categories/manage-categories.page').then((m) => m.ManageCategoriesPage),
  },
  {
    path: 'products',
    data: { kind: 'products' },
    loadComponent: adminList,
  },
  {
    path: 'services',
    data: { kind: 'services' },
    loadComponent: adminList,
  },
  {
    path: 'orders',
    data: { kind: 'orders' },
    loadComponent: adminList,
  },
  {
    path: 'bookings',
    data: { kind: 'bookings' },
    loadComponent: adminList,
  },
  {
    path: 'moderation',
    loadComponent: () => import('./moderation/moderation.page').then((m) => m.ModerationPage),
  },
  {
    path: 'reports',
    loadComponent: () => import('./reports/admin-reports.page').then((m) => m.AdminReportsPage),
  },
  soon('**', 1),
];
