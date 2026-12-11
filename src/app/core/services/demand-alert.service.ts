import { inject, Injectable } from '@angular/core';
import { catchError, forkJoin, of, switchMap } from 'rxjs';
import { silentContext } from '../http/http-context';
import { foldText } from '../utils/text.utils';
import { UsersApiService } from './api';
import { MarketSignalsService } from './market-signals.service';
import { NotificationService } from './notification.service';

export interface DemandGap {
  /** ما كتبه العميل (أو وصف الصورة). */
  query: string;
  /** البنود الناقصة، مثل «إضاءة، منصة». */
  missing: string[];
  /** missing = لا يوجد مطابق، shortage = يوجد لكن الكمية لا تكفي. */
  kind: 'missing' | 'shortage';
  quantity?: number | null;
  /** من أين جاء الطلب (افتراضياً الدردشة). */
  source?: 'chat' | 'repeat';
  city?: string;
}

/**
 * يبلّغ الأدمن بطلب لم يجد له المساعد منتجاً أو خدمة أو كمية كافية، دون أن يرى العميل
 * أن الشيء غير موجود. جانبي وصامت: فشله لا يظهر للعميل، ولا يتكرر نفس البلاغ في الجلسة.
 */
@Injectable({ providedIn: 'root' })
export class DemandAlertService {
  private readonly usersApi = inject(UsersApiService);
  private readonly notifications = inject(NotificationService);
  private readonly market = inject(MarketSignalsService);
  private readonly sent = new Set<string>();

  report(gap: DemandGap): void {
    const missing = [...new Set(gap.missing.map((m) => m.trim()).filter(Boolean))];
    const query = gap.query.trim().slice(0, 200);
    if (!query && !missing.length) return;
    const key = `${gap.kind}|${foldText(query)}|${missing.map(foldText).sort().join(',')}`;
    if (this.sent.has(key)) return;
    this.sent.add(key);
    this.market.log({
      query,
      items: missing,
      source: gap.source ?? 'chat',
      kind: gap.kind,
      ...(gap.quantity ? { quantity: gap.quantity } : {}),
      ...(gap.city ? { city: gap.city } : {}),
    });
    const params: Record<string, string> = {
      query: query || missing.join('، '),
      missing: missing.join('، ') || query,
      ...(gap.kind === 'shortage'
        ? { result: 'shortage', quantity: String(gap.quantity ?? '') }
        : {}),
    };
    this.usersApi
      .getAll({ role: 'Admin' }, { context: silentContext() })
      .pipe(
        switchMap((admins) =>
          admins.length
            ? forkJoin(
                admins.map((a) =>
                  this.notifications.send(a.id, 'MissingDemand', '/admin/products', params),
                ),
              )
            : of([]),
        ),
        catchError(() => of([])),
      )
      .subscribe();
  }
}
