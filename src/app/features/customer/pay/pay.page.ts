import {
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatRadioModule } from '@angular/material/radio';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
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
import {
  EmbeddedCheckout,
  PaymentPurpose,
  StripeCheckoutService,
  StripeQuote,
  stripeErrorKey,
} from '../../../core/services/stripe-checkout.service';

/**
 * الدفع الوهمي بعد الموافقة. [الدليل: صفحة 32 + ملحق §6]
 * يعيد قراءة الطلب، ويرفض الدفع إن انتهت المهلة حتى لو لم تتغير الحالة المخزّنة.
 * التأجير: العميل يوقّع العقد أولاً، وزر الدفع معطّل حتى يوقّع. [ملحق §7.1]
 */
import { ShoppingCoachService } from '../../../core/services/shopping-coach.service';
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
            [disabled]="paying() || embedded() || recoveryOnly()"
          >
            @for (m of methods(); track m) {
              <mat-radio-button [value]="m">{{ 'pay.' + m | translate }}</mat-radio-button>
            }
          </mat-radio-group>
          @if (method() === 'CashOnDelivery') {
            <p class="muted note">{{ 'pay.cashNote' | translate }}</p>
          } @else if (method() !== 'Stripe') {
            <p class="muted note">{{ 'pay.fakeNote' | translate }}</p>
          }
          @if (needsSignature()) {
            <p class="danger note">{{ 'contract.signFirst' | translate }}</p>
          }
          @if (cancelled()) {
            <p class="muted note" role="status">{{ 'pay.stripeCancelled' | translate }}</p>
          }
          @if (paymentError(); as key) {
            <p class="danger note" role="alert">{{ key | translate }}</p>
          }
          @if (method() === 'Stripe') {
            <p class="muted note">{{ 'pay.stripeSandbox' | translate }}</p>
            @if (!stripeReady()) {
              <p class="muted note">{{ 'pay.stripeNotConfigured' | translate }}</p>
            }
            @if (stripeQuote(); as q) {
              <p class="muted note">
                {{
                  'pay.stripeAmount'
                    | translate: { jod: q.amountJod, usd: q.amountUsd, rate: q.usdRate }
                }}
              </p>
            }
            <div #stripeMount></div>
          }
          @if (embedded()) {
            <button mat-stroked-button type="button" class="full" (click)="closeCheckout()">
              {{ 'common.cancel' | translate }}
            </button>
          } @else {
            <button
              mat-flat-button
              class="full"
              [disabled]="
                paying() ||
                needsSignature() ||
                (method() === 'Stripe' && (!stripeReady() || !stripeQuote()))
              "
              (click)="pay()"
            >
              @if (paying()) {
                <mat-spinner diameter="20" />
              } @else {
                <mat-icon>lock</mat-icon>
              }
              {{
                (method() === 'Stripe'
                  ? recoveryOnly()
                    ? 'pay.stripeRetry'
                    : 'pay.stripeOpen'
                  : 'pay.confirm'
                ) | translate
              }}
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
  private readonly stripe = inject(StripeCheckoutService);
  private readonly serverManaged = this.stripe.managed || this.stripe.primaryEnabled;
  private readonly destroyRef = inject(DestroyRef);
  private readonly stripeMount = viewChild<ElementRef<HTMLElement>>('stripeMount');
  private publishableKey = '';
  private checkout: EmbeddedCheckout | undefined;
  protected readonly embedded = signal(false);
  private readonly route = inject(ActivatedRoute);

  readonly kind = input.required<RequestKind>();
  readonly id = input.required<string>();
  readonly purpose = input<PaymentPurpose, string | undefined>('initial', {
    transform: (value) => (value ?? 'initial') as PaymentPurpose,
  });
  protected readonly recoveryOnly = signal(false);
  protected readonly stripeReady = signal(false);
  protected readonly stripeQuote = signal<StripeQuote | null>(null);
  protected readonly paymentError = signal<string | null>(null);
  protected readonly cancelled = signal(
    this.route.snapshot.queryParamMap.get('stripe_cancelled') === '1',
  );

  protected readonly request = signal<AnyRequest | null>(null);
  protected readonly problem = signal<string | null>(null);
  protected readonly paying = signal(false);
  protected readonly method = signal<PaymentMethod>('Stripe');
  protected readonly methods = computed(() =>
    this.purpose() === 'due'
      ? (['Card', 'Wallet', 'Stripe'] as PaymentMethod[])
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

  private readonly coach = inject(ShoppingCoachService);

  ngOnInit(): void {
    this.destroyRef.onDestroy(() => this.checkout?.destroy());
    // توقف طويل عند الدفع: نوضح الرسوم والمهلة والخطوات المتبقية.
    this.coach.watchIdle(this.destroyRef, () => {
      const r = this.request();
      if (!r || this.paying() || this.problem()) return null;
      return {
        stage: 'pay',
        rows: this.rows(),
        total: this.total(),
        deadline: r.paymentDeadline,
        needsSignature: this.needsSignature(),
        missing: [],
      };
    });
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
          const due = this.purpose() === 'due';
          const awaiting = due
            ? r.status === 'Returned' && !!(r as Rental).amountDue && !(r as Rental).duePaidAt
            : r.status === 'AwaitingPayment';
          const overdue = !due && isPaymentOverdue(r);
          this.request.set(r);
          if (this.serverManaged) {
            await this.loadStripeQuote();
            this.recoveryOnly.set(!!this.stripeQuote()?.sessionId && (!awaiting || overdue));
          }
          if (!this.recoveryOnly() && !awaiting) this.problem.set('pay.notAwaiting');
          else if (!this.recoveryOnly() && overdue) this.problem.set('errors.flow.PAYMENT_EXPIRED');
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

  protected async pay(): Promise<void> {
    if (this.paying() || this.needsSignature()) return;
    const method = this.method();
    if (method === 'Stripe' && (!this.stripeReady() || !this.stripeQuote())) return;
    this.paying.set(true);
    this.paymentError.set(null);
    this.cancelled.set(false);
    if (this.serverManaged) {
      try {
        if (method === 'Stripe') {
          const saved = this.recoveryOnly() ? this.stripeQuote()?.sessionId : undefined;
          const checkout = saved
            ? { sessionId: saved }
            : await this.stripe.create(this.kind(), this.id(), this.purpose());
          if (checkout.clientSecret) {
            const container = this.stripeMount()?.nativeElement;
            if (!container) throw new Error('STRIPE_UNAVAILABLE');
            const instance = await this.stripe.embed(
              this.publishableKey,
              checkout.clientSecret,
              () => {
                if (this.destroyRef.destroyed) return;
                this.destroyCheckout();
                void this.router.navigate(['/pay/success'], {
                  queryParams: { session_id: checkout.sessionId },
                });
              },
            );
            if (this.destroyRef.destroyed) {
              instance.destroy();
              return;
            }
            this.checkout = instance;
            this.embedded.set(true);
            try {
              instance.mount(container);
            } catch (error) {
              this.destroyCheckout();
              throw error;
            }
            return;
          }
          await this.router.navigate(['/pay/success'], {
            queryParams: { session_id: checkout.sessionId },
          });
        } else {
          const outcome = await this.stripe.settle(this.kind(), this.id(), this.purpose(), method);
          if (outcome.state !== 'paid') throw new Error('PAYMENT_PENDING');
          await this.router.navigateByUrl('/pay/success', {
            state: { kind: this.kind(), cash: method === 'CashOnDelivery' },
          });
        }
      } catch (err) {
        this.paymentError.set(stripeErrorKey(err));
      } finally {
        this.paying.set(false);
      }
      return;
    }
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

  private async loadStripeQuote(): Promise<void> {
    try {
      const { configured, publishableKey } = await this.stripe.config();
      this.publishableKey = publishableKey ?? '';
      this.stripeReady.set(configured);
      if (configured && !this.needsSignature()) {
        this.stripeQuote.set(await this.stripe.quote(this.kind(), this.id(), this.purpose()));
      }
    } catch (error) {
      this.paymentError.set(stripeErrorKey(error));
    }
  }

  protected closeCheckout(): void {
    this.destroyCheckout();
    this.cancelled.set(true);
  }

  private destroyCheckout(): void {
    const checkout = this.checkout;
    this.checkout = undefined;
    this.embedded.set(false);
    checkout?.destroy();
  }

  protected signContract(signature: string): void {
    this.signing.set(true);
    this.flow.signContract(this.id(), signature).subscribe({
      next: (r) => {
        this.request.set(r);
        this.signing.set(false);
        if (this.serverManaged) void this.loadStripeQuote();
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
