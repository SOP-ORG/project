import { inject, Pipe, PipeTransform } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';

/** يحوّل الثواني المتبقية إلى «HH:mm:ss» (أو «1d 02:03:04»). مُصدَّرة للاختبار. */
export function formatRemaining(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(total / 86_400);
  const pad = (n: number) => String(n).padStart(2, '0');
  const hms = `${pad(Math.floor((total % 86_400) / 3600))}:${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`;
  return days > 0 ? `${days}d ${hms}` : hms;
}

/**
 * الوقت المتبقي لمهلة الدفع. ملاحظة: الـ Pipe لا يحدّث نفسه كل ثانية؛
 * المكوّن (مثل PaymentCountdownComponent) يمرّر `now` من Signal يتغير بمؤقت:
 * {{ deadline | countdown: now() }}
 */
@Pipe({ name: 'countdown', pure: false })
export class CountdownPipe implements PipeTransform {
  private readonly translate = inject(TranslateService);

  transform(deadlineIso: string | null | undefined, now: Date = new Date()): string {
    if (!deadlineIso) return '';
    const ms = Date.parse(deadlineIso) - now.getTime();
    return ms <= 0 ? this.translate.instant('status.Expired') : formatRemaining(ms);
  }
}
