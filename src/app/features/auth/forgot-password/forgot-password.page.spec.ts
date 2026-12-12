import { Signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FormControl, FormGroup } from '@angular/forms';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../../core/services/auth.service';
import { ForgotPasswordPage } from './forgot-password.page';

type Harness = {
  form: FormGroup<{ email: FormControl<string> }>;
  busy: Signal<boolean>;
  sentTo: Signal<string | null>;
  error: Signal<string | null>;
  remaining: Signal<number>;
  send(): void;
  changeEmail(): void;
};
let result: Subject<void>;
let sendPasswordReset: ReturnType<typeof vi.fn>;
beforeEach(() => {
  result = new Subject<void>();
  sendPasswordReset = vi.fn(() => result.asObservable());
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({
      matches: false,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
    })),
  );
  TestBed.configureTestingModule({
    imports: [ForgotPasswordPage],
    providers: [
      provideRouter([]),
      provideTranslateService(),
      { provide: AuthService, useValue: { sendPasswordReset } },
    ],
  });
});
afterEach(() => {
  TestBed.resetTestingModule();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
function render() {
  const fixture = TestBed.createComponent(ForgotPasswordPage);
  fixture.detectChanges();
  const page = fixture.componentInstance as unknown as Harness;
  return { fixture, page };
}
function submit(page: Harness) {
  page.form.controls.email.setValue('  recovery@example.com  ');
  page.send();
}
describe('password recovery', () => {
  it('rejects empty and malformed emails before making a request', () => {
    const { page } = render();
    page.send();
    expect(page.form.controls.email.touched).toBe(true);
    page.form.controls.email.setValue('invalid');
    page.send();
    expect(sendPasswordReset).not.toHaveBeenCalled();
  });
  it('trims the email, uses the current language and prevents duplicate requests', () => {
    const { page } = render();
    submit(page);
    page.send();
    page.changeEmail();
    expect(sendPasswordReset).toHaveBeenCalledExactlyOnceWith(
      'recovery@example.com',
      document.documentElement.lang,
    );
    expect(page.busy()).toBe(true);
    expect(page.form.disabled).toBe(true);
    expect(page.sentTo()).toBeNull();
  });
  it('shows a successful response, focuses its heading and enforces a resend cooldown', () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const { page, fixture } = render();
    submit(page);
    result.next();
    fixture.detectChanges();
    expect(page.busy()).toBe(false);
    expect(page.sentTo()).toBe('recovery@example.com');
    expect(page.remaining()).toBe(60);
    expect(document.activeElement?.id).toBe('recovery-title');
    page.send();
    expect(sendPasswordReset).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(60000);
    expect(page.remaining()).toBe(0);
    result = new Subject<void>();
    page.send();
    expect(sendPasswordReset).toHaveBeenCalledTimes(2);
    result.next();
    expect(page.remaining()).toBe(60);
  });
  it('keeps the cooldown when changing the address', () => {
    const { page } = render();
    submit(page);
    result.next();
    page.changeEmail();
    expect(page.sentTo()).toBeNull();
    expect(page.form.controls.email.value).toBe('recovery@example.com');
    page.form.controls.email.setValue('other@example.com');
    page.send();
    expect(sendPasswordReset).toHaveBeenCalledTimes(1);
  });
  for (const [code, key] of [
    ['auth/network-request-failed', 'errors.network'],
    ['auth/too-many-requests', 'errors.rateLimited'],
    ['auth/invalid-email', 'validation.email'],
    ['auth/internal-error', 'passwordRecovery.failed'],
  ])
    it(`recovers from ${code} without displaying success`, () => {
      const { page } = render();
      submit(page);
      result.error({ code });
      expect(page.error()).toBe(key);
      expect(page.busy()).toBe(false);
      expect(page.form.enabled).toBe(true);
      expect(page.sentTo()).toBeNull();
      result = new Subject<void>();
      page.send();
      result.next();
      expect(page.error()).toBeNull();
      expect(page.sentTo()).toBe('recovery@example.com');
    });
  it('unsubscribes pending work on navigation', () => {
    const { page, fixture } = render();
    submit(page);
    expect(result.observed).toBe(true);
    fixture.destroy();
    expect(result.observed).toBe(false);
    result.next();
    expect(page.sentTo()).toBeNull();
  });
});
