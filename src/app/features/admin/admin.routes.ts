import { Routes } from '@angular/router';
import { unsavedChangesGuard } from '../../core/guards/unsaved-changes.guard';
import { soon } from '../../shared/routing/coming-soon.route';

const adminRequests = () =>
  import('./requests/admin-requests.page').then((m) => m.AdminRequestsPage);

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
    path: 'users/:id',
    loadComponent: () => import('./users/user-detail.page').then((m) => m.UserDetailPage),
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
    loadComponent: () => import('./products/admin-products.page').then((m) => m.AdminProductsPage),
  },
  {
    path: 'services',
    loadComponent: () => import('./services/admin-services.page').then((m) => m.AdminServicesPage),
  },
  {
    path: 'orders',
    data: { kind: 'orders' },
    loadComponent: adminRequests,
  },
  {
    path: 'bookings',
    data: { kind: 'bookings' },
    loadComponent: adminRequests,
  },
  {
    path: 'opportunities',
    loadComponent: () =>
      import('../owner/market-opportunities.page').then((m) => m.MarketOpportunitiesPage),
  },
  {
    path: 'moderation',
    loadComponent: () => import('./moderation/moderation.page').then((m) => m.ModerationPage),
  },
  {
    path: 'reports',
    loadComponent: () => import('./reports/admin-reports.page').then((m) => m.AdminReportsPage),
  },
  {
    path: 'profile',
    canDeactivate: [unsavedChangesGuard],
    loadComponent: () => import('../account/profile.page').then((m) => m.ProfilePage),
  },
  soon('**', 1),
];
