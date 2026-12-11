import { Routes } from '@angular/router';
import { isDevMode } from '@angular/core';
import { authGuard, roleGuard, statusGuard } from './core/guards/auth.guards';
import { DashboardLayout } from './layouts/dashboard-layout/dashboard-layout';
import { PublicLayout } from './layouts/public-layout/public-layout';

/**
 * ترتيب المسارات مهم: اللوحات أولاً، ثم PublicLayout الذي ينتهي بـ '**' (404).
 * كل مسار محمي يمرّ بـ authGuard ثم statusGuard ثم roleGuard (الملحق: statusGuard إلزامي).
 */
const dashboardGuards = [authGuard, statusGuard, roleGuard];

export const routes: Routes = [
  ...(isDevMode()
    ? [
        {
          path: '__preview/auth-truck',
          loadComponent: () =>
            import('./features/auth/scene/auth-scene.preview').then(
              (m) => m.AuthScenePreviewComponent,
            ),
        },
      ]
    : []),
  {
    path: 'company',
    component: DashboardLayout,
    canActivate: dashboardGuards,
    data: { roles: ['Company'] },
    loadChildren: () => import('./features/company/company.routes').then((m) => m.COMPANY_ROUTES),
  },
  {
    path: 'provider',
    component: DashboardLayout,
    canActivate: dashboardGuards,
    data: { roles: ['ServiceProvider'] },
    loadChildren: () =>
      import('./features/provider/provider.routes').then((m) => m.PROVIDER_ROUTES),
  },
  {
    path: 'delivery',
    component: DashboardLayout,
    canActivate: dashboardGuards,
    data: { roles: ['DeliveryCompany'] },
    loadChildren: () =>
      import('./features/delivery/delivery.routes').then((m) => m.DELIVERY_ROUTES),
  },
  {
    path: 'worker',
    component: DashboardLayout,
    canActivate: dashboardGuards,
    data: { roles: ['DeliveryWorker'] },
    loadChildren: () => import('./features/delivery/worker.routes').then((m) => m.WORKER_ROUTES),
  },
  {
    path: 'admin',
    component: DashboardLayout,
    canActivate: dashboardGuards,
    data: { roles: ['Admin'] },
    loadChildren: () => import('./features/admin/admin.routes').then((m) => m.ADMIN_ROUTES),
  },
  {
    path: '',
    component: PublicLayout,
    loadChildren: () => import('./features/public/public.routes').then((m) => m.PUBLIC_ROUTES),
  },
];
