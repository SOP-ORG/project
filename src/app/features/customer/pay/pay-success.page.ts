import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { RequestKind } from '../../../core/models';
import {
  PaymentOutcome,
  StripeCheckoutService,
  stripeErrorKey,
} from '../../../core/services/stripe-checkout.service';
import { customerLink } from '../../../core/utils/request.utils';

/** نجاح الدفع. */
@Component({
  selector: 'app-pay-success-page',
  imports: [RouterLink, MatButtonModule, MatIconModule, TranslatePipe],
  template: `
    <section class="container page done">
      @if (verified()) {
        <mat-icon class="icon">verified</mat-icon>
        <h1>{{ (cash ? 'pay.cashConfirmedTitle' : 'pay.successTitle') | translate }}</h1>
        <p>{{ (cash ? 'pay.cashConfirmedBody' : 'pay.successBody') | translate }}</p>
      } @else {
        <h1>{{ 'pay.title' | translate }}</h1>
        <p role="status">{{ message() | translate }}</p>
      }
      <div class="actions">
        @if (sessionId && !verified() && outcome()?.state !== 'cancelled') {
          <button mat-stroked-button [disabled]="checking()" (click)="check()">
            {{ 'pay.stripeRetry' | translate }}
          </button>
        }
        @if (outcome()?.state === 'cancelled' && outcome(); as payment) {
          <a
            mat-stroked-button
            [routerLink]="['/pay', payment.kind, payment.requestId]"
            [queryParams]="{ purpose: payment.purpose, stripe_cancelled: '1' }"
          >
            {{ 'pay.title' | translate }}
          </a>
        }
        <a mat-flat-button [routerLink]="link()">{{ 'pay.backToRequests' | translate }}</a>
      </div>
    </section>
  `,
  styleUrl: '../customer.scss',
  styles: `
    .done {
      max-width: 560px;
      text-align: center;
    }
    .icon {
      width: 56px;
      height: 56px;
      font-size: 56px;
      color: var(--success);
    }
    .actions {
      justify-content: center;
    }
  `,
})
export class PaySuccessPage implements OnInit {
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
