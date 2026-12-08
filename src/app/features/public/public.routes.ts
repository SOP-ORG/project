import { Routes } from '@angular/router';
import { authGuard, customerGuards, guestGuard } from '../../core/guards/auth.guards';
import { soon } from '../../shared/routing/coming-soon.route';

const productList = () => import('./catalog/product-list.page').then((m) => m.ProductListPage);
const serviceList = () => import('./catalog/service-list.page').then((m) => m.ServiceListPage);
const serviceDetails = () => import('./catalog/service-details.page').then((m) => m.ServiceDetailsPage);
const bookingForm = () => import('./catalog/booking-form.page').then((m) => m.BookingFormPage);
const requestList = () => import('../requests/request-list.page').then((m) => m.RequestListPage);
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

  // ===== الدخول والتسجيل =====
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
  { path: 'account/pending', canActivate: [authGuard], data: { kind: 'pending' }, loadComponent: accountStatus },
  { path: 'account/suspended', canActivate: [authGuard], data: { kind: 'suspended' }, loadComponent: accountStatus },

  // ===== السوق =====
  { path: 'products', loadComponent: productList },
  {
    path: 'products/:id',
    loadComponent: () => import('./catalog/product-details.page').then((m) => m.ProductDetailsPage),
  },
  { path: 'services', data: { type: 'service' }, loadComponent: serviceList },
  { path: 'services/:id', data: { type: 'service' }, loadComponent: serviceDetails },
  { path: 'services/:id/book', ...customer, data: { ...customer.data, type: 'service' }, loadComponent: bookingForm },
  { path: 'venues', data: { type: 'venue' }, loadComponent: serviceList },
  { path: 'venues/:id', data: { type: 'venue' }, loadComponent: serviceDetails },
  { path: 'venues/:id/book', ...customer, data: { ...customer.data, type: 'venue' }, loadComponent: bookingForm },
  { path: 'catering', data: { type: 'catering' }, loadComponent: serviceList },
  { path: 'catering/:id', data: { type: 'catering' }, loadComponent: serviceDetails },
  { path: 'catering/:id/book', ...customer, data: { ...customer.data, type: 'catering' }, loadComponent: bookingForm },

  // ===== السلة والطلب والدفع =====
  { path: 'cart', loadComponent: () => import('../customer/cart/cart.page').then((m) => m.CartPage) },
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
  soon('me', 5, { canActivate: customerGuards, data: { owner: 5, roles: ['Customer'] } }),
  { path: 'me/orders', ...customer, data: { ...customer.data, kind: 'order' }, loadComponent: requestList },
  { path: 'me/rentals', ...customer, data: { ...customer.data, kind: 'rental' }, loadComponent: requestList },
  { path: 'me/bookings', ...customer, data: { ...customer.data, kind: 'booking' }, loadComponent: requestList },
  soon('me/rfqs', 6, { canActivate: customerGuards, data: { owner: 6, roles: ['Customer'] } }),
  soon('me/messages', 6, { canActivate: customerGuards, data: { owner: 6, roles: ['Customer'] } }),
  soon('planner', 5, { canActivate: customerGuards, data: { owner: 5, roles: ['Customer'] } }),

  // ===== صفحات عامة لم تُبنَ بعد (المرحلة 3) =====
  soon('businesses', 3),
  soon('businesses/:id', 3),
  soon('packages', 5),
  soon('packages/:id', 5),
  soon('search', 5),
  soon('about', 5),
  soon('contact', 5),

  {
    path: '**',
    loadComponent: () => import('./not-found/not-found.page').then((m) => m.NotFoundPage),
  },
];
