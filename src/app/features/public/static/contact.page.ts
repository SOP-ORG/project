import { Clipboard } from '@angular/cdk/clipboard';
import {
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { SUPPORT_CONSTANTS } from '../../../core/services/ai-features.service';
import { AuthService } from '../../../core/services/auth.service';
import { LanguageService } from '../../../core/services/language.service';
import { ToastService } from '../../../core/services/toast.service';
import { supportParams } from '../../../core/utils/ai-support.utils';
import { CONTACT_EMAIL } from '../../../core/utils/contact';
import { drawLetter, fly } from './paper-plane';

/**
 * بريد التواصل. عنوان مؤقت (نطاق .example محجوز للأمثلة): يغيّره الفريق إلى البريد الحقيقي.
 * لا يوجد مورد رسائل تواصل في MockAPI، فالنموذج يفتح برنامج البريد برسالة جاهزة بدل الحفظ.
 */
export { CONTACT_EMAIL };

/** يبني رابط mailto مع الموضوع والنص (مُرمَّزين). */
export function mailtoLink(to: string, subject: string, body: string): string {
  return `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/** نص الرسالة: الرسالة ثم الاسم وبريد الرد. */
export function contactBody(name: string, email: string, message: string): string {
  return `${message.trim()}\n\n— ${name.trim()}\n${email.trim()}`;
}

/**
 * Validators.email يقبل «a@b»؛ نشترط نطاقاً فيه نقطة حتى يكون بريد الرد صالحاً فعلاً.
 */
const EMAIL_WITH_DOMAIN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * الأسئلة الشائعة. الجواب هو نص مساعد الدعم نفسه (ai.support.topic.*) المبني على ثوابت النظام،
 * فلا يختلف ما تقوله الصفحة عمّا يقوله المساعد أو ما يفعله الكود. [الدليل: 3. Contact Us]
 */
export interface FaqItem {
  id: string;
  /** مفتاح السؤال. */
  q: string;
  /** مفتاح الجواب. */
  a: string;
}
export interface FaqGroup {
  key: string;
  icon: string;
  items: FaqItem[];
}

const topic = (id: string): FaqItem => ({
  id,
  q: `faq.q.${id}`,
  a: `ai.support.topic.${id}`,
});

export const FAQ_GROUPS: FaqGroup[] = [
  {
    key: 'faq.group.payment',
    icon: 'payments',
    items: [
      topic('paymentTest'),
      topic('orderPayment'),
      topic('approval'),
      topic('paymentDeadline'),
      topic('cancellation'),
    ],
  },
  {
    key: 'faq.group.delivery',
    icon: 'local_shipping',
    items: [topic('delivery'), topic('deliveryNoAccept')],
  },
  {
    key: 'faq.group.rentals',
    icon: 'event_repeat',
    items: [topic('lateReturn'), topic('damageDeposit'), topic('earlyReturn')],
  },
  {
    key: 'faq.group.bookings',
    icon: 'event_available',
    items: [topic('bookingChange'), topic('completion'), topic('reviews')],
  },
  {
    key: 'faq.group.accounts',
    icon: 'storefront',
    items: [{ id: 'business', q: 'faq.q.business', a: 'faq.a.business' }],
  },
];

/** يطابق البحث مع السؤال أو الجواب بعد إزالة التشكيل وتوحيد الألف والياء والتاء المربوطة. */
export function normalizeSearch(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[ً-ٰٟ̀-ͯ]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/\s+/g, ' ')
    .trim();
}

/** تواصل معنا: نموذج، وبيانات التواصل، والأسئلة الشائعة. [الدليل: /contact] */
@Component({
  selector: 'app-contact-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatIconModule,
    TranslatePipe,
  ],
  templateUrl: './contact.page.html',
  styleUrl: './contact.page.scss',
})
export class ContactPage {
  private readonly auth = inject(AuthService);
  private readonly translate = inject(TranslateService);
  private readonly language = inject(LanguageService);
  private readonly clipboard = inject(Clipboard);
  private readonly toast = inject(ToastService);

  protected readonly email = CONTACT_EMAIL;
  protected readonly params = supportParams(SUPPORT_CONSTANTS);

  protected readonly form = new FormGroup({
    name: new FormControl(this.auth.currentUser()?.fullName ?? '', {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern(/\S/)],
    }),
    email: new FormControl(this.auth.currentUser()?.email ?? '', {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern(EMAIL_WITH_DOMAIN)],
    }),
    subject: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern(/\S/)],
    }),
    message: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(10)],
    }),
  });

  protected readonly query = signal('');

  /** مراحل الرسالة: كتابة ← تنطوي وتطير ← طارت. */
  protected readonly phase = signal<'write' | 'flying' | 'sent'>('write');
  protected readonly today = computed(() =>
    new Intl.DateTimeFormat(this.language.lang() === 'ar' ? 'ar' : 'en', {
      dateStyle: 'medium',
    }).format(new Date()),
  );

  private readonly letter = viewChild<ElementRef<HTMLElement>>('letter');
  private stopFlight?: () => void;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stopFlight?.());
  }

  /** المجموعات بعد البحث؛ تُعاد عند تغيّر اللغة لأن البحث في النص المترجم. */
  protected readonly groups = computed(() => {
    this.language.lang();
    const q = normalizeSearch(this.query());
    if (!q) return FAQ_GROUPS;
    const text = (key: string) => normalizeSearch(this.translate.instant(key, this.params));
    return FAQ_GROUPS.map((g) => ({
      ...g,
      items: g.items.filter((i) => text(i.q).includes(q) || text(i.a).includes(q)),
    })).filter((g) => g.items.length);
  });

  protected readonly faqCount = computed(() =>
    this.groups().reduce((n, g) => n + g.items.length, 0),
  );

  protected copyEmail(): void {
    if (this.clipboard.copy(this.email)) this.toast.success('contact.copied');
  }

  protected send(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    if (this.phase() !== 'write') return;
    const { name, email, subject, message } = this.form.getRawValue();
    const link = mailtoLink(this.email, subject.trim(), contactBody(name, email, message));
    const finish = () => {
      this.phase.set('sent');
      window.location.href = link;
    };
    const sheet = this.letter()?.nativeElement;
    // بلا حركة: تفضيل المستخدم تقليلها، أو متصفح لا يستطيع رسمها.
    if (!sheet || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      finish();
      return;
    }
    const rect = sheet.getBoundingClientRect();
    const rtl = this.language.dir() === 'rtl';
    const texture = document.createElement('canvas');
    const t = (key: string) => this.translate.instant(key) as string;
    const drawn = drawLetter(
      texture,
      rect.width,
      rect.height,
      Math.min(2, window.devicePixelRatio || 1),
      {
        to: `${t('contact.to')} · ${t('contact.team')}`,
        date: this.today(),
        dear: t('contact.dear'),
        stamp: t('contact.stamp'),
        subject: subject.trim(),
        message: message.trim(),
        name: name.trim(),
        email: email.trim(),
        rtl,
      },
      getComputedStyle(sheet).getPropertyValue('--brand-wine').trim() || '#4c2030',
    );
    if (!drawn) {
      finish();
      return;
    }
    this.phase.set('flying');
    this.stopFlight = fly(rect, texture, finish, rtl ? -1 : 1);
  }

  protected writeAnother(): void {
    this.form.controls.subject.reset();
    this.form.controls.message.reset();
    this.phase.set('write');
  }
}
