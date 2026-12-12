import { DOCUMENT } from '@angular/common';
import { inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter, fromEvent, interval, merge } from 'rxjs';

/** فترة التحديث الحي للصفحات التي يغيّر طرف آخر حالتها (الدفع، التوصيل). */
export const LIVE_REFRESH_MS = 20_000;

/**
 * يستدعي `run` كل LIVE_REFRESH_MS ما دام التبويب ظاهراً، وفور العودة إليه.
 * يُستدعى في سياق الحقن (constructor)، ويتوقف تلقائياً عند إغلاق الصفحة.
 */
export function liveRefresh(run: () => void, ms = LIVE_REFRESH_MS): void {
  const doc = inject(DOCUMENT);
  const visible = () => doc.visibilityState !== 'hidden';
  merge(interval(ms), fromEvent(doc, 'visibilitychange'))
    .pipe(filter(visible), takeUntilDestroyed())
    .subscribe(() => run());
}
