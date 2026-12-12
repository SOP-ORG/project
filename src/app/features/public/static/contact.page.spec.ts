import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { AuthService } from '../../../core/services/auth.service';
import { ToastService } from '../../../core/services/toast.service';
import en from '../../../../../public/i18n/en.json';
import ar from '../../../../../public/i18n/ar.json';
import { contactBody, ContactPage, FAQ_GROUPS, mailtoLink, normalizeSearch } from './contact.page';

function setup(user: { fullName: string; email: string } | null = null) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      provideTranslateService({ lang: 'en' }),
      { provide: AuthService, useValue: { currentUser: () => user } },
      { provide: ToastService, useValue: { success: () => undefined } },
    ],
  });
  TestBed.inject(TranslateService).setTranslation('en', en);
  const fixture = TestBed.createComponent(ContactPage);
  fixture.detectChanges();
  return { fixture, el: fixture.nativeElement as HTMLElement };
}

const lookup = (dict: object, key: string): unknown =>
  key.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], dict);

describe('contact page', () => {
  it('builds the mail with the reply address under the name', () => {
    expect(contactBody(' Sara ', ' s@x.io ', ' Hello there ')).toBe(
      'Hello there\n\n— Sara\ns@x.io',
    );
    expect(mailtoLink('a@b.co', 'Hi & bye', 'x y')).toBe(
      'mailto:a@b.co?subject=Hi%20%26%20bye&body=x%20y',
    );
  });

  it('requires a valid email with a domain, prefilled for logged-in users', () => {
    const { el } = setup({ fullName: 'Sara', email: 'sara@x.io' });
    const input = el.querySelector<HTMLInputElement>('input[formcontrolname="email"]')!;
    expect(input.value).toBe('sara@x.io');

    TestBed.resetTestingModule();
    const { fixture } = setup();
    const form = (fixture.componentInstance as unknown as { form: ContactPage['form'] }).form;
    const email = form.controls.email;
    expect(email.hasError('required')).toBe(true);
    for (const bad of ['a@b', 'no-at.io', 'a @b.io']) {
      email.setValue(bad);
      expect(email.valid, bad).toBe(false);
    }
    email.setValue('name@mail.co');
    expect(email.valid).toBe(true);
  });

  it('has every FAQ question and answer translated in both languages', () => {
    for (const g of FAQ_GROUPS) {
      for (const dict of [en, ar]) {
        expect(typeof lookup(dict, g.key), g.key).toBe('string');
        for (const i of g.items) {
          expect(typeof lookup(dict, i.q), i.q).toBe('string');
          expect(typeof lookup(dict, i.a), i.a).toBe('string');
        }
      }
    }
  });

  it('shows the FAQ with real system values and filters it by search', () => {
    const { fixture, el } = setup();
    const total = FAQ_GROUPS.reduce((n, g) => n + g.items.length, 0);
    expect(el.querySelectorAll('details.qa').length).toBe(total);
    // لا تبقى معاملات بلا قيمة في الأجوبة
    expect(el.querySelector('.faq')!.textContent).not.toContain('{{');

    const search = el.querySelector<HTMLInputElement>('.search input')!;
    search.value = 'deposit';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    const shown = [...el.querySelectorAll('details.qa')];
    expect(shown.length).toBeGreaterThan(0);
    expect(shown.length).toBeLessThan(total);
    expect(shown.every((d) => (d as HTMLDetailsElement).open)).toBe(true);
    expect(shown.every((d) => d.textContent!.toLowerCase().includes('deposit'))).toBe(true);

    search.value = 'zzzz';
    search.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(el.querySelectorAll('details.qa').length).toBe(0);
    expect(el.querySelector('.none')).not.toBeNull();
  });

  it('matches Arabic search regardless of hamza, taa marbuta and diacritics', () => {
    expect(normalizeSearch('الإلغاء')).toBe(normalizeSearch('الالغاء'));
    expect(normalizeSearch('الفاتورة')).toBe(normalizeSearch('الفاتوره'));
    expect(normalizeSearch('تَأمين')).toBe(normalizeSearch('تامين'));
  });
});
