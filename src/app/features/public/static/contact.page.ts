import { Clipboard } from '@angular/cdk/clipboard';
import { Component, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { SUPPORT_CONSTANTS } from '../../../core/services/ai-features.service';
import { AuthService } from '../../../core/services/auth.service';
import { LanguageService } from '../../../core/services/language.service';
import { ToastService } from '../../../core/services/toast.service';
import { supportParams } from '../../../core/utils/ai-support.utils';
import { CONTACT_EMAIL } from '../../../core/utils/contact';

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
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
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
    const { name, email, subject, message } = this.form.getRawValue();
    window.location.href = mailtoLink(
      this.email,
      subject.trim(),
      contactBody(name, email, message),
    );
  }
}
