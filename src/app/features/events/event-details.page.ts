import { Component, computed, inject, input, OnInit } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatTabsModule } from '@angular/material/tabs';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { EventPlanningService } from '../../core/services/event-planning.service';
import { ToastService } from '../../core/services/toast.service';
import { daysInclusive, todayLocal } from '../../core/utils/date.utils';
import { flowErrorKey } from '../../core/utils/request.utils';
import { openConfirmDialog } from '../../shared/components/confirm-dialog/confirm-dialog.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { LocalDatePipe } from '../../shared/pipes/local-date.pipe';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { EventContext } from './event-context';

/** لوحة الفعالية بتبويباتها. [الدليل: EventDetailsPage] */
@Component({
  selector: 'app-event-details-page',
  imports: [
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
    MatButtonModule,
    MatIconModule,
    MatTabsModule,
    TranslatePipe,
    MoneyPipe,
    LocalDatePipe,
    EmptyStateComponent,
  ],
  providers: [EventContext],
  template: `
    <section class="container page">
      @if (ctx.problem(); as p) {
        <app-empty-state icon="event_busy" [message]="p">
          <a mat-stroked-button routerLink="/events">{{ 'events.title' | translate }}</a>
        </app-empty-state>
      } @else if (ctx.event(); as e) {
        <a class="back muted" routerLink="/events"
          ><mat-icon inline>arrow_back</mat-icon>{{ 'events.title' | translate }}</a
        >
        <header class="hero">
          <div>
            <p class="type">
              {{ 'eventType.' + e.type | translate }}
              @if (ctx.role() !== 'Owner') {
                · {{ 'events.role.' + ctx.role() | translate }}
              }
            </p>
            <h1>{{ e.name }}</h1>
            <p class="muted">
              {{ e.date | localDate }}
              @if (e.startTime) {
                · <span dir="ltr">{{ e.startTime }}{{ e.endTime ? ' – ' + e.endTime : '' }}</span>
              }
              · {{ e.location }} · {{ 'events.attendeesN' | translate: { n: e.attendees } }}
            </p>
          </div>
          <div class="side">
            <p class="count">
              @if (daysLeft() > 0) {
                <strong>{{ daysLeft() }}</strong> {{ 'events.daysLeftShort' | translate }}
              } @else if (daysLeft() === 0) {
                <strong>{{ 'events.today' | translate }}</strong>
              } @else {
                {{ 'events.ended' | translate }}
              }
            </p>
            @if (ctx.budget(); as b) {
              <p class="muted small">{{ b.committed | money }} / {{ b.budget | money }}</p>
            }
            @if (ctx.can('manage')) {
              <div class="actions">
                <a mat-stroked-button routerLink="/ai/analyzer" [queryParams]="{ event: e.id }"
                  ><mat-icon>insights</mat-icon>{{ 'ai.entry.analyzeEvent' | translate }}</a
                >
                <a mat-stroked-button [routerLink]="['/events', e.id, 'edit']"
                  ><mat-icon>edit</mat-icon>{{ 'listing.edit' | translate }}</a
                >
                <button mat-button class="danger" (click)="remove()">
                  {{ 'listing.delete' | translate }}
                </button>
              </div>
            }
          </div>
        </header>

        <nav mat-tab-nav-bar [tabPanel]="panel" [attr.aria-label]="e.name">
          @for (t of tabs; track t.path) {
            <a
              mat-tab-link
              [routerLink]="t.path"
              routerLinkActive
              #rla="routerLinkActive"
              [active]="rla.isActive"
            >
              <mat-icon>{{ t.icon }}</mat-icon>{{ 'events.tab.' + t.path | translate }}
            </a>
          }
        </nav>
        <mat-tab-nav-panel #panel>
          <div class="tab">
            <router-outlet />
          </div>
        </mat-tab-nav-panel>
      }
    </section>
  `,
  styles: `
    .page {
      max-width: 1040px;
      padding-block: var(--space-6) var(--space-16);
    }
    .back {
      display: inline-flex;
      align-items: center;
      gap: var(--space-1);
      margin-block-end: var(--space-3);
    }
    .hero {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      gap: var(--space-4);
      margin-block-end: var(--space-4);
    }
    .type {
      margin: 0;
      color: var(--primary);
      font-size: var(--fs-sm);
      font-weight: 600;
    }
    h1 {
      margin: var(--space-1) 0;
      font-size: var(--fs-3xl);
    }
    p {
      margin: 0;
    }
    .side {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: var(--space-2);
    }
    .count strong {
      font-size: var(--fs-3xl);
    }
    .small {
      font-size: var(--fs-sm);
    }
    .actions {
      display: flex;
      gap: var(--space-2);
    }
    .danger {
      color: var(--danger);
    }
    a[mat-tab-link] mat-icon {
      margin-inline-end: 6px;
    }
    .tab {
      padding-block: var(--space-6);
    }
    @media (max-width: 600px) {
      .side {
        align-items: flex-start;
      }
    }
  `,
})
export class EventDetailsPage implements OnInit {
  protected readonly ctx = inject(EventContext);
  private readonly planning = inject(EventPlanningService);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  readonly id = input.required<string>();

  protected readonly tabs = [
    { path: 'requirements', icon: 'checklist' },
    { path: 'team', icon: 'groups' },
    { path: 'schedule', icon: 'schedule' },
    { path: 'chat', icon: 'forum' },
    { path: 'budget', icon: 'account_balance_wallet' },
    { path: 'report', icon: 'insights' },
  ];

  protected readonly daysLeft = computed(() => {
    const e = this.ctx.event();
    const today = todayLocal();
    if (!e) return 0;
    return e.date >= today ? daysInclusive(today, e.date) - 1 : -1;
  });

  ngOnInit(): void {
    this.ctx.load(this.id());
  }

  protected remove(): void {
    const e = this.ctx.event();
    const user = this.ctx.user;
    if (!e || !user) return;
    openConfirmDialog(this.dialog, {
      title: 'events.deleteTitle',
      message: 'events.deleteMessage',
      confirmText: 'listing.delete',
      danger: true,
    }).subscribe((ok) => {
      if (!ok) return;
      this.planning.remove(e, user).subscribe({
        next: () => {
          this.toast.success('listing.deleted');
          void this.router.navigateByUrl('/events');
        },
        error: (err: unknown) => this.toast.error(flowErrorKey(err)),
      });
    });
  }
}
