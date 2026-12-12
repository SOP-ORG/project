import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { RequestKind } from '../../../core/models';
import {
  PaymentOutcome,
  StripeCheckoutService,
  stripeErrorKey,
} from '../../../core/services/stripe-checkout.service';
import { customerLink } from '../../../core/utils/request.utils';

/** نجاح الدفع. */
import { PaymentCardComponent } from './payment-card.component';
@Component({
  selector: 'app-pay-success-page',
  imports: [PaymentCardComponent, RouterLink, MatButtonModule, MatIconModule, TranslatePipe],
  templateUrl: './pay-success.page.html',
  styleUrls: ['../customer.scss', './pay-success.page.scss'],
})
export class PaySuccessPage implements OnInit {
  private readonly lang = inject(TranslateService);
  protected formatTime(value: string): string {
    return new Intl.DateTimeFormat(this.lang.currentLang() === 'ar' ? 'ar-JO' : 'en-GB', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(value));
  }
  protected readonly pieces = Array.from({ length: 68 }, (_, i) => ({
    x: (i * 37) % 101,
    delay: 450 + ((i * 223) % 1450),
    duration: 2400 + ((i * 157) % 1550),
    drift: ((i * 47) % 150) - 75 + 'px',
  }));

  // Code 39, numeric request reference only. Never encode Stripe session credentials.
  protected readonly barcode = computed(() => {
    const id = this.outcome()?.requestId;
    if (!id || !/^[0-9]{1,12}$/.test(id)) return null;
    const digits = [0x034, 0x121, 0x061, 0x160, 0x031, 0x130, 0x070, 0x025, 0x124, 0x064];
    const sentinel = 0x094;
    let path = '';
    let x = 0;
    for (const pattern of [sentinel, ...Array.from(id, (d) => digits[Number(d)]), sentinel]) {
      for (let bit = 8; bit >= 0; bit--) {
        const width = pattern & (1 << bit) ? 3 : 1;
        if (bit % 2 === 0) path += 'M' + x + ' 0h' + width + 'v26h-' + width + 'z';
        x += width;
      }
      x++;
    }
    return { path, width: x - 1 };
  });
  private readonly stripe = inject(StripeCheckoutService);
  private readonly state = (history.state ?? {}) as { kind?: RequestKind; cash?: boolean };
  protected readonly sessionId = inject(ActivatedRoute).snapshot.queryParamMap.get('session_id');
  protected readonly cash = !this.sessionId && !!this.state.cash;
  protected readonly outcome = signal<PaymentOutcome | null>(null);
  protected readonly checking = signal(false);
  protected readonly message = signal(this.sessionId ? 'pay.stripeLoading' : 'pay.notFound');
  protected readonly verified = computed(() =>
    this.sessionId ? this.outcome()?.state === 'paid' : !!this.state.kind,
  );
  protected readonly link = computed(() =>
    customerLink(this.outcome()?.kind ?? this.state.kind ?? 'order'),
  );

  ngOnInit(): void {
    if (this.sessionId) void this.check();
  }

  protected async check(): Promise<void> {
    if (!this.sessionId || this.checking()) return;
    if (!/^cs_test_[A-Za-z0-9]+$/.test(this.sessionId)) {
      this.message.set('pay.notFound');
      return;
    }
    this.checking.set(true);
    this.message.set('pay.stripeLoading');
    try {
      const outcome = await this.stripe.status(this.sessionId);
      this.outcome.set(outcome);
      this.message.set(outcome.state === 'cancelled' ? 'pay.stripeCancelled' : 'pay.stripePending');
    } catch (error) {
      this.message.set(stripeErrorKey(error));
    } finally {
      this.checking.set(false);
    }
  }
}
