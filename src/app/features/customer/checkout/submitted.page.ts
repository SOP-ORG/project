import { Component } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { SubmittedState } from './checkout.page';

/** تأكيد إرسال الطلبات. [الدليل: 13 + 33] */
@Component({
  selector: 'app-submitted-page',
  imports: [RouterLink, MatButtonModule, MatIconModule, TranslatePipe],
  template: `
    <section class="container page done">
      <mat-icon class="icon">task_alt</mat-icon>
      <h1>{{ 'checkout.submittedTitle' | translate }}</h1>
      <p>{{ 'checkout.submittedBody' | translate }}</p>
      <div class="actions">
        @for (id of state.orderIds; track id; let i = $index) {
          <a mat-flat-button color="primary" [routerLink]="['/pay', 'order', id]">
            {{ 'pay.payNow' | translate }}{{ state.orderIds.length > 1 ? ' (' + (i + 1) + ')' : '' }}
          </a>
        }
        @if (state.orders) {
          <a mat-flat-button routerLink="/me/orders">{{
            'checkout.viewOrders' | translate: { n: state.orders }
          }}</a>
        }
        @if (state.rentals) {
          <a mat-flat-button routerLink="/me/rentals">{{
            'checkout.viewRentals' | translate: { n: state.rentals }
          }}</a>
        }
        <a mat-stroked-button routerLink="/products">{{
          'checkout.continueShopping' | translate
        }}</a>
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
export class SubmittedPage {
  /** الـ Router يحفظ state في history، فيبقى بعد تحديث الصفحة. */
  protected readonly state: SubmittedState & { orderIds: string[] } = {
    orders: Number((history.state as Partial<SubmittedState>)?.orders ?? 0),
    rentals: Number((history.state as Partial<SubmittedState>)?.rentals ?? 0),
    orderIds: (((history.state as Partial<SubmittedState>)?.orderIds as unknown[]) ?? []).filter(
      (x): x is string => typeof x === 'string',
    ),
  };
}
