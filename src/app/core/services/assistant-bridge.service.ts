import { Injectable, signal } from '@angular/core';
import { Subject } from 'rxjs';
import { Rfq } from '../models';
import { RfqInput } from './rfq.service';

/** طلب فتح المساعد من خارجه (فقاعة الصفحة مثلاً). */
export interface AssistantOpenRequest {
  /** يبدأ الاستماع مباشرة بعد الفتح. */
  listen?: boolean;
  /** نص يُرسَل فوراً كرسالة من العميل. */
  message?: string;
  /** صورة (data URL) تُرسَل في المحادثة فور الفتح، ويتابع العميل الحديث عنها. */
  image?: string;
  /** مفتاح الصفحة التي طلبت الفتح، ليرحّب المساعد بسياقها. */
  page?: string;
}

/**
 * جسر بين مساعد الدردشة وباقي الصفحات:
 * - فقاعة الصفحة تطلب فتح المساعد (open$).
 * - المساعد يجهّز مسودة طلب عرض سعر، وصفحة الطلب تملؤها (rfqDraft) وتنتظر موافقة
 *   العميل من الصفحة أو من الدردشة (confirmRfq$)، ثم تبلّغ بالإرسال (rfqSent$).
 */
@Injectable({ providedIn: 'root' })
export class AssistantBridgeService {
  readonly open$ = new Subject<AssistantOpenRequest>();
  /** مسودة جهّزها المساعد ولم تُرسَل بعد. */
  readonly rfqDraft = signal<RfqInput | null>(null);
  /** صفحة طلب العروض مفتوحة الآن وجاهزة للإرسال عند «موافق». */
  readonly rfqPageReady = signal(false);
  readonly confirmRfq$ = new Subject<void>();
  readonly rfqSent$ = new Subject<Rfq>();
  /** «موافق» لكن النموذج ناقص أو فشل الإرسال: المساعد يخبر العميل بدل الصمت. */
  readonly rfqFailed$ = new Subject<'invalid' | 'failed'>();

  open(req: AssistantOpenRequest = {}): void {
    this.open$.next(req);
  }
}
