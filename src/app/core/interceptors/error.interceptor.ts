import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { SKIP_ERROR_TOAST } from '../http/http-context';
import { ToastService } from '../services/toast.service';

/** مفتاح الترجمة المناسب لكل خطأ HTTP. مُصدَّرة للاختبار. */
export function errorMessageKey(status: number): string {
  if (status === 0) return 'errors.network';
  if (status === 401 || status === 403) return 'errors.forbidden';
  if (status === 429) return 'errors.rateLimited';
  if (status >= 500) return 'errors.server';
  return 'errors.generic';
}

/**
 * يعرض Toast مترجماً للأخطاء، ثم يمرّر الخطأ لمن استدعى الطلب.
 * يتجاهل: 404 (في MockAPI تعني «لا نتائج»)، وطلبات Ollama (تُعالج داخل المكوّن)، و SKIP_ERROR_TOAST.
 */
export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  const toast = inject(ToastService);
  return next(req).pipe(
    catchError((err: unknown) => {
      const silent =
        req.context.get(SKIP_ERROR_TOAST) || req.url.startsWith(environment.ollama.url);
      if (err instanceof HttpErrorResponse && err.status !== 404 && !silent) {
        toast.error(errorMessageKey(err.status));
      }
      return throwError(() => err);
    }),
  );
};
