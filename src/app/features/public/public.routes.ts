import { Routes } from '@angular/router';
import { authGuard, customerGuards, guestGuard, statusGuard } from '../../core/guards/auth.guards';
import { unsavedChangesGuard } from '../../core/guards/unsaved-changes.guard';
import { soon } from '../../shared/routing/coming-soon.route';
import { AI_ROUTES } from '../ai/ai.routes';

const productList = () => import('./catalog/product-list.page').then((m) => m.ProductListPage);
const serviceList = () => import('./catalog/service-list.page').then((m) => m.ServiceListPage);
const serviceDetails = () =>
  import('./catalog/service-details.page').then((m) => m.ServiceDetailsPage);
const bookingForm = () => import('./catalog/booking-form.page').then((m) => m.BookingFormPage);
const requestList = () => import('../requests/request-list.page').then((m) => m.RequestListPage);
const inbox = () => import('../chat/inbox.page').then((m) => m.InboxPage);
const chat = () => import('../chat/chat.page').then((m) => m.ChatPage);
const accountStatus = () =>
  import('../auth/account-status/account-status.page').then((m) => m.AccountStatusPage);

/** حماية صفحات العميل: auth + status + Customer. [ملحق §3.1] */
const customer = { canActivate: customerGuards, data: { roles: ['Customer'] } };

/** الصفحات العامة وحساب العميل داخل PublicLayout. */
export const PUBLIC_ROUTES: Routes = [
  {
    path: '',
    pathMatch: 'full',
    loadComponent: () => import('./home/home.page').then((m) => m.HomePage),
  },

  {
    path: 'discover',
    loadComponent: () => import('./discover/discover.page').then((m) => m.DiscoverPage),
  },
  {
    path: 'discover/:id',
    loadComponent: () => import('./discover/discover.page').then((m) => m.DiscoverPage),
  },

  // ===== الدخول والتسجيل =====
  {
    path: 'forgot-password',
    canActivate: [guestGuard],
    loadComponent: () =>
      import('../auth/forgot-password/forgot-password.page').then((m) => m.ForgotPasswordPage),
  },
  {
    path: 'login',
    canActivate: [guestGuard],
    loadComponent: () => import('../auth/login/login.page').then((m) => m.LoginPage),
  },
  {
    path: 'register',
    canActivate: [guestGuard],
    loadComponent: () => import('../auth/register/register.page').then((m) => m.RegisterPage),
  },
  {
    path: 'account/pending',
    canActivate: [authGuard],
    data: { kind: 'pending' },
    loadComponent: accountStatus,
  },
  {
    path: 'account/suspended',
    canActivate: [authGuard],
    data: { kind: 'suspended' },
    loadComponent: accountStatus,
  },
  {
    path: 'account/rejected',
    canActivate: [authGuard],
    data: { kind: 'rejected' },
    loadComponent: accountStatus,
  },

  // ===== السوق =====
  { path: 'products', loadComponent: productList },
  {
    path: 'products/:id',
    loadComponent: () => import('./catalog/product-details.page').then((m) => m.ProductDetailsPage),
  },
  {
    path: 'compare',
    loadComponent: () => import('./compare/compare.page').then((m) => m.ComparePage),
  },
  { path: 'services', data: { type: 'service' }, loadComponent: serviceList },
  { path: 'services/:id', data: { type: 'service' }, loadComponent: serviceDetails },
  {
    path: 'services/:id/book',
    ...customer,
    data: { ...customer.data, type: 'service' },
    loadComponent: bookingForm,
  },
  { path: 'venues', data: { type: 'venue' }, loadComponent: serviceList },
  { path: 'venues/:id', data: { type: 'venue' }, loadComponent: serviceDetails },
  {
    path: 'venues/:id/book',
    ...customer,
    data: { ...customer.data, type: 'venue' },
    loadComponent: bookingForm,
  },
  { path: 'catering', data: { type: 'catering' }, loadComponent: serviceList },
  { path: 'catering/:id', data: { type: 'catering' }, loadComponent: serviceDetails },
  {
    path: 'catering/:id/book',
    ...customer,
    data: { ...customer.data, type: 'catering' },
    loadComponent: bookingForm,
  },

  // ===== السلة والطلب والدفع =====
  {
    // رابط السلة المشتركة: يكفيه الكود، بلا تسجيل دخول.
    path: 'shared-cart/:userId',
    loadComponent: () => import('./shared-cart/shared-cart.page').then((m) => m.SharedCartPage),
  },
  {
    path: 'cart',
    loadComponent: () => import('../customer/cart/cart.page').then((m) => m.CartPage),
  },
  {
    path: 'checkout',
    ...customer,
    loadComponent: () => import('../customer/checkout/checkout.page').then((m) => m.CheckoutPage),
  },
  {
    path: 'checkout/submitted',
    ...customer,
    loadComponent: () => import('../customer/checkout/submitted.page').then((m) => m.SubmittedPage),
  },
  {
    path: 'pay/success',
    ...customer,
    loadComponent: () => import('../customer/pay/pay-success.page').then((m) => m.PaySuccessPage),
  },
  {
    path: 'pay/:kind/:id',
    ...customer,
    loadComponent: () => import('../customer/pay/pay.page').then((m) => m.PayPage),
  },

  // ===== حساب العميل =====
  {
    path: 'me',
    pathMatch: 'full',
    ...customer,
    loadComponent: () => import('../account/me-home.page').then((m) => m.MeHomePage),
  },
  {
    path: 'me/profile',
    ...customer,
    canDeactivate: [unsavedChangesGuard],
    loadComponent: () => import('../account/profile.page').then((m) => m.ProfilePage),
  },
  {
    path: 'me/addresses',
    ...customer,
    loadComponent: () => import('../account/addresses.page').then((m) => m.AddressesPage),
  },
  {
    path: 'me/wishlist',
    ...customer,
    loadComponent: () => import('../account/wishlist.page').then((m) => m.WishlistPage),
  },
  {
    path: 'me/reviews',
    ...customer,
    loadComponent: () => import('../account/reviews.page').then((m) => m.MyReviewsPage),
  },
  {
    path: 'me/orders',
    ...customer,
    data: { ...customer.data, kind: 'order' },
    loadComponent: requestList,
  },
  {
    path: 'me/orders/:id',
    ...customer,
    data: { ...customer.data, kind: 'order' },
    loadComponent: requestList,
  },
  {
    path: 'me/rentals',
    ...customer,
    data: { ...customer.data, kind: 'rental' },
    loadComponent: requestList,
  },
  {
    path: 'me/rentals/:id',
    ...customer,
    data: { ...customer.data, kind: 'rental' },
    loadComponent: requestList,
  },
  {
    path: 'me/bookings',
    ...customer,
    data: { ...customer.data, kind: 'booking' },
    loadComponent: requestList,
  },
  {
    path: 'me/bookings/:id',
    ...customer,
    data: { ...customer.data, kind: 'booking' },
    loadComponent: requestList,
  },
  // ===== طلبات عروض الأسعار [ملحق §10] =====
  {
    path: 'me/rfqs',
    ...customer,
    loadComponent: () => import('../rfq/my-rfqs.page').then((m) => m.MyRfqsPage),
  },
  {
    // «نفس المناسبة، لكن…»: إعادة بناء طلب مناسبة سابقة بحجم ومدينة وتاريخ جديد.
    path: 'me/repeat',
    ...customer,
    loadComponent: () =>
      import('../customer/repeat/repeat-event.page').then((m) => m.RepeatEventPage),
  },
  {
    path: 'me/rfqs/new',
    ...customer,
    canDeactivate: [unsavedChangesGuard],
    loadComponent: () => import('../rfq/rfq-form.page').then((m) => m.RfqFormPage),
  },
  {
    path: 'me/rfqs/:id',
    ...customer,
    loadComponent: () => import('../rfq/rfq-details.page').then((m) => m.RfqDetailsPage),
  },
  { path: 'me/messages', ...customer, loadComponent: inbox },
  // الإشعارات لكل الأدوار. [الدليل: /me/notifications]
  {
    path: 'me/notifications',
    canActivate: [authGuard, statusGuard],
    loadComponent: () =>
      import('../notifications/notifications.page').then((m) => m.NotificationsPage),
  },
  // المحادثة لكل الأدوار (رابط إشعار NewMessage). الصفحة نفسها تتحقق أن المستخدم طرف فيها.
  { path: 'chat/:type/:id', canActivate: [authGuard, statusGuard], loadComponent: chat },
  // ===== الفعاليات [الدليل: الصفحات 26–29 + ملحق §11] =====
  {
    path: 'events',
    ...customer,
    loadComponent: () => import('../events/my-events.page').then((m) => m.MyEventsPage),
  },
  {
    path: 'events/new',
    ...customer,
    canDeactivate: [unsavedChangesGuard],
    loadComponent: () => import('../events/event-form.page').then((m) => m.EventFormPage),
  },
  {
    path: 'events/:id/edit',
    ...customer,
    canDeactivate: [unsavedChangesGuard],
    loadComponent: () => import('../events/event-form.page').then((m) => m.EventFormPage),
  },
  {
    path: 'events/:id',
    ...customer,
    loadComponent: () => import('../events/event-details.page').then((m) => m.EventDetailsPage),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'requirements' },
      {
        path: 'requirements',
        loadComponent: () =>
          import('../events/tabs/requirements.tab').then((m) => m.RequirementsTab),
      },
      {
        path: 'chat',
        loadComponent: () => import('../events/tabs/chat.tab').then((m) => m.ChatTab),
      },
      {
        path: 'team',
        loadComponent: () => import('../events/tabs/team.tab').then((m) => m.TeamTab),
      },
      {
        path: 'schedule',
        loadComponent: () => import('../events/tabs/schedule.tab').then((m) => m.ScheduleTab),
      },
      {
        path: 'budget',
        loadComponent: () => import('../events/tabs/budget.tab').then((m) => m.BudgetTab),
      },
      {
        path: 'report',
        loadComponent: () => import('../events/tabs/report.tab').then((m) => m.ReportTab),
      },
    ],
  },
  soon('planner', 5, { canActivate: customerGuards, data: { owner: 5, roles: ['Customer'] } }),

  // ===== أدوات الذكاء الاصطناعي =====
  ...AI_ROUTES,

  // ===== الشركات والمزوّدون =====
  {
    path: 'businesses',
    loadComponent: () => import('./businesses/business-list.page').then((m) => m.BusinessListPage),
  },
  {
    path: 'businesses/:id',
    loadComponent: () =>
      import('./businesses/business-details.page').then((m) => m.BusinessDetailsPage),
  },
  {
    path: 'packages',
    loadComponent: () => import('./packages/package-list.page').then((m) => m.PackageListPage),
  },
  {
    path: 'packages/:id',
    loadComponent: () =>
      import('./packages/package-details.page').then((m) => m.PackageDetailsPage),
  },
  {
    path: 'packages/:id/request',
    ...customer,
    loadComponent: () =>
      import('./packages/package-request.page').then((m) => m.PackageRequestPage),
  },
  {
    path: 'search',
    loadComponent: () => import('./search/search.page').then((m) => m.SearchPage),
  },
  {
    path: 'about',
    loadComponent: () => import('./static/about.page').then((m) => m.AboutPage),
  },
  {
    path: 'powered-by',
    loadComponent: () => import('./static/powered-by.page').then((m) => m.PoweredByPage),
  },
  {
    path: 'contact',
    loadComponent: () => import('./static/contact.page').then((m) => m.ContactPage),
  },

  {
    path: '**',
    loadComponent: () => import('./not-found/not-found.page').then((m) => m.NotFoundPage),
  },
];
