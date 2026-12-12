import { Routes } from '@angular/router';
import type { ProductFormPage } from './products/product-form.page';
import { unsavedChangesGuard } from '../../core/guards/unsaved-changes.guard';
import { soon } from '../../shared/routing/coming-soon.route';

const packageForm = () =>
  import('../owner/packages/package-form.page').then((m) => m.PackageFormPage);
const inbox = () => import('../chat/inbox.page').then((m) => m.InboxPage);
const requestList = () => import('../requests/request-list.page').then((m) => m.RequestListPage);
const productForm = () => import('./products/product-form.page').then((m) => m.ProductFormPage);

/** لوحة الشركة (/company). الرقم = العضو المسؤول حسب الدليل. */
export const COMPANY_ROUTES: Routes = [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () => import('../owner/business-home.page').then((m) => m.BusinessHomePage),
  },
  { path: 'ai', loadComponent: () => import('../owner/ai-tools.page').then((m) => m.AiToolsPage) },
  {
    path: 'profile',
    canDeactivate: [unsavedChangesGuard],
    loadComponent: () =>
      import('../owner/business-profile.page').then((m) => m.BusinessProfilePage),
  },
  {
    path: 'products',
    loadComponent: () =>
      import('./products/manage-products.page').then((m) => m.ManageProductsPage),
  },
  {
    path: 'products/new',
    loadComponent: productForm,
    canDeactivate: [(component: ProductFormPage) => component.confirmEditorExit()],
  },
  {
    path: 'products/:id/edit',
    loadComponent: productForm,
    canDeactivate: [(component: ProductFormPage) => component.confirmEditorExit()],
  },
  {
    path: 'inventory',
    loadComponent: () => import('./inventory/inventory.page').then((m) => m.InventoryPage),
  },
  {
    path: 'packages',
    loadComponent: () =>
      import('../owner/packages/manage-packages.page').then((m) => m.ManagePackagesPage),
  },
  { path: 'packages/new', loadComponent: packageForm, canDeactivate: [unsavedChangesGuard] },
  { path: 'packages/:id/edit', loadComponent: packageForm, canDeactivate: [unsavedChangesGuard] },
  { path: 'orders', data: { kind: 'order', perspective: 'owner' }, loadComponent: requestList },
  { path: 'rentals', data: { kind: 'rental', perspective: 'owner' }, loadComponent: requestList },
  {
    path: 'orders/:id',
    data: { kind: 'order', perspective: 'owner' },
    loadComponent: requestList,
  },
  {
    path: 'rentals/:id',
    data: { kind: 'rental', perspective: 'owner' },
    loadComponent: requestList,
  },
  {
    path: 'calendar',
    loadComponent: () =>
      import('../owner/availability-calendar.page').then((m) => m.AvailabilityCalendarPage),
  },
  {
    path: 'opportunities',
    loadComponent: () =>
      import('../owner/market-opportunities.page').then((m) => m.MarketOpportunitiesPage),
  },
  {
    path: 'rfqs',
    loadComponent: () => import('../rfq/open-rfqs.page').then((m) => m.OpenRfqsPage),
  },
  { path: 'messages', loadComponent: inbox },
  {
    path: 'reports',
    loadComponent: () =>
      import('../owner/business-reports.page').then((m) => m.BusinessReportsPage),
  },
  soon('**', 1),
];
