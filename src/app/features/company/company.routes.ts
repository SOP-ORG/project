import { Routes } from '@angular/router';
import { unsavedChangesGuard } from '../../core/guards/unsaved-changes.guard';
import { soon } from '../../shared/routing/coming-soon.route';

const packageForm = () =>
  import('../owner/packages/package-form.page').then((m) => m.PackageFormPage);
const inbox = () => import('../chat/inbox.page').then((m) => m.InboxPage);
const requestList = () => import('../requests/request-list.page').then((m) => m.RequestListPage);
const productForm = () => import('./products/product-form.page').then((m) => m.ProductFormPage);

/** لوحة الشركة (/company). الرقم = العضو المسؤول حسب الدليل. */
export const COMPANY_ROUTES: Routes = [
  soon('', 7, { pathMatch: 'full' }),
  soon('profile', 2),
  {
    path: 'products',
    loadComponent: () =>
      import('./products/manage-products.page').then((m) => m.ManageProductsPage),
  },
  { path: 'products/new', loadComponent: productForm, canDeactivate: [unsavedChangesGuard] },
  { path: 'products/:id/edit', loadComponent: productForm, canDeactivate: [unsavedChangesGuard] },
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
  soon('calendar', 4),
  {
    path: 'rfqs',
    loadComponent: () => import('../rfq/open-rfqs.page').then((m) => m.OpenRfqsPage),
  },
  { path: 'messages', loadComponent: inbox },
  soon('reports', 7),
  soon('**', 1),
];
