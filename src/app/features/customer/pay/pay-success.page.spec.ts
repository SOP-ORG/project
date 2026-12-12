import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import {
  PaymentOutcome,
  StripeCheckoutService,
} from '../../../core/services/stripe-checkout.service';
import { PaySuccessPage } from './pay-success.page';

describe('Stripe return on the existing payment success page', () => {
  function open(status: (sessionId: string) => Promise<PaymentOutcome>) {
    TestBed.configureTestingModule({
      imports: [PaySuccessPage],
      providers: [
        provideRouter([]),
        provideTranslateService(),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { queryParamMap: convertToParamMap({ session_id: 'cs_test_fixture' }) },
          },
        },
        { provide: StripeCheckoutService, useValue: { status } },
      ],
    });
    const fixture = TestBed.createComponent(PaySuccessPage);
    fixture.detectChanges();
    return fixture;
  }

  it('shows success only after a verified response and uses the returned request kind', async () => {
    const payment = { kind: 'rental', requestId: '1', purpose: 'due' } as const;
    const status = vi
      .fn<(id: string) => Promise<PaymentOutcome>>()
      .mockResolvedValueOnce({ ...payment, state: 'pending' })
      .mockResolvedValueOnce({
        ...payment,
        state: 'paid',
        receipt: {
          amountUsd: '94.82',
          capturedAt: '2026-12-12T08:30:00Z',
        },
      });
    const fixture = open(status);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain('pay.stripePending');
    });
    expect(fixture.nativeElement.textContent).not.toContain('pay.successTitle');
    expect(fixture.nativeElement.querySelector('.ticket')).toBeNull();
    fixture.nativeElement.querySelector('button').click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain('pay.successTitle');
    });
    expect(status).toHaveBeenNthCalledWith(2, 'cs_test_fixture');
    expect(fixture.nativeElement.querySelector('.ticket').textContent).toContain('94.82 USD');
    expect(fixture.nativeElement.querySelector('time').dateTime).toBe('2026-12-12T08:30:00Z');
    expect(fixture.nativeElement.querySelector('.stub path')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('.celebration')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('a').getAttribute('href')).toBe('/me/rentals');
  });

  it('returns a cancelled payment to its existing pay route and purpose', async () => {
    const fixture = open(async () => ({
      state: 'cancelled',
      kind: 'rental',
      requestId: '1',
      purpose: 'due',
    }));
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain('pay.stripeCancelled');
    });
    expect(fixture.nativeElement.textContent).not.toContain('pay.successTitle');
    expect(fixture.nativeElement.querySelector('.celebration')).toBeNull();
    expect(fixture.nativeElement.querySelector('a').getAttribute('href')).toContain(
      '/pay/rental/1?purpose=due',
    );
  });
});
