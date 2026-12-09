import { Component, computed, DestroyRef, inject, input, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { formatRemaining } from '../../pipes/countdown.pipe';

/** عدّاد مهلة الدفع + زر «ادفع الآن». يتحدّث كل ثانية. */
@Component({
  selector: 'app-payment-countdown',
  imports: [MatButtonModule, MatIconModule, RouterLink, TranslatePipe],
  template: `
    <div class="countdown" [class.over]="remaining() <= 0">
      <mat-icon>timer</mat-icon>
      @if (remaining() > 0) {
        <span
          >{{ 'pay.timeLeft' | translate }} <b dir="ltr">{{ text() }}</b></span
        >
      } @else {
        <span>{{ 'pay.deadlinePassed' | translate }}</span>
      }
    </div>
    @if (remaining() > 0 && payLink()) {
      <a mat-flat-button [routerLink]="payLink()">{{ 'pay.payNow' | translate }}</a>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-3);
    }
    .countdown {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2);
      color: var(--warning);
    }
    .countdown.over {
      color: var(--danger);
    }
  `,
})
export class PaymentCountdownComponent {
  readonly deadline = input.required<string>();
  /** رابط صفحة الدفع، مثل /pay/rental/12. */
  readonly payLink = input<string | null>(null);

  private readonly now = signal(Date.now());
  protected readonly remaining = computed(() => Date.parse(this.deadline()) - this.now());
  protected readonly text = computed(() => formatRemaining(this.remaining()));

  constructor() {
    const timer = setInterval(() => this.now.set(Date.now()), 1000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }
}
