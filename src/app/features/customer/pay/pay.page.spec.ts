import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { PayPage } from './pay.page';
import { AuthService } from '../../../core/services/auth.service';
import { PaymentService } from '../../../core/services/payment.service';
import { StripeCheckoutService } from '../../../core/services/stripe-checkout.service';
import { RequestFlowService } from '../../../core/services/request-flow.service';
import {
  BookingsApiService,
  OrdersApiService,
  ProductsApiService,
  RentalsApiService,
} from '../../../core/services/api';

describe('payment route initialization', () => {
  const request = {
    id: '1',
    customerId: '11',
    status: 'AwaitingPayment',
    totalCost: 20,
    paymentDeadline: '2099-01-01',
  };
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [PayPage],
      providers: [
        provideRouter([]),
        provideTranslateService(),
        { provide: AuthService, useValue: { currentUser: () => ({ id: '11' }) } },
        {
          provide: PaymentService,
          useValue: { methodsFor: () => ['Card', 'Stripe', 'Wallet', 'CashOnDelivery'] },
        },
        {
          provide: StripeCheckoutService,
          useValue: { config: async () => ({ configured: false }) },
        },
        { provide: RequestFlowService, useValue: {} },
        { provide: BookingsApiService, useValue: { getById: () => of(request) } },
        { provide: OrdersApiService, useValue: {} },
        {
          provide: RentalsApiService,
          useValue: { getById: () => of({ ...request, status: 'Returned', amountDue: 5 }) },
        },
        { provide: ProductsApiService, useValue: { getById: () => of({ name: 'Microphone' }) } },
      ],
    });
  });
  it('uses initial payment when the router supplies an absent purpose as undefined', async () => {
    const fixture = TestBed.createComponent(PayPage);
    fixture.componentRef.setInput('kind', 'booking');
    fixture.componentRef.setInput('id', '1');
    fixture.componentRef.setInput('purpose', undefined);
    fixture.detectChanges();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain('pay.stripeNotConfigured');
    });
    expect(fixture.nativeElement.textContent).not.toContain('pay.notFound');
  });
  it('opens returned-rental dues without requiring a new contract signature', async () => {
    const fixture = TestBed.createComponent(PayPage);
    fixture.componentRef.setInput('kind', 'rental');
    fixture.componentRef.setInput('id', '1');
    fixture.componentRef.setInput('purpose', 'due');
    fixture.detectChanges();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain('pay.stripeNotConfigured');
    });
    expect(fixture.nativeElement.querySelector('app-contract')).toBeNull();
  });

  it('routes a primary-workspace booking to the verified Stripe success page', async () => {
    const create = vi.fn(async () => ({ sessionId: 'cs_test_booking' }));
    TestBed.overrideProvider(StripeCheckoutService, {
      useValue: {
        managed: false,
        primaryEnabled: true,
        config: async () => ({ configured: true }),
        quote: async () => ({ amountUsd: '28.20', amountJod: '20.00', usdRate: 1.41 }),
        create,
      },
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(PayPage);
    fixture.componentRef.setInput('kind', 'booking');
    fixture.componentRef.setInput('id', '1');
    fixture.detectChanges();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('button.full')?.disabled).toBe(false);
    });
    expect(fixture.nativeElement.textContent).not.toContain('pay.stripeAmount');
    expect(fixture.nativeElement.textContent).not.toContain('pay.stripeSandbox');
    fixture.nativeElement.querySelector('button.full').click();
    await vi.waitFor(() =>
      expect(navigate).toHaveBeenCalledWith(['/pay/success'], {
        queryParams: { session_id: 'cs_test_booking' },
      }),
    );
    expect(create).toHaveBeenCalledWith('booking', '1', 'initial');
  });

  it('offers cash on delivery for purchases and confirms without a card charge', async () => {
    const settle = vi.fn().mockResolvedValue({ state: 'paid' });
    TestBed.overrideProvider(OrdersApiService, {
      useValue: { getById: () => of({ ...request, deliveryFee: 0 }) },
    });
    TestBed.overrideProvider(StripeCheckoutService, {
      useValue: { managed: true, config: async () => ({ configured: false }), settle },
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const fixture = TestBed.createComponent(PayPage);
    fixture.componentRef.setInput('kind', 'order');
    fixture.componentRef.setInput('id', '1');
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const cash = root.querySelectorAll<HTMLButtonElement>('button.choice')[1];
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(cash.disabled).toBe(false);
    });
    expect(cash.textContent).toContain('pay.CashOnDelivery');
    expect(root.textContent).not.toContain('pay.fakeNote');
    cash.click();
    fixture.detectChanges();
    expect(settle).not.toHaveBeenCalled();
    root.querySelector<HTMLButtonElement>('button.full:not(.choice)')!.click();
    await vi.waitFor(() =>
      expect(navigate).toHaveBeenCalledWith('/pay/success', {
        state: { kind: 'order', cash: true },
      }),
    );
    expect(settle).toHaveBeenCalledWith('order', '1', 'initial', 'CashOnDelivery');
  });

  it('offers only Stripe and Card and requires confirmation for simulated Card payments', () => {
    const fixture = TestBed.createComponent(PayPage);
    fixture.componentRef.setInput('kind', 'booking');
    fixture.componentRef.setInput('id', '1');
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const choices = root.querySelectorAll<HTMLButtonElement>('button.choice');
    expect(choices.length).toBe(2);
    expect(choices[0].textContent).toContain('Stripe');
    expect(choices[1].textContent).toContain('pay.Card');
    expect(root.textContent).not.toContain('pay.confirm');
    choices[1].click();
    fixture.detectChanges();
    expect(root.textContent).toContain('pay.confirm');
  });

  it('shows a checkout error and lets the customer return to the methods', async () => {
    TestBed.overrideProvider(StripeCheckoutService, {
      useValue: {
        managed: true,
        config: async () => ({ configured: true }),
        quote: async () => ({ amountUsd: '28.20', amountJod: '20.00', usdRate: 1.41 }),
        create: async () => {
          throw new Error('STRIPE_UNAVAILABLE');
        },
      },
    });
    const fixture = TestBed.createComponent(PayPage);
    fixture.componentRef.setInput('kind', 'booking');
    fixture.componentRef.setInput('id', '1');
    fixture.detectChanges();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('button.choice').disabled).toBe(false);
    });
    fixture.nativeElement.querySelector('button.choice').click();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('app-payment-card')?.dataset.state).toBe('error');
    });
    fixture.nativeElement.querySelector('.checkout-head button').click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.choice').length).toBe(2);
    expect(fixture.nativeElement.querySelector('app-payment-card')).toBeNull();
  });

  it('mounts the card form on the payment page and verifies only after completion', async () => {
    const checkout = { mount: vi.fn(), destroy: vi.fn() };
    let complete: (() => void) | undefined;
    const embed = vi.fn(async (_key: string, _secret: string, done: () => void) => {
      complete = done;
      return checkout;
    });
    TestBed.overrideProvider(StripeCheckoutService, {
      useValue: {
        managed: true,
        config: async () => ({ configured: true, publishableKey: 'pk_test_fixture' }),
        quote: async () => ({ amountUsd: '28.20', amountJod: '20.00', usdRate: 1.41 }),
        create: async () => ({
          sessionId: 'cs_test_booking',
          clientSecret: 'cs_test_booking_secret_fixture',
        }),
        embed,
      },
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(PayPage);
    fixture.componentRef.setInput('kind', 'booking');
    fixture.componentRef.setInput('id', '1');
    fixture.detectChanges();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('button.full')?.disabled).toBe(false);
    });
    fixture.nativeElement.querySelector('button.full').click();
    await vi.waitFor(() => expect(checkout.mount).toHaveBeenCalledOnce());
    expect(embed).toHaveBeenCalledWith(
      'pk_test_fixture',
      'cs_test_booking_secret_fixture',
      expect.any(Function),
    );
    expect(fixture.nativeElement.contains(checkout.mount.mock.calls[0][0])).toBe(true);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('app-payment-card').dataset.state).toBe('ready');
    expect(fixture.nativeElement.querySelector('.choice')).toBeNull();
    const frame = document.createElement('iframe');
    fixture.nativeElement.querySelector('.stripe-mount').appendChild(frame);
    frame.focus();
    window.dispatchEvent(new Event('blur'));
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.payment-grid.editing')).toBeTruthy();
    });
    expect(navigate).not.toHaveBeenCalled();
    complete?.();
    expect(checkout.destroy).toHaveBeenCalledOnce();
    expect(navigate).toHaveBeenCalledWith(['/pay/success'], {
      queryParams: { session_id: 'cs_test_booking' },
    });
  });
});
