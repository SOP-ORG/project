import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Auth } from '@angular/fire/auth';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { PaymentMethod, RequestKind } from '../models';
import { silentContext } from '../http/http-context';

export interface StripeQuote {
  amountJod: string;
  amountUsd: string;
  usdRate: number;
  sessionId?: string;
}
export type PaymentPurpose = 'initial' | 'due';
export interface PaymentOutcome {
  receipt?: { amountUsd: string; capturedAt: string };
  state: 'paid' | 'pending' | 'cancelled';
  kind: RequestKind;
  requestId: string;
  purpose: PaymentPurpose;
}

export interface EmbeddedCheckout {
  mount(container: HTMLElement): void;
  destroy(): void;
}

type StripeFactory = (key: string) => {
  createEmbeddedCheckoutPage(options: {
    fetchClientSecret: () => Promise<string>;
    onComplete: () => void;
  }): Promise<EmbeddedCheckout>;
};
const stripeWindow = () => window as Window & { Stripe?: StripeFactory };
let stripeScript: Promise<StripeFactory> | undefined;

function loadStripe(): Promise<StripeFactory> {
  const existing = stripeWindow().Stripe;
  if (existing) return Promise.resolve(existing);
  stripeScript ??= new Promise<StripeFactory>((resolve, reject) => {
    const script = document.createElement('script');
    const fail = () => {
      script.remove();
      reject(new Error('STRIPE_UNAVAILABLE'));
    };
    script.src = 'https://js.stripe.com/endive/stripe.js';
    script.onload = () => {
      const factory = stripeWindow().Stripe;
      if (factory) resolve(factory);
      else fail();
    };
    script.onerror = fail;
    document.head.append(script);
  }).catch((error: unknown) => {
    stripeScript = undefined;
    throw error;
  });
  return stripeScript;
}

@Injectable({ providedIn: 'root' })
export class StripeCheckoutService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(Auth);
  readonly managed = environment.stripeTestPayments === true;
  readonly primaryEnabled =
    !environment.production &&
    environment.stripePrimaryPayments === true &&
    window.location.origin === 'http://localhost:4200';
  private readonly base = this.primaryEnabled ? '/api/stripe/primary' : '/api/stripe';

  config(): Promise<{ configured: boolean; publishableKey?: string }> {
    return firstValueFrom(
      this.http.get<{ configured: boolean; publishableKey?: string }>(this.base + '/config', {
        context: silentContext(),
      }),
    );
  }

  async quote(kind: RequestKind, id: string, purpose: PaymentPurpose): Promise<StripeQuote> {
    return firstValueFrom(
      this.http.get<StripeQuote>(this.base + '/quote', {
        ...(await this.options()),
        params: { kind, id, purpose },
      }),
    );
  }

  async create(
    kind: RequestKind,
    id: string,
    purpose: PaymentPurpose,
  ): Promise<{ clientSecret?: string; sessionId: string }> {
    return firstValueFrom(
      this.http.post<{ clientSecret?: string; sessionId: string }>(
        this.base + '/sessions',
        { kind, id, purpose },
        await this.options(),
      ),
    );
  }

  async embed(
    key: string,
    clientSecret: string,
    onComplete: () => void,
  ): Promise<EmbeddedCheckout> {
    if (!/^pk_test_[A-Za-z0-9]+$/.test(key)) throw new Error('STRIPE_NOT_CONFIGURED');
    const factory = await loadStripe();
    return factory(key).createEmbeddedCheckoutPage({
      fetchClientSecret: async () => clientSecret,
      onComplete,
    });
  }

  async settle(
    kind: RequestKind,
    id: string,
    purpose: PaymentPurpose,
    method: PaymentMethod,
  ): Promise<PaymentOutcome> {
    return firstValueFrom(
      this.http.post<PaymentOutcome>(
        this.base + '/settle',
        { kind, id, purpose, method },
        await this.options(),
      ),
    );
  }

  async status(sessionId: string): Promise<PaymentOutcome> {
    return firstValueFrom(
      this.http.get<PaymentOutcome>(
        this.base + '/sessions/' + encodeURIComponent(sessionId),
        await this.options(),
      ),
    );
  }

  private async options() {
    const user = this.auth.currentUser;
    if (!user) throw new Error('UNAUTHENTICATED');
    return {
      headers: { Authorization: 'Bearer ' + (await user.getIdToken()) },
      context: silentContext(),
    };
  }
}

export function stripeErrorKey(error: unknown): string {
  const code =
    error instanceof HttpErrorResponse
      ? error.error?.code
      : error instanceof Error
        ? error.message
        : '';
  switch (code) {
    case 'STRIPE_NOT_CONFIGURED':
      return 'pay.stripeNotConfigured';
    case 'UNAUTHENTICATED':
    case 'NOT_ALLOWED':
      return 'pay.stripeNotAllowed';
    case 'PAYMENT_EXPIRED':
      return 'errors.flow.PAYMENT_EXPIRED';
    case 'NOT_SIGNED':
      return 'contract.signFirst';
    case 'NO_DELIVERY_COMPANY':
      return 'errors.flow.NO_DELIVERY_COMPANY';
    case 'REQUEST_CHANGED':
    case 'INVALID_TRANSITION':
      return 'pay.stripeChanged';
    case 'PAYMENT_PENDING':
      return 'pay.stripePending';
    case 'INVALID_AMOUNT':
      return 'pay.stripeInvalidAmount';
    default:
      return 'pay.stripeError';
  }
}
