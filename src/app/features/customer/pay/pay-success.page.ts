import { Component } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { RequestKind } from '../../../core/models';
import { customerLink } from '../../../core/utils/request.utils';

/** نجاح الدفع. */
@Component({
  selector: 'app-pay-success-page',
  imports: [RouterLink, MatButtonModule, MatIconModule, TranslatePipe],
  template: `
    <section class="container page done">
      <mat-icon class="icon">verified</mat-icon>
      <h1>{{ (cash ? 'pay.cashConfirmedTitle' : 'pay.successTitle') | translate }}</h1>
      <p>{{ (cash ? 'pay.cashConfirmedBody' : 'pay.successBody') | translate }}</p>
      <div class="actions">
        <a mat-flat-button [routerLink]="link">{{ 'pay.backToRequests' | translate }}</a>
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
export class PaySuccessPage {
  private readonly state = (history.state ?? {}) as { kind?: RequestKind; cash?: boolean };
  protected readonly cash = !!this.state.cash;
  protected readonly link = customerLink(this.state.kind ?? 'order');
}
