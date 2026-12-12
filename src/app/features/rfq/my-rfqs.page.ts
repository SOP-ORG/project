import { Component, computed, effect, inject, OnInit, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { Rfq } from '../../core/models';
import { AuthService } from '../../core/services/auth.service';
import { RfqService } from '../../core/services/rfq.service';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { KitPagerComponent } from '../../shared/admin-kit/kit-pager.component';
import { LocalDatePipe } from '../../shared/pipes/local-date.pipe';
import { MoneyPipe } from '../../shared/pipes/money.pipe';

/** طلبات عروض الأسعار الخاصة بي. [الدليل: MyRfqsPage] */
@Component({
  selector: 'app-my-rfqs-page',
  imports: [
    RouterLink,
    MatButtonModule,
    MatIconModule,
    TranslatePipe,
    LocalDatePipe,
    MoneyPipe,
    EmptyStateComponent,
    KitPagerComponent,
  ],
  template: `
    <section class="container page">
      <header class="head">
        <h1>{{ 'rfq.myTitle' | translate }}</h1>
        <a mat-flat-button routerLink="/me/rfqs/new"
          ><mat-icon>add</mat-icon>{{ 'rfq.new' | translate }}</a
        >
      </header>
      <p class="muted">{{ 'rfq.intro' | translate }}</p>

      @if (loading()) {
        <p class="muted">{{ 'common.loading' | translate }}</p>
      } @else {
        <div class="list">
          @for (r of paged(); track r.id) {
            <a class="card" [routerLink]="['/me/rfqs', r.id]">
              <div class="top">
                <h3>{{ r.title }}</h3>
                <span class="status" [attr.data-s]="r.status">{{
                  'rfq.status.' + r.status | translate
                }}</span>
              </div>
              <div class="meta">
                <span>{{ 'rfq.eventDate' | translate }}: {{ r.eventDate | localDate }}</span>
                <span>{{ 'rfq.deadline' | translate }}: {{ r.deadline | localDate }}</span>
                @if (r.budget) {
                  <span>{{ 'rfq.budget' | translate }}: {{ r.budget | money }}</span>
                }
                <span>{{ 'rfq.quotesN' | translate: { n: r.quotes.length } }}</span>
              </div>
            </a>
          } @empty {
            <app-empty-state icon="request_quote" message="rfq.none">
              <a mat-flat-button routerLink="/me/rfqs/new">{{ 'rfq.new' | translate }}</a>
            </app-empty-state>
          }
        </div>
        <app-kit-pager [total]="rfqs().length" [pageSize]="pageSize" [(page)]="page" />
      }
    </section>
  `,
  styleUrl: './rfq.scss',
})
export class MyRfqsPage implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly rfqService = inject(RfqService);

  protected readonly rfqs = signal<Rfq[]>([]);
  protected readonly loading = signal(true);
  protected readonly pageSize = 6;
  protected readonly page = signal(1);
  protected readonly paged = computed(() => {
    const start = (this.page() - 1) * this.pageSize;
    return this.rfqs().slice(start, start + this.pageSize);
  });

  constructor() {
    effect(() => {
      this.rfqs();
      this.page.set(1);
    });
  }

  ngOnInit(): void {
    const user = this.auth.currentUser();
    if (!user) return;
    this.rfqService.mine(user.id).subscribe({
      next: (list) => {
        this.rfqs.set(list);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }
}
