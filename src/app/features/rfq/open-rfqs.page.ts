import { Component, computed, effect, inject, OnInit, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { Quote, Rfq } from '../../core/models';
import { AuthService } from '../../core/services/auth.service';
import { chatLink } from '../../core/services/chat.service';
import { isQuoteValid, RfqService, rfqThreadId } from '../../core/services/rfq.service';
import { ToastService } from '../../core/services/toast.service';
import { todayLocal } from '../../core/utils/date.utils';
import { flowErrorKey, ownerLink } from '../../core/utils/request.utils';
import { openConfirmDialog } from '../../shared/components/confirm-dialog/confirm-dialog.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { KitPagerComponent } from '../../shared/admin-kit/kit-pager.component';
import { LocalDatePipe } from '../../shared/pipes/local-date.pipe';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { futureDateValidator } from '../../shared/validators';
import { openConvertDialog } from './rfq-convert-dialog.component';

type View = 'open' | 'mine';

/** طلبات عروض الأسعار للشركة والمزوّد: تقديم العرض، والتحويل بعد الفوز. [الدليل: OpenRfqsPage + ملحق §10] */
@Component({
  selector: 'app-open-rfqs-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatButtonToggleModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    TranslatePipe,
    LocalDatePipe,
    MoneyPipe,
    EmptyStateComponent,
    KitPagerComponent,
  ],
  template: `
    <section class="page owner-rfqs">
      <header class="head">
        <h1>{{ 'rfq.businessTitle' | translate }}</h1>
        <mat-button-toggle-group
          [value]="view()"
          (change)="view.set($event.value)"
          [attr.aria-label]="'rfq.businessTitle' | translate"
        >
          <mat-button-toggle value="open">{{
            'rfq.viewOpen' | translate: { n: openCount() }
          }}</mat-button-toggle>
          <mat-button-toggle value="mine">{{
            'rfq.viewMine' | translate: { n: mineCount() }
          }}</mat-button-toggle>
        </mat-button-toggle-group>
      </header>
      @if (!approved) {
        <p class="note">{{ 'errors.flow.NOT_APPROVED' | translate }}</p>
      }

      @if (loading()) {
        <p class="muted">{{ 'common.loading' | translate }}</p>
      } @else {
        <div class="list">
          @for (r of paged(); track r.id) {
            @let q = myQuote(r);
            <article class="card" [class.focus]="r.id === focusId">
              <div class="top">
                <h3><bdi>{{ r.title }}</bdi></h3>
                <span class="status" [attr.data-s]="r.status">{{
                  'rfq.status.' + r.status | translate
                }}</span>
              </div>
              <dl class="request-facts">
                <div><dt>{{ 'rfq.eventDate' | translate }}</dt><dd>{{ r.eventDate | localDate }}</dd></div>
                <div><dt>{{ 'rfq.deadline' | translate }}</dt><dd>{{ r.deadline | localDate }}</dd></div>
                @if (r.budget) {
                  <div><dt>{{ 'rfq.budget' | translate }}</dt><dd>{{ r.budget | money }}</dd></div>
                }
                <div><dt>{{ 'rfq.quoteCount' | translate }}</dt><dd>{{ r.quotes.length }}</dd></div>
              </dl>
              <div class="request-description">
                <span>{{ 'listing.description' | translate }}</span>
                <p class="description" dir="auto">{{ r.description }}</p>
              </div>

              @if (q) {
                <div class="quote" [class.won]="q.status === 'Accepted'">
                  <div class="top">
                    <strong
                      >{{ 'rfq.myQuote' | translate }}:
                      <span class="price">{{ q.price | money }}</span></strong
                    >
                    <span class="status" [attr.data-s]="q.status">{{
                      'rfq.quoteStatus.' + q.status | translate
                    }}</span>
                  </div>
                  <p class="description small">{{ q.details }}</p>
                  <p class="muted small">
                    {{ 'rfq.validUntil' | translate: { date: (q.validUntil | localDate) } }}
                  </p>
                  @if (q.status === 'Accepted') {
                    @if (q.linkedId && q.linkedType) {
                      <p class="small">
                        {{ 'rfq.converted' | translate }}
                        <a [routerLink]="ownerLink(q)">{{ 'rfq.viewRequest' | translate }}</a>
                      </p>
                    } @else {
                      <p class="small">{{ 'rfq.wonHint' | translate }}</p>
                      <div class="actions">
                        <button mat-flat-button (click)="convert(r, q)" [disabled]="busy()">
                          <mat-icon>receipt_long</mat-icon>{{ 'rfq.convert' | translate }}
                        </button>
                        <button mat-button (click)="withdraw(r)" [disabled]="busy()">
                          {{ 'rfq.withdraw' | translate }}
                        </button>
                      </div>
                    }
                  }
                </div>
              }

              <div class="actions">
                @if (r.status === 'Open' && approved) {
                  <button mat-stroked-button (click)="startQuote(r, q)">
                    <mat-icon>{{ q ? 'edit' : 'request_quote' }}</mat-icon>{{
                      (q ? 'rfq.editQuote' : 'rfq.sendQuote') | translate
                    }}
                  </button>
                }
                <a mat-button [routerLink]="chat(r)"
                  ><mat-icon>chat</mat-icon>{{ 'rfq.chatCustomer' | translate }}</a
                >
              </div>

              @if (editing() === r.id) {
                <form [formGroup]="form" (ngSubmit)="submitQuote(r)" novalidate>
                  <mat-form-field appearance="outline">
                    <mat-label>{{ 'rfq.price' | translate }}</mat-label>
                    <input matInput type="number" min="1" step="0.01" formControlName="price" />
                    <span matTextSuffix>JOD</span>
                    @if (form.controls.price.invalid) {
                      <mat-error>{{ 'validation.positivePrice' | translate }}</mat-error>
                    }
                  </mat-form-field>
                  <mat-form-field appearance="outline">
                    <mat-label>{{ 'rfq.validUntilLabel' | translate }}</mat-label>
                    <input matInput type="date" [min]="today" formControlName="validUntil" />
                    @if (form.controls.validUntil.hasError('futureDate')) {
                      <mat-error>{{
                        'validation.futureDate'
                          | translate: form.controls.validUntil.getError('futureDate')
                      }}</mat-error>
                    } @else if (form.controls.validUntil.invalid) {
                      <mat-error>{{ 'validation.required' | translate }}</mat-error>
                    }
                  </mat-form-field>
                  <mat-form-field appearance="outline" class="wide">
                    <mat-label>{{ 'rfq.details' | translate }}</mat-label>
                    <textarea
                      matInput
                      rows="4"
                      formControlName="details"
                      maxlength="2000"
                    ></textarea>
                    <mat-hint>{{ 'rfq.detailsHint' | translate }}</mat-hint>
                    @if (form.controls.details.invalid) {
                      <mat-error>{{ 'validation.minLength' | translate: { n: 10 } }}</mat-error>
                    }
                  </mat-form-field>
                  <div class="actions wide">
                    <button mat-flat-button type="submit" [disabled]="form.invalid || busy()">
                      {{ 'rfq.submitQuote' | translate }}
                    </button>
                    <button mat-button type="button" (click)="editing.set(null)">
                      {{ 'common.cancel' | translate }}
                    </button>
                  </div>
                </form>
              }
            </article>
          } @empty {
            <app-empty-state
              icon="request_quote"
              [message]="view() === 'open' ? 'rfq.noneOpen' : 'rfq.noneMine'"
            />
          }
        </div>
        <app-kit-pager [total]="shown().length" [pageSize]="pageSize" [(page)]="page" />
      }
    </section>
  `,
  styleUrl: './rfq.scss',
})
export class OpenRfqsPage implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly rfqService = inject(RfqService);
  private readonly toast = inject(ToastService);
  private readonly dialog = inject(MatDialog);
  private readonly route = inject(ActivatedRoute);

  protected readonly today = todayLocal();
  protected readonly user = this.auth.currentUser();
  protected readonly approved = this.user?.status === 'Approved';
  /** الرابط من إشعار القبول أو الرفض يفتح الطلب المعني. */
  protected readonly focusId = this.route.snapshot.queryParamMap.get('rfq');

  protected readonly rfqs = signal<Rfq[]>([]);
  protected readonly loading = signal(true);
  protected readonly busy = signal(false);
  protected readonly editing = signal<string | null>(null);
  protected readonly view = signal<View>('open');
  protected readonly pageSize = 6;
  protected readonly page = signal(1);

  protected readonly openCount = computed(
    () => this.rfqs().filter((r) => r.status === 'Open').length,
  );
  protected readonly mineCount = computed(() => this.rfqs().filter((r) => this.myQuote(r)).length);
  protected readonly shown = computed(() =>
    this.view() === 'open'
      ? this.rfqs().filter((r) => r.status === 'Open')
      : this.rfqs().filter((r) => this.myQuote(r)),
  );
  protected readonly paged = computed(() => {
    const start = (this.page() - 1) * this.pageSize;
    return this.shown().slice(start, start + this.pageSize);
  });

  protected readonly form = new FormGroup({
    price: new FormControl<number | null>(null, {
      validators: [Validators.required, Validators.min(0.01)],
    }),
    validUntil: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, futureDateValidator(0)],
    }),
    details: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(10)],
    }),
  });

  ngOnInit(): void {
    this.load();
  }

  constructor() {
    effect(() => {
      this.shown();
      this.page.set(1);
    });
  }

  private load(): void {
    if (!this.user) return;
    this.rfqService.forBusiness(this.user).subscribe({
      next: (list) => {
        this.rfqs.set(list);
        this.loading.set(false);
        const focused = this.focusId ? list.find((r) => r.id === this.focusId) : undefined;
        if (focused && focused.status !== 'Open') this.view.set('mine');
      },
      error: () => this.loading.set(false),
    });
  }

  protected myQuote(r: Rfq): Quote | undefined {
    return r.quotes.find((q) => q.businessId === this.user?.id);
  }

  protected chat(r: Rfq): string {
    return chatLink('rfq', rfqThreadId(r.id, this.user?.id ?? ''));
  }

  protected ownerLink(q: Quote): string {
    return q.linkedType ? ownerLink(q.linkedType) : '/';
  }

  protected startQuote(r: Rfq, q: Quote | undefined): void {
    this.editing.set(r.id);
    this.form.reset({
      price: q?.price ?? null,
      // عرض قديم انتهت صلاحيته يُعرض فارغاً ليختار تاريخاً جديداً.
      validUntil: q && isQuoteValid(q, this.today) ? q.validUntil : '',
      details: q?.details ?? '',
    });
  }

  protected submitQuote(r: Rfq): void {
    if (this.form.invalid || !this.user) return;
    const v = this.form.getRawValue();
    this.busy.set(true);
    this.rfqService
      .submitQuote(r.id, this.user, {
        price: Number(v.price),
        details: v.details,
        validUntil: v.validUntil,
      })
      .subscribe({
        next: (updated) => {
          this.replace(updated);
          this.editing.set(null);
          this.busy.set(false);
          this.toast.success('rfq.quoteSent');
        },
        error: (err: unknown) => this.fail(err),
      });
  }

  protected convert(r: Rfq, q: Quote): void {
    const user = this.user;
    if (!user) return;
    openConvertDialog(this.dialog, { rfq: r, quote: q, user }).subscribe((spec) => {
      if (!spec) return;
      this.busy.set(true);
      this.rfqService.convert(r.id, user, spec).subscribe({
        next: () => {
          this.busy.set(false);
          this.toast.success('rfq.convertedToast');
          this.load();
        },
        error: (err: unknown) => this.fail(err),
      });
    });
  }

  protected withdraw(r: Rfq): void {
    const user = this.user;
    if (!user) return;
    openConfirmDialog(this.dialog, {
      title: 'rfq.withdrawTitle',
      message: 'rfq.withdrawMessage',
      confirmText: 'rfq.withdraw',
      danger: true,
    }).subscribe((ok) => {
      if (!ok) return;
      this.busy.set(true);
      this.rfqService.withdraw(r.id, user).subscribe({
        next: (updated) => {
          this.replace(updated);
          this.busy.set(false);
          this.toast.success('rfq.withdrawn');
        },
        error: (err: unknown) => this.fail(err),
      });
    });
  }

  private replace(updated: Rfq): void {
    this.rfqs.update((list) => list.map((x) => (x.id === updated.id ? updated : x)));
  }

  private fail(err: unknown): void {
    this.busy.set(false);
    this.toast.error(flowErrorKey(err));
    this.load();
  }
}
