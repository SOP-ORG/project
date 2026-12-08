import { Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatRadioModule } from '@angular/material/radio';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { Booking, Order, PaymentMethod, Rental, RequestKind } from '../../../core/models';
import { BaseApiService, BookingsApiService, OrdersApiService, RentalsApiService } from '../../../core/services/api';
import { AuthService } from '../../../core/services/auth.service';
import { PaymentService } from '../../../core/services/payment.service';
import { customerLink, flowErrorKey, AnyRequest } from '../../../core/utils/request.utils';
import { isPaymentOverdue } from '../../../core/utils/status.utils';
import { CostBreakdownComponent, CostRow } from '../../../shared/components/cost-breakdown/cost-breakdown.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { PaymentCountdownComponent } from '../../../shared/components/payment-countdown/payment-countdown.component';

/**
 * الدفع الوهمي بعد الموافقة. [الدليل: صفحة 32 + ملحق §6]
 * يعيد قراءة الطلب، ويرفض الدفع إن انتهت المهلة حتى لو لم تتغير الحالة المخزّنة.
 * توقيع العقد قبل دفع التأجير: المرحلة 3 (ContractComponent).
 */
@Component({
  selector: 'app-pay-page',
  imports: [
    FormsModule,
    RouterLink,
    MatButtonModule,
    MatIconModule,
    MatRadioModule,
    MatProgressSpinnerModule,
    TranslatePipe,
    CostBreakdownComponent,
    EmptyStateComponent,
    PaymentCountdownComponent,
  ],
  template: `
    <section class="container page narrow">
      <h1>{{ 'pay.title' | translate }}</h1>

      @if (problem(); as p) {
        <app-empty-state icon="credit_card_off" [message]="p">
          <a mat-stroked-button [routerLink]="backLink()">{{ 'pay.backToRequests' | translate }}</a>
        </app-empty-state>
      } @else if (request(); as r) {
        <div class="panel">
          <h2>#{{ r.id }}</h2>
          <app-payment-countdown [deadline]="r.paymentDeadline!" />
          <app-cost-breakdown [rows]="rows()" [total]="r.totalCost" />
        </div>

        <div class="panel">
          <h2>{{ 'pay.method' | translate }}</h2>
          <mat-radio-group class="methods" [(ngModel)]="method">
            @for (m of methods(); track m) {
              <mat-radio-button [value]="m">{{ 'pay.' + m | translate }}</mat-radio-button>
            }
          </mat-radio-group>
          @if (method() === 'CashOnDelivery') {
            <p class="muted note">{{ 'pay.cashNote' | translate }}</p>
          } @else {
            <p class="muted note">{{ 'pay.fakeNote' | translate }}</p>
          }
          <button mat-flat-button class="full" [disabled]="paying()" (click)="pay()">
            @if (paying()) {
              <mat-spinner diameter="20" />
            } @else {
              <mat-icon>lock</mat-icon>
            }
            {{ 'pay.confirm' | translate }}
          </button>
        </div>
      }
    </section>
  `,
  styleUrl: '../customer.scss',
  styles: `
    .narrow {
      max-width: 560px;
    }
    .panel {
      margin-block-end: 16px;
    }
    .methods {
      display: grid;
      gap: 8px;
    }
    .full {
      margin-block-start: 12px;
    }
  `,
})
export class PayPage implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly payments = inject(PaymentService);
  private readonly router = inject(Router);
  private readonly ordersApi = inject(OrdersApiService);
  private readonly rentalsApi = inject(RentalsApiService);
  private readonly bookingsApi = inject(BookingsApiService);

  readonly kind = input.required<RequestKind>();
  readonly id = input.required<string>();

  protected readonly request = signal<AnyRequest | null>(null);
  protected readonly problem = signal<string | null>(null);
  protected readonly paying = signal(false);
  protected readonly method = signal<PaymentMethod>('Card');
  protected readonly methods = computed(() => this.payments.methodsFor(this.kind()));
  protected readonly backLink = computed(() => customerLink(this.kind()));

  protected readonly rows = computed<CostRow[]>(() => {
    const r = this.request();
    if (!r) return [];
    switch (this.kind()) {
      case 'order': {
        const o = r as Order;
        return [
          { label: 'cost.items', amount: o.totalCost - o.deliveryFee },
          { label: 'cost.delivery', amount: o.deliveryFee },
        ];
      }
      case 'rental': {
        const x = r as Rental;
        return [
          { label: 'cost.rentalOnly', amount: x.rentalCost },
          { label: 'cost.deposit', amount: x.deposit },
          { label: 'cost.delivery', amount: x.deliveryFee },
        ];
      }
      default:
        return [{ label: 'cost.booking', amount: (r as Booking).totalCost }];
    }
  });

  ngOnInit(): void {
    if (!['order', 'rental', 'booking'].includes(this.kind())) {
      this.problem.set('pay.notFound');
      return;
    }
    this.api()
      .getById(this.id())
      .subscribe({
        next: (r) => {
          if (r.customerId !== this.auth.currentUser()?.id) this.problem.set('pay.notFound');
          else if (r.status !== 'AwaitingPayment') this.problem.set('pay.notAwaiting');
          else if (isPaymentOverdue(r)) this.problem.set('errors.flow.PAYMENT_EXPIRED');
          else this.request.set(r);
        },
        error: () => this.problem.set('pay.notFound'),
      });
  }

  protected pay(): void {
    this.paying.set(true);
    this.payments.pay(this.kind(), this.id(), this.method()).subscribe({
      next: () =>
        void this.router.navigateByUrl('/pay/success', {
          state: { kind: this.kind(), cash: this.method() === 'CashOnDelivery' },
        }),
      error: (err: unknown) => {
        this.paying.set(false);
        this.problem.set(flowErrorKey(err));
      },
    });
  }

  private api(): BaseApiService<AnyRequest> {
    const apis = { order: this.ordersApi, rental: this.rentalsApi, booking: this.bookingsApi };
    return apis[this.kind()] as unknown as BaseApiService<AnyRequest>;
  }
}
