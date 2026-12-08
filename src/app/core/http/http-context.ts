import { HttpContext, HttpContextToken } from '@angular/common/http';

/** طلبات لا تُظهر مؤشر التحميل العام (Polling الدردشة والإشعارات، وطلبات Ollama). */
export const SKIP_LOADING = new HttpContextToken<boolean>(() => false);

/** طلبات لا تُظهر Toast عند الخطأ (Polling يتكرر، فلا نريد رسالة كل 5 ثوانٍ). */
export const SKIP_ERROR_TOAST = new HttpContextToken<boolean>(() => false);

/** سياق جاهز لطلبات الـ Polling: بلا مؤشر تحميل وبلا Toast. */
export function silentContext(): HttpContext {
  return new HttpContext().set(SKIP_LOADING, true).set(SKIP_ERROR_TOAST, true);
}
