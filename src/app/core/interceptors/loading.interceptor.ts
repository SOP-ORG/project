import { HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { finalize } from 'rxjs';
import { environment } from '../../../environments/environment';
import { SKIP_LOADING } from '../http/http-context';
import { LoadingService } from '../services/loading.service';

/**
 * يزيد عدّاد LoadingService مع كل طلب وينقصه بعد انتهائه.
 * لا يشمل: طلبات Ollama الطويلة (لها مؤشر داخل المكوّن)، وطلبات الـ Polling (SKIP_LOADING).
 */
export const loadingInterceptor: HttpInterceptorFn = (req, next) => {
  if (req.context.get(SKIP_LOADING) || req.url.startsWith(environment.ollama.url)) {
    return next(req);
  }
  const loading = inject(LoadingService);
  loading.start();
  return next(req).pipe(finalize(() => loading.stop()));
};
