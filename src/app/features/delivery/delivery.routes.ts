import { Routes } from '@angular/router';
import { unsavedChangesGuard } from '../../core/guards/unsaved-changes.guard';

/** لوحة شركة التوصيل (/delivery). */
export const DELIVERY_ROUTES: Routes = [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () => import('./delivery-home.page').then((m) => m.DeliveryHomePage),
  },
  {
    path: 'requests',
    loadComponent: () => import('./delivery-requests.page').then((m) => m.DeliveryRequestsPage),
  },
  {
    path: 'workers',
    loadComponent: () => import('./workers.page').then((m) => m.WorkersPage),
  },
  {
    path: 'zones',
    canDeactivate: [unsavedChangesGuard],
    loadComponent: () => import('./zones.page').then((m) => m.ZonesPage),
  },
  {
    path: 'profile',
    canDeactivate: [unsavedChangesGuard],
    loadComponent: () =>
      import('../owner/business-profile.page').then((m) => m.BusinessProfilePage),
  },
  { path: '**', redirectTo: '' },
];
