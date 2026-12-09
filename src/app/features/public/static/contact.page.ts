import { Component, inject } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { TranslatePipe } from '@ngx-translate/core';
import { AuthService } from '../../../core/services/auth.service';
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

/** تواصل معنا. [الدليل: /contact] */
@Component({
  selector: 'app-contact-page',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    TranslatePipe,
  ],
  template: `
    <section class="container page narrow">
      <h1>{{ 'contact.title' | translate }}</h1>
      <p class="muted">{{ 'contact.lead' | translate }}</p>

      <form [formGroup]="form" (ngSubmit)="send()" novalidate>
        <mat-form-field appearance="outline">
          <mat-label>{{ 'contact.name' | translate }}</mat-label>
          <input matInput formControlName="name" maxlength="80" />
          @if (form.controls.name.invalid) {
            <mat-error>{{ 'validation.required' | translate }}</mat-error>
          }
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label>{{ 'contact.subject' | translate }}</mat-label>
          <input matInput formControlName="subject" maxlength="120" />
          @if (form.controls.subject.invalid) {
            <mat-error>{{ 'validation.required' | translate }}</mat-error>
          }
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label>{{ 'contact.message' | translate }}</mat-label>
          <textarea matInput rows="5" formControlName="message" maxlength="2000"></textarea>
          @if (form.controls.message.hasError('minlength')) {
            <mat-error>{{ 'validation.minLength' | translate: { n: 10 } }}</mat-error>
          } @else if (form.controls.message.invalid) {
            <mat-error>{{ 'validation.required' | translate }}</mat-error>
          }
        </mat-form-field>
        <button mat-flat-button type="submit">
          <mat-icon>mail</mat-icon>
          {{ 'contact.send' | translate }}
        </button>
        <p class="muted small">{{ 'contact.hint' | translate: { email: email } }}</p>
      </form>
    </section>
  `,
  styles: `
    .narrow {
      max-width: 640px;
    }
    .muted {
      color: var(--muted);
    }
    .small {
      font-size: var(--fs-sm);
    }
    form {
      display: grid;
      gap: var(--space-2);
      margin-top: var(--space-4);
    }
    button {
      justify-self: start;
    }
  `,
})
export class ContactPage {
  private readonly auth = inject(AuthService);
  protected readonly email = CONTACT_EMAIL;

  protected readonly form = new FormGroup({
    name: new FormControl(this.auth.currentUser()?.fullName ?? '', {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern(/\S/)],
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

  protected send(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { name, subject, message } = this.form.getRawValue();
    window.location.href = mailtoLink(
      this.email,
      subject.trim(),
      `${message.trim()}\n\n— ${name.trim()}`,
    );
  }
}
