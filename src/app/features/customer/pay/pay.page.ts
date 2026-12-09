import { Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatRadioModule } from '@angular/material/radio';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { Booking, Order, PaymentMethod, Rental, RequestKind } from '../../../core/models';
import {
  BaseApiService,
  BookingsApiService,
  OrdersApiService,
  ProductsApiService,
  RentalsApiService,
} from '../../../core/services/api';
import { AuthService } from '../../../core/services/auth.service';
import { PaymentService } from '../../../core/services/payment.service';
import { RequestFlowService } from '../../../core/services/request-flow.service';
import { customerLink, flowErrorKey, AnyRequest } from '../../../core/utils/request.utils';
import { isPaymentOverdue } from '../../../core/utils/status.utils';
import { sumMoney } from '../../../core/utils/money.utils';
import { ContractComponent } from '../../../shared/components/contract/contract.component';
import {
  CostBreakdownComponent,
  CostRow,
} from '../../../shared/components/cost-breakdown/cost-breakdown.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { PaymentCountdownComponent } from '../../../shared/components/payment-countdown/payment-countdown.component';
import { PayPalButtonComponent } from '../../../shared/components/paypal-button/paypal-button.component';
import {
  PayPalCheckoutService,
  PaymentPurpose,
} from '../../../core/services/paypal-checkout.service';

/**
 * الدفع الوهمي بعد الموافقة. [الدليل: صفحة 32 + ملحق §6]
 * يعيد قراءة الطلب، ويرفض الدفع إن انتهت المهلة حتى لو لم تتغير الحالة المخزّنة.
 * التأجير: العميل يوقّع العقد أولاً، وزر الدفع معطّل حتى يوقّع. [ملحق §7.1]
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
    ContractComponent,
    PayPalButtonComponent,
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
          @if (purpose() === 'initial' && !recoveryOnly()) {
            <app-payment-countdown [deadline]="r.paymentDeadline!" />
          }
          @if (members().length > 1) {
            <p class="muted note">{{ 'packages.payAll' | translate: { n: members().length } }}</p>
          }
          <app-cost-breakdown [rows]="rows()" [total]="total()" />
        </div>

        @if (rental(); as x) {
          @if (purpose() === 'initial' && !recoveryOnly()) {
            <div class="panel">
              <app-contract
                [rental]="x"
                [title]="itemName()"
                [canSign]="true"
                [busy]="signing()"
                (sign)="signContract($event)"
              />
            </div>
          }
        }

        <div class="panel">
          <h2>{{ 'pay.method' | translate }}</h2>
          <mat-radio-group
            class="methods"
            [(ngModel)]="method"
            [disabled]="paying() || recoveryOnly()"
          >
            @for (m of methods(); track m) {
              <mat-radio-button [value]="m">{{ 'pay.' + m | translate }}</mat-radio-button>
            }
          </mat-radio-group>
          @if (method() === 'CashOnDelivery') {
            <p class="muted note">{{ 'pay.cashNote' | translate }}</p>
          } @else if (method() !== 'PayPal') {
            <p class="muted note">{{ 'pay.fakeNote' | translate }}</p>
          }
          @if (needsSignature()) {
            <p class="danger note">{{ 'contract.signFirst' | translate }}</p>
          }
          @if (method() === 'PayPal') {
            @if (!needsSignature()) {
              <app-paypal-button
                [kind]="kind()"
                [requestId]="id()"
                [purpose]="purpose()"
                (working)="paying.set($event)"
                (completed)="paypalCompleted()"
              />
            }
          } @else {
            <button
              mat-flat-button
              class="full"
              [disabled]="paying() || needsSignature()"
              (click)="pay()"
            >
              @if (paying()) {
                <mat-spinner diameter="20" />
              } @else {
                <mat-icon>lock</mat-icon>
              }
              {{ 'pay.confirm' | translate }}
            </button>
          }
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
      margin-block-end: var(--space-4);
    }
    .methods {
      display: grid;
      gap: var(--space-2);
    }
    .full {
      margin-block-start: var(--space-3);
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
  private readonly productsApi = inject(ProductsApiService);
  private readonly flow = inject(RequestFlowService);
  private readonly paypal = inject(PayPalCheckoutService);

  readonly kind = input.required<RequestKind>();
  readonly id = input.required<string>();
  readonly purpose = input<PaymentPurpose, string | undefined>('initial', {
    transform: (value) => (value ?? 'initial') as PaymentPurpose,
  });
  protected readonly recoveryOnly = signal(false);

  protected readonly request = signal<AnyRequest | null>(null);
  protected readonly problem = signal<string | null>(null);
  protected readonly paying = signal(false);
  protected readonly method = signal<PaymentMethod>('PayPal');
  protected readonly methods = computed(() =>
    this.purpose() === 'due'
      ? (['Card', 'Wallet', 'PayPal'] as PaymentMethod[])
      : this.payments.methodsFor(this.kind()),
  );
  protected readonly backLink = computed(() => customerLink(this.kind()));
  protected readonly signing = signal(false);
  protected readonly itemName = signal('');
  protected readonly rental = computed(() =>
    this.kind() === 'rental' ? (this.request() as Rental | null) : null,
  );
  protected readonly needsSignature = computed(
    () =>
      this.purpose() === 'initial' &&
      !this.recoveryOnly() &&
      !!this.rental() &&
      !this.rental()!.contract?.customerSignature,
  );

  /** كل طلبات الباقة تُدفع في صفحة واحدة، والطلب العادي وحده. [ملحق §9] */
  protected readonly members = signal<AnyRequest[]>([]);
  private readonly all = computed(() =>
    this.members().length ? this.members() : this.request() ? [this.request()!] : [],
  );
  protected readonly total = computed(() =>
    this.purpose() === 'due'
      ? ((this.request() as Rental | null)?.amountDue ?? 0)
      : sumMoney(this.all().map((r) => r.totalCost)),
  );

  protected readonly rows = computed<CostRow[]>(() => {
    const list = this.all();
    if (!list.length) return [];
    if (this.purpose() === 'due')
      return [{ label: 'rentalFlow.payDueTitle', amount: this.total() }];
    const sum = (f: (r: AnyRequest) => number) => sumMoney(list.map(f));
    switch (this.kind()) {
      case 'order':
        return [
          { label: 'cost.items', amount: sum((o) => o.totalCost - (o as Order).deliveryFee) },
          { label: 'cost.delivery', amount: sum((o) => (o as Order).deliveryFee) },
        ];
      case 'rental':
        return [
          { label: 'cost.rentalOnly', amount: sum((x) => (x as Rental).rentalCost) },
          { label: 'cost.deposit', amount: sum((x) => (x as Rental).deposit) },
          { label: 'cost.delivery', amount: sum((x) => (x as Rental).deliveryFee) },
        ];
      default:
        return [{ label: 'cost.booking', amount: sum((b) => (b as Booking).totalCost) }];
    }
  });

  ngOnInit(): void {
    if (
      !['order', 'rental', 'booking'].includes(this.kind()) ||
      !['initial', 'due'].includes(this.purpose()) ||
      (this.purpose() === 'due' && this.kind() !== 'rental')
    ) {
      this.problem.set('pay.notFound');
      return;
    }
    this.api()
      .getById(this.id())
      .subscribe({
        next: async (r) => {
          if (r.customerId !== this.auth.currentUser()?.id) {
            this.problem.set('pay.notFound');
            return;
          }
          // Recover a collected payment even if the request changed status before a failed side effect.
          try {
            if ((await this.paypal.config()).configured) {
              const q = await this.paypal.quote(this.kind(), this.id(), this.purpose());
              this.recoveryOnly.set(!!q.recoveryOrderId);
            }
          } catch {
            /* The PayPal component provides its own connection/error message. */
          }
          const due = this.purpose() === 'due';
          if (
            !this.recoveryOnly() &&
            (due
              ? r.status !== 'Returned' || !(r as Rental).amountDue || !!(r as Rental).duePaidAt
              : r.status !== 'AwaitingPayment')
          )
            this.problem.set('pay.notAwaiting');
          else if (!this.recoveryOnly() && !due && isPaymentOverdue(r))
            this.problem.set('errors.flow.PAYMENT_EXPIRED');
          else {
            this.request.set(r);
            if (r.bundleId && !due) {
              this.api()
                .getAll({ bundleId: r.bundleId })
                .subscribe({ next: (list) => this.members.set(list), error: () => undefined });
            }
            if (this.kind() === 'rental') {
              this.productsApi
                .getById((r as Rental).productId)
                .subscribe({ next: (p) => this.itemName.set(p.name), error: () => undefined });
            }
          }
        },
        error: () => this.problem.set('pay.notFound'),
      });
  }

  protected pay(): void {
    if (this.method() === 'PayPal' || this.recoveryOnly()) return;
    this.paying.set(true);
    const payment =
      this.purpose() === 'due'
        ? this.payments.payDue(this.id(), this.method())
        : this.payments.pay(this.kind(), this.id(), this.method());
    payment.subscribe({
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

  protected paypalCompleted(): void {
    void this.router.navigateByUrl('/pay/success', { state: { kind: this.kind(), cash: false } });
  }

  protected signContract(signature: string): void {
    this.signing.set(true);
    this.flow.signContract(this.id(), signature).subscribe({
      next: (r) => {
        this.request.set(r);
        this.signing.set(false);
      },
      error: (err: unknown) => {
        this.signing.set(false);
        this.problem.set(flowErrorKey(err));
      },
    });
  }

  private api(): BaseApiService<AnyRequest> {
    const apis = { order: this.ordersApi, rental: this.rentalsApi, booking: this.bookingsApi };
    return apis[this.kind()] as unknown as BaseApiService<AnyRequest>;
  }
}
