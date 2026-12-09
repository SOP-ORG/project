import {
  AfterViewInit,
  Component,
  ElementRef,
  inject,
  input,
  OnDestroy,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { TranslatePipe } from '@ngx-translate/core';
import { RequestKind } from '../../../core/models';
import {
  PaymentPurpose,
  PayPalCheckoutService,
  PayPalQuote,
  paypalErrorKey,
} from '../../../core/services/paypal-checkout.service';

interface PayPalButtons {
  render(element: HTMLElement): Promise<void>;
  close(): Promise<void>;
}
interface PayPalSdk {
  Buttons(options: {
    style: { layout: string; label: string };
    createOrder: () => Promise<string>;
    onApprove: (data: { orderID: string }) => Promise<void>;
    onCancel: () => void;
    onError: (error: unknown) => void;
  }): PayPalButtons;
}
declare global {
  interface Window {
    smartEventsPayPal?: PayPalSdk;
  }
}
let sdkPromise: Promise<PayPalSdk> | undefined;
let sdkClientId: string | undefined;

function loadSdk(clientId: string): Promise<PayPalSdk> {
  if (sdkClientId && sdkClientId !== clientId)
    return Promise.reject(new Error('SDK_CONFIG_CHANGED'));
  if (sdkPromise) return sdkPromise;
  sdkClientId = clientId;
  sdkPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = `https://www.paypal.com/sdk/js?${new URLSearchParams({ 'client-id': clientId, currency: 'USD', intent: 'capture', components: 'buttons' })}`;
    script.dataset['namespace'] = 'smartEventsPayPal';
    script.onload = () =>
      window.smartEventsPayPal
        ? resolve(window.smartEventsPayPal)
        : reject(new Error('SDK_UNAVAILABLE'));
    script.onerror = () => {
      script.remove();
      sdkPromise = undefined;
      sdkClientId = undefined;
      reject(new Error('SDK_UNAVAILABLE'));
    };
    document.head.appendChild(script);
  });
  return sdkPromise;
}

@Component({
  selector: 'app-paypal-button',
  imports: [TranslatePipe, MatButtonModule],
  template: `
    <p class="note">{{ 'pay.paypalSandbox' | translate }}</p>
    @if (quote(); as q) {
      <p>
        {{
          'pay.paypalAmount' | translate: { jod: q.amountJod, usd: q.amountUsd, rate: q.usdRate }
        }}
      </p>
    }
    @if (loading()) {
      <p role="status">{{ 'pay.paypalLoading' | translate }}</p>
    }
    @if (error(); as key) {
      <p role="alert">{{ key | translate }}</p>
    }
    <div #buttons [hidden]="!!recoveryOrderId()"></div>
    @if (recoveryOrderId()) {
      <p>{{ 'pay.paypalRecoveryHint' | translate }}</p>
      <button mat-stroked-button [disabled]="busy()" (click)="recover()">
        {{ 'pay.paypalRetry' | translate }}
      </button>
    }
  `,
  styles: `
    :host {
      display: block;
      margin-block-start: var(--space-4);
    }
    .note {
      color: var(--mat-sys-on-surface-variant);
    }
    [role='alert'] {
      color: var(--mat-sys-error);
    }
  `,
})
export class PayPalButtonComponent implements AfterViewInit, OnDestroy {
  readonly kind = input.required<RequestKind>();
  readonly requestId = input.required<string>();
  readonly purpose = input<PaymentPurpose>('initial');
  readonly completed = output<void>();
  readonly working = output<boolean>();
  protected readonly loading = signal(true);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly quote = signal<PayPalQuote | null>(null);
  protected readonly recoveryOrderId = signal<string | null>(null);
  private readonly service = inject(PayPalCheckoutService);
  private readonly container = viewChild.required<ElementRef<HTMLElement>>('buttons');
  private buttons?: PayPalButtons;
  private destroyed = false;

  async ngAfterViewInit(): Promise<void> {
    try {
      const config = await this.service.config();
      if (!config.configured) {
        this.error.set('pay.paypalNotConfigured');
        return;
      }
      const quote = await this.service.quote(this.kind(), this.requestId(), this.purpose());
      if (this.destroyed) return;
      this.quote.set(quote);
      if (quote.recoveryOrderId) {
        this.recoveryOrderId.set(quote.recoveryOrderId);
        this.working.emit(true);
        return;
      }
      const sdk = await loadSdk(config.clientId);
      if (this.destroyed) return;
      this.buttons = sdk.Buttons({
        style: { layout: 'vertical', label: 'paypal' },
        createOrder: async () => {
          this.error.set(null);
          this.setBusy(true);
          try {
            return await this.service.create(this.kind(), this.requestId(), this.purpose());
          } catch (error) {
            this.error.set(paypalErrorKey(error));
            throw error;
          } finally {
            if (this.error()) this.setBusy(false);
          }
        },
        onApprove: async ({ orderID }) => {
          this.recoveryOrderId.set(orderID);
          this.setBusy(false);
          await this.recover();
        },
        onCancel: () => {
          this.error.set('pay.paypalCancelled');
          this.setBusy(false);
        },
        onError: (error) => {
          if (!this.error()) this.error.set(paypalErrorKey(error));
          this.setBusy(false);
        },
      });
      await this.buttons.render(this.container().nativeElement);
    } catch (error) {
      if (!this.destroyed) this.error.set(paypalErrorKey(error));
    } finally {
      if (!this.destroyed) this.loading.set(false);
    }
  }

  protected async recover(): Promise<void> {
    const orderId = this.recoveryOrderId();
    if (!orderId || this.busy()) return;
    this.setBusy(true);
    this.error.set(null);
    try {
      await this.service.capture(orderId);
      if (!this.destroyed) this.completed.emit();
    } catch (error) {
      if (!this.destroyed) this.error.set(paypalErrorKey(error));
    } finally {
      this.setBusy(false);
    }
  }

  private setBusy(value: boolean): void {
    if (!this.destroyed) {
      this.busy.set(value);
      this.working.emit(value || !!this.recoveryOrderId());
    }
  }
  ngOnDestroy(): void {
    this.destroyed = true;
    void this.buttons?.close().catch(() => undefined);
  }
}
