import { Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { Quote, Rfq } from '../../core/models';
import { AuthService } from '../../core/services/auth.service';
import { chatLink } from '../../core/services/chat.service';
import { isQuoteValid, RfqService, rfqThreadId } from '../../core/services/rfq.service';
import { ToastService } from '../../core/services/toast.service';
import { todayLocal } from '../../core/utils/date.utils';
import { customerLink, flowErrorKey } from '../../core/utils/request.utils';
import { openConfirmDialog } from '../../shared/components/confirm-dialog/confirm-dialog.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { LocalDatePipe } from '../../shared/pipes/local-date.pipe';
import { MoneyPipe } from '../../shared/pipes/money.pipe';

/** تفاصيل الطلب ومقارنة العروض والقبول. [الدليل: RfqDetailsPage + ملحق §10] */
@Component({
  selector: 'app-rfq-details-page',
  imports: [
    RouterLink,
    MatButtonModule,
    MatIconModule,
    TranslatePipe,
    LocalDatePipe,
    MoneyPipe,
    EmptyStateComponent,
  ],
  template: `
    <section class="container page">
      <a class="back muted" routerLink="/me/rfqs"
        ><mat-icon inline>arrow_back</mat-icon>{{ 'rfq.myTitle' | translate }}</a
      >

      @if (problem()) {
        <app-empty-state icon="search_off" [message]="problem()!" />
      } @else if (rfq(); as r) {
        <header class="head">
          <h1>{{ r.title }}</h1>
          <span class="status" [attr.data-s]="r.status">{{
            'rfq.status.' + r.status | translate
          }}</span>
        </header>
        <div class="meta">
          <span>{{ 'rfq.eventDate' | translate }}: {{ r.eventDate | localDate }}</span>
          <span>{{ 'rfq.deadline' | translate }}: {{ r.deadline | localDate }}</span>
          @if (r.budget) {
            <span>{{ 'rfq.budget' | translate }}: {{ r.budget | money }}</span>
          }
          @if (r.eventId) {
            <a [routerLink]="['/events', r.eventId]">{{ 'rfq.openEvent' | translate }}</a>
          }
        </div>
        <p class="description">{{ r.description }}</p>

        <p class="note">{{ 'rfq.statusHint.' + r.status | translate }}</p>

        <h2>{{ 'rfq.quotesTitle' | translate: { n: r.quotes.length } }}</h2>
        <div class="list">
          @for (q of sorted(); track q.id) {
            <article
              class="quote"
              [class.best]="q.id === cheapestId()"
              [class.won]="q.status === 'Accepted'"
            >
              <div class="top">
                <h3>{{ q.businessName }}</h3>
                <span
                  class="status"
                  [attr.data-s]="expired(q) && q.status === 'Submitted' ? 'Expired' : q.status"
                >
                  {{
                    (expired(q) && q.status === 'Submitted'
                      ? 'rfq.quoteExpired'
                      : 'rfq.quoteStatus.' + q.status
                    ) | translate
                  }}
                </span>
              </div>
              <div class="top">
                <span class="price">{{ q.price | money }}</span>
                @if (q.id === cheapestId()) {
                  <span class="tag">{{ 'rfq.cheapest' | translate }}</span>
                }
              </div>
              @if (r.budget && q.price > r.budget) {
                <p class="warn">
                  {{ 'rfq.overBudgetBy' | translate: { amount: (q.price - r.budget | money) } }}
                </p>
              }
              <p class="description">{{ q.details }}</p>
              <p class="muted small">
                {{ 'rfq.validUntil' | translate: { date: (q.validUntil | localDate) } }}
              </p>
              <div class="actions">
                <a mat-stroked-button [routerLink]="chat(r, q)"
                  ><mat-icon>chat</mat-icon>{{ 'rfq.chat' | translate }}</a
                >
                @if (canAccept(r, q)) {
                  <button mat-flat-button (click)="accept(r, q)" [disabled]="busy()">
                    <mat-icon>check</mat-icon>{{ 'rfq.accept' | translate }}
                  </button>
                }
                @if (q.linkedType && q.linkedId) {
                  <a mat-button [routerLink]="linkOf(q)">{{ 'rfq.viewRequest' | translate }}</a>
                }
                <a mat-button routerLink="/ai/contract" [queryParams]="{ rfq: r.id, quote: q.id }"
                  ><mat-icon>fact_check</mat-icon>{{ 'ai.entry.analyzeQuote' | translate }}</a
                >
              </div>
              @if (q.status === 'Accepted' && !q.linkedId) {
                <p class="muted small">{{ 'rfq.waitingConversion' | translate }}</p>
              }
            </article>
          } @empty {
            <p class="muted">{{ 'rfq.noQuotes' | translate }}</p>
          }
        </div>
      } @else {
        <p class="muted">{{ 'common.loading' | translate }}</p>
      }
    </section>
  `,
  styleUrl: './rfq.scss',
})
export class RfqDetailsPage implements OnInit {
  readonly id = input.required<string>();

  private readonly auth = inject(AuthService);
  private readonly rfqService = inject(RfqService);
  private readonly toast = inject(ToastService);
  private readonly dialog = inject(MatDialog);

  protected readonly rfq = signal<Rfq | null>(null);
  protected readonly problem = signal<string | null>(null);
  protected readonly busy = signal(false);
  private readonly today = todayLocal();

  protected readonly sorted = computed(() =>
    [...(this.rfq()?.quotes ?? [])].sort((a, b) => a.price - b.price),
  );
  /** أرخص عرض ما زال قابلاً للقبول. */
  protected readonly cheapestId = computed(() => {
    const r = this.rfq();
    if (!r || r.status === 'Awarded') return null;
    return this.sorted().find((q) => q.status === 'Submitted' && !this.expired(q))?.id ?? null;
  });

  ngOnInit(): void {
    const user = this.auth.currentUser();
    this.rfqService.getById(this.id()).subscribe({
      next: (r) => (r.customerId === user?.id ? this.rfq.set(r) : this.problem.set('rfq.notFound')),
      error: () => this.problem.set('rfq.notFound'),
    });
  }

  protected expired(q: Quote): boolean {
    return !isQuoteValid(q, this.today);
  }

  protected canAccept(r: Rfq, q: Quote): boolean {
    return r.status !== 'Awarded' && q.status === 'Submitted' && !this.expired(q);
  }

  protected chat(r: Rfq, q: Quote): string {
    return chatLink('rfq', rfqThreadId(r.id, q.businessId));
  }

  protected linkOf(q: Quote): string {
    return q.linkedType ? customerLink(q.linkedType) : '/';
  }

  protected accept(r: Rfq, q: Quote): void {
    const user = this.auth.currentUser();
    if (!user) return;
    openConfirmDialog(this.dialog, {
      title: 'rfq.acceptTitle',
      message: 'rfq.acceptMessage',
      params: { business: q.businessName },
      confirmText: 'rfq.accept',
    }).subscribe((ok) => {
      if (!ok) return;
      this.busy.set(true);
      this.rfqService.accept(r.id, user, q.id).subscribe({
        next: (updated) => {
          this.rfq.set(updated);
          this.busy.set(false);
          this.toast.success('rfq.accepted');
        },
        error: (err: unknown) => {
          this.busy.set(false);
          this.toast.error(flowErrorKey(err));
          // ربما تغيّر شيء (عرض عُدّل أو قُبل آخر): نعيد القراءة.
          this.rfqService.getById(r.id).subscribe((fresh) => this.rfq.set(fresh));
        },
      });
    });
  }
}
