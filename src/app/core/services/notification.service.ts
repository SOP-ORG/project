import { inject, Injectable } from '@angular/core';
import { catchError, forkJoin, map, Observable, of, switchMap } from 'rxjs';
import { silentContext } from '../http/http-context';
import { AppNotification, NotificationType } from '../models';
import { nowIso } from '../utils/date.utils';
import { NotificationsApiService, UsersApiService } from './api';

/**
 * إنشاء الإشعارات. العنوان والنص مفاتيح ترجمة (notifications.<type>.title/body)،
 * والقيم المتغيرة في params، فيُعرض الإشعار بلغة المستخدم وقت القراءة. [ملحق §12.2]
 * الـ Polling وعدّاد غير المقروء والجرس: العضو 6.
 */
@Injectable({ providedIn: 'root' })
export class NotificationService {
  private readonly api = inject(NotificationsApiService);
  private readonly usersApi = inject(UsersApiService);

  send(
    userId: string,
    type: NotificationType,
    link: string,
    params?: Record<string, string>,
  ): Observable<AppNotification> {
    const draft: Omit<AppNotification, 'id'> = {
      userId,
      type,
      title: `notifications.${type}.title`,
      // params.result يختار نصاً بديلاً، مثل رفض الإرجاع المبكر: ReturnRequested.body_rejected. [ملحق §12.2]
      body: params?.['result']
        ? `notifications.${type}.body_${params['result']}`
        : `notifications.${type}.body`,
      link,
      params,
      read: false,
      createdAt: nowIso(),
    };
    // الإشعار جانبي: فشله (مثل امتلاء مورد MockAPI) لا يُفشل العملية التي تمّت فعلاً.
    return this.api.create(draft, { context: silentContext() }).pipe(
      catchError((err) => {
        console.warn('Notification not saved:', type, err?.status ?? err);
        return of({ ...draft, id: '' } as AppNotification);
      }),
    );
  }

  /** إشعار لكل حسابات الأدمن. [ملحق §3.2] */
  sendToAdmins(
    type: NotificationType,
    link: string,
    params?: Record<string, string>,
  ): Observable<void> {
    return this.usersApi.getAll({ role: 'Admin' }).pipe(
      switchMap((admins) =>
        admins.length ? forkJoin(admins.map((a) => this.send(a.id, type, link, params))) : of([]),
      ),
      map(() => undefined),
    );
  }
}
