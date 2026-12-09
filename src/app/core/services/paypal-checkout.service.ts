import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Auth } from '@angular/fire/auth';
import { firstValueFrom } from 'rxjs';
import { RequestKind } from '../models';
import { silentContext } from '../http/http-context';

export interface PayPalConfig {
  configured: boolean;
  clientId: string;
  currency: 'USD';
  usdRate: number;
  mode: 'sandbox';
}
export interface PayPalQuote {
  amountJod: string;
  amountUsd: string;
  usdRate: number;
  count: number;
  recoveryOrderId?: string;
}
export type PaymentPurpose = 'initial' | 'due';

@Injectable({ providedIn: 'root' })
export class PayPalCheckoutService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(Auth);
  private readonly base = '/api/paypal';

  config(): Promise<PayPalConfig> {
    return firstValueFrom(
      this.http.get<PayPalConfig>(`${this.base}/config`, { context: silentContext() }),
    );
  }

  async quote(kind: RequestKind, id: string, purpose: PaymentPurpose): Promise<PayPalQuote> {
    return firstValueFrom(
      this.http.get<PayPalQuote>(`${this.base}/quote`, {
        headers: await this.headers(),
        params: { kind, id, purpose },
        context: silentContext(),
      }),
    );
  }

  async create(kind: RequestKind, id: string, purpose: PaymentPurpose): Promise<string> {
    const result = await firstValueFrom(
      this.http.post<{ orderId: string }>(
        `${this.base}/orders`,
        { kind, id, purpose },
        { headers: await this.headers(), context: silentContext() },
      ),
    );
    return result.orderId;
  }

  async capture(orderId: string): Promise<void> {
    const result = await firstValueFrom(
      this.http.post<{ completed: boolean }>(
        `${this.base}/orders/${encodeURIComponent(orderId)}/capture`,
        {},
        { headers: await this.headers(), context: silentContext() },
      ),
    );
    if (result.completed !== true) throw new Error('PAYMENT_NOT_COMPLETED');
  }

  private async headers(): Promise<Record<string, string>> {
    const user = this.auth.currentUser;
    if (!user) throw new Error('UNAUTHENTICATED');
    return { Authorization: `Bearer ${await user.getIdToken()}` };
  }
}

export function paypalErrorKey(error: unknown): string {
  const code =
    error instanceof HttpErrorResponse
      ? error.error?.code
      : error instanceof Error
        ? error.message
        : '';
  if (code === 'PAYPAL_NOT_CONFIGURED') return 'pay.paypalNotConfigured';
  if (code === 'UNAUTHENTICATED' || code === 'NOT_ALLOWED') return 'pay.paypalNotAllowed';
  if (code === 'PAYMENT_EXPIRED') return 'errors.flow.PAYMENT_EXPIRED';
  if (code === 'NOT_SIGNED') return 'contract.signFirst';
  if (code === 'NO_DELIVERY_COMPANY') return 'errors.flow.NO_DELIVERY_COMPANY';
  if (code === 'REQUEST_CHANGED' || code === 'INVALID_TRANSITION') return 'pay.paypalChanged';
  if (code === 'PAYMENT_NOT_COMPLETED') return 'pay.paypalPending';
  return 'pay.paypalError';
}
