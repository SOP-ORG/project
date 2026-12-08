import { Route } from '@angular/router';

/**
 * مسار مؤقت يعرض ComingSoonPage. صاحب الصفحة يستبدل السطر بمساره الحقيقي:
 *   soon('orders', 4)  →  { path: 'orders', loadComponent: () => import('./orders/...').then(m => m.OrdersPage) }
 */
export function soon(path: string, owner: number, extra: Partial<Route> = {}): Route {
  return {
    path,
    loadComponent: () =>
      import('../components/coming-soon/coming-soon.page').then((m) => m.ComingSoonPage),
    data: { owner },
    ...extra,
  };
}
