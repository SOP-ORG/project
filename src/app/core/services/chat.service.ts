import { inject, Injectable } from '@angular/core';
import { catchError, forkJoin, map, Observable, of, switchMap, timer } from 'rxjs';
import { ChatIntent, Message, RequestKind } from '../models';
import { silentContext } from '../http/http-context';
import { nowIso } from '../utils/date.utils';
import { MessagesApiService } from './api';
import { NotificationService } from './notification.service';

/** النافذة المفتوحة تجلب الرسائل كل 5 ثوانٍ. [الدليل: الدردشة (Polling)] */
export const CHAT_POLL_MS = 5_000;

export type ThreadType = Message['threadType'];

export interface ChangeSuggestion {
  intent: ChatIntent;
  params: { hours?: number; guests?: number; date?: string };
}

export interface NewMessage {
  threadType: ThreadType;
  threadId: string;
  receiverId: string;
  text: string;
  suggestion?: ChangeSuggestion;
}

/** ملخص محادثة في صندوق الوارد. */
export interface ThreadSummary {
  threadType: ThreadType;
  threadId: string;
  otherId: string;
  last: Message;
  unread: number;
}

/** رابط صفحة المحادثة. */
export function chatLink(type: ThreadType, id: string): string {
  return `/chat/${type}/${id}`;
}

/** يرتّب الرسائل من الأقدم للأحدث. */
export function sortMessages(list: Message[]): Message[] {
  return [...list].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/** يجمع رسائل المستخدم في محادثات، مرتبة بآخر رسالة. [الدليل: InboxPage] */
export function summarizeThreads(messages: Message[], userId: string): ThreadSummary[] {
  const byThread = new Map<string, ThreadSummary>();
  for (const m of sortMessages(messages)) {
    const key = `${m.threadType}:${m.threadId}`;
    const otherId = m.senderId === userId ? m.receiverId : m.senderId;
    const prev = byThread.get(key);
    const unread = (prev?.unread ?? 0) + (m.receiverId === userId && !m.read ? 1 : 0);
    byThread.set(key, { threadType: m.threadType, threadId: m.threadId, otherId, last: m, unread });
  }
  return [...byThread.values()].sort((a, b) => b.last.createdAt.localeCompare(a.last.createdAt));
}

/**
 * الدردشة المرتبطة بطلب أو تأجير أو حجز أو RFQ (threadType + threadId).
 * كل رسالة تُنشئ إشعاراً للطرف الآخر: NewMessage، أو ChangeProposed إن كانت طلب تعديل. [ملحق §12.2]
 */
@Injectable({ providedIn: 'root' })
export class ChatService {
  private readonly api = inject(MessagesApiService);
  private readonly notifications = inject(NotificationService);

  /**
   * رسائل المحادثة كل 5 ثوانٍ. المتصل يوقفها بـ takeUntilDestroyed.
   * أخطاء الشبكة صامتة: null = فشل مؤقت، فتحتفظ الصفحة بآخر قائمة.
   */
  watch(type: ThreadType, id: string): Observable<Message[] | null> {
    return timer(0, CHAT_POLL_MS).pipe(
      switchMap(() =>
        this.api
          .getAll({ threadType: type, threadId: id }, { context: silentContext() })
          .pipe(catchError(() => of(null))),
      ),
      map((list) => (list ? sortMessages(list) : null)),
    );
  }

  send(senderId: string, msg: NewMessage): Observable<Message> {
    const suggestion = msg.suggestion && msg.suggestion.intent !== 'None' ? msg.suggestion : null;
    return this.api
      .create({
        threadType: msg.threadType,
        threadId: msg.threadId,
        senderId,
        receiverId: msg.receiverId,
        text: msg.text.trim(),
        ...(suggestion
          ? {
              aiSuggestion: {
                intent: suggestion.intent,
                params: suggestion.params,
                applied: false,
              },
            }
          : {}),
        read: false,
        createdAt: nowIso(),
      })
      .pipe(
        switchMap((created) =>
          this.notifications
            .send(
              msg.receiverId,
              suggestion ? 'ChangeProposed' : 'NewMessage',
              chatLink(msg.threadType, msg.threadId),
              { id: msg.threadId },
            )
            .pipe(
              catchError(() => of(null)), // الرسالة أُرسلت حتى لو فشل الإشعار
              map(() => created),
            ),
        ),
      );
  }

  /** يعلّم رسائل الطرف الآخر غير المقروءة كمقروءة. */
  markRead(messages: Message[], userId: string): Observable<void> {
    const unread = messages.filter((m) => m.receiverId === userId && !m.read);
    if (!unread.length) return of(undefined);
    return forkJoin(
      unread.map((m) =>
        this.api
          .patch(m.id, { read: true }, undefined, { context: silentContext() })
          .pipe(catchError(() => of(null))),
      ),
    ).pipe(map(() => undefined));
  }

  /** كل محادثات المستخدم (مرسلاً أو مستقبلاً). */
  inbox(userId: string): Observable<ThreadSummary[]> {
    return forkJoin([
      this.api.getAll({ senderId: userId }),
      this.api.getAll({ receiverId: userId }),
    ]).pipe(map(([sent, received]) => summarizeThreads([...sent, ...received], userId)));
  }

  /** المالك طبّق الاقتراح. [الدليل: تحليل الدردشة] */
  markApplied(message: Message): Observable<Message> {
    const changes: Partial<Message> = {};
    return this.api.patch(message.id, changes, (current) => {
      if (!current.aiSuggestion || current.aiSuggestion.applied) throw new Error('ALREADY_APPLIED');
      changes.aiSuggestion = { ...current.aiSuggestion, applied: true };
    });
  }
}

/** الأنواع التي تُفتح من صفحات الطلبات. */
export function isRequestThread(type: ThreadType): type is RequestKind {
  return type !== 'rfq';
}
