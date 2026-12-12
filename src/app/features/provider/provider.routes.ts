import { Routes } from '@angular/router';
import { unsavedChangesGuard } from '../../core/guards/unsaved-changes.guard';
import { soon } from '../../shared/routing/coming-soon.route';

const packageForm = () =>
  import('../owner/packages/package-form.page').then((m) => m.PackageFormPage);
const inbox = () => import('../chat/inbox.page').then((m) => m.InboxPage);
const requestList = () => import('../requests/request-list.page').then((m) => m.RequestListPage);
const serviceForm = () => import('./services/service-form.page').then((m) => m.ServiceFormPage);

/** لوحة مزوّد الخدمة (/provider). الرقم = العضو المسؤول حسب الدليل. */
export const PROVIDER_ROUTES: Routes = [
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
    path: 'services',
    loadComponent: () =>
      import('./services/manage-services.page').then((m) => m.ManageServicesPage),
  },
  { path: 'services/new', loadComponent: serviceForm, canDeactivate: [unsavedChangesGuard] },
  { path: 'services/:id/edit', loadComponent: serviceForm, canDeactivate: [unsavedChangesGuard] },
  {
    path: 'packages',
    loadComponent: () =>
      import('../owner/packages/manage-packages.page').then((m) => m.ManagePackagesPage),
  },
  { path: 'packages/new', loadComponent: packageForm, canDeactivate: [unsavedChangesGuard] },
  { path: 'packages/:id/edit', loadComponent: packageForm, canDeactivate: [unsavedChangesGuard] },
  { path: 'bookings', data: { kind: 'booking', perspective: 'owner' }, loadComponent: requestList },
  {
    path: 'bookings/:id',
    data: { kind: 'booking', perspective: 'owner' },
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
