import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { map } from 'rxjs';
import { Role } from '../models';
import { AuthService, homeRouteFor } from '../services/auth.service';

// كل الـ Guards تنتظر userReady$ حتى يجهز Firebase ويُجلب سجل المستخدم.

/** يمنع غير المسجلين ويحوّلهم لصفحة الدخول، مع حفظ الرابط المطلوب في returnUrl. */
export const authGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  return auth.userReady$.pipe(
    map((user) =>
      user ? true : router.createUrlTree(['/login'], { queryParams: { returnUrl: state.url } }),
    ),
  );
};

/** يمنع المسجل من فتح صفحات الدخول والتسجيل، ويعيده إلى صفحة دوره. */
export const guestGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  return auth.userReady$.pipe(
    map((user) => (user ? router.createUrlTree([homeRouteFor(user.role)]) : true)),
  );
};

/** يقارن دور المستخدم بـ route.data.roles. */
export const roleGuard: CanActivateFn = (route) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const roles = (route.data['roles'] ?? []) as Role[];
  return auth.userReady$.pipe(
    map((user) => (user && roles.includes(user.role) ? true : router.createUrlTree(['/']))),
  );
};

/**
 * Pending ← /account/pending، و Suspended ← /account/suspended.
 * يُطبَّق على كل المسارات المحمية، عدا صفحتي الحالة نفسيهما. [ملحق §3.1]
 */
export const statusGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  return auth.userReady$.pipe(
    map((user) => {
      if (user?.status === 'Pending') return router.createUrlTree(['/account/pending']);
      if (user?.status === 'Suspended') return router.createUrlTree(['/account/suspended']);
      if (user?.status === 'Rejected') return router.createUrlTree(['/account/rejected']);
      return true;
    }),
  );
};

/** الحماية الكاملة لصفحات العميل: مسجّل + حساب فعّال + دور Customer. */
export const customerGuards: CanActivateFn[] = [authGuard, statusGuard, roleGuard];
