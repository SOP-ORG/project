import { Component, input } from '@angular/core';

@Component({
  selector: 'app-payment-card',
  host: { 'aria-hidden': 'true', '[attr.data-state]': 'state()', dir: 'ltr' },
  styleUrl: './payment-card.scss',
  template: `
    <div class="plastic">
      <svg class="engraving" viewBox="0 0 400 250" preserveAspectRatio="none">
        @for (line of lines; track line) {
          <path
            [attr.transform]="'rotate(' + line * 2 + ' 345 125)'"
            d="M130 310 C410 245 150 25 457 -40"
          />
        }
      </svg>
      <div class="top"><i></i><span>Stripe</span></div>
      <svg class="chip" viewBox="0 0 76 34" fill="none">
        <defs>
          <linearGradient id="cardMetal" x2="1" y2="1">
            <stop stop-color="#aba8b1" />
            <stop offset=".45" stop-color="white" />
            <stop offset="1" stop-color="#a39da9" />
          </linearGradient>
        </defs>
        <rect x="1" y="1" width="42" height="32" rx="6" fill="url(#cardMetal)" />
        <path
          stroke="#6c5f68"
          d="M1 11H14L20 1M1 22H14L20 33M14 11V22M43 11H30L24 1M43 22H30L24 33M30 11V22"
        />
        <path
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          d="M55 13Q58 17 55 21M59 10Q64 17 59 24M63 7Q70 17 63 27M67 4Q76 17 67 30"
        />
      </svg>
      <div class="mask"><span>••••</span><span>••••</span><span>••••</span><span>••••</span></div>
      <div class="base"><span>Rattiva</span><span>MM / YY</span></div>
    </div>
  `,
})
export class PaymentCardComponent {
  readonly state = input<'opening' | 'ready' | 'paid' | 'error' | 'pending'>('ready');
  protected readonly lines = Array.from({ length: 36 }, (_, i) => i - 18);
}
