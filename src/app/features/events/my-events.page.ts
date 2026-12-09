import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { EventPlan } from '../../core/models';
import { AuthService } from '../../core/services/auth.service';
import { EventPlanningService, EventRole } from '../../core/services/event-planning.service';
import { daysInclusive, todayLocal } from '../../core/utils/date.utils';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { LocalDatePipe } from '../../shared/pipes/local-date.pipe';
import { MoneyPipe } from '../../shared/pipes/money.pipe';

interface Row {
  event: EventPlan;
  role: EventRole;
  daysLeft: number;
  done: number;
}

/** فعالياتي والفعاليات المشتركة معي. [الدليل: MyEventsPage] */
@Component({
  selector: 'app-my-events-page',
  imports: [
    NgTemplateOutlet,
    RouterLink,
    MatButtonModule,
    MatIconModule,
    TranslatePipe,
    MoneyPipe,
    LocalDatePipe,
    EmptyStateComponent,
  ],
  template: `
    <section class="container page">
      <header class="head">
        <h1>{{ 'events.title' | translate }}</h1>
        <a mat-flat-button routerLink="/events/new"
          ><mat-icon>add</mat-icon>{{ 'events.new' | translate }}</a
        >
      </header>

      @if (loaded()) {
        @if (upcoming().length) {
          <div class="grid">
            @for (x of upcoming(); track x.event.id) {
              <ng-container *ngTemplateOutlet="card; context: { $implicit: x }" />
            }
          </div>
        } @else {
          <app-empty-state icon="celebration" message="events.none">
            <a mat-flat-button routerLink="/events/new">{{ 'events.new' | translate }}</a>
          </app-empty-state>
        }
        @if (past().length) {
          <h2>{{ 'events.past' | translate }}</h2>
          <div class="grid">
            @for (x of past(); track x.event.id) {
              <ng-container *ngTemplateOutlet="card; context: { $implicit: x }" />
            }
          </div>
        }
      }

      <ng-template #card let-x>
        <a class="card" [routerLink]="['/events', x.event.id]">
          <div class="top">
            <span class="type">{{ 'eventType.' + x.event.type | translate }}</span>
            @if (x.role !== 'Owner') {
              <span class="role">{{ 'events.role.' + x.role | translate }}</span>
            }
          </div>
          <h3>{{ x.event.name }}</h3>
          <p class="muted">{{ x.event.date | localDate }} · {{ x.event.location }}</p>
          <p class="muted small">
            @if (x.daysLeft > 0) {
              {{ 'events.daysLeft' | translate: { n: x.daysLeft } }} ·
            } @else if (x.daysLeft === 0) {
              {{ 'events.today' | translate }} ·
            }
            {{ 'events.attendeesN' | translate: { n: x.event.attendees } }} ·
            {{ x.event.budget | money }}
          </p>
          @if (x.event.requirements.length) {
            <div
              class="progress"
              role="progressbar"
              [attr.aria-valuenow]="x.done"
              aria-valuemin="0"
              aria-valuemax="100"
            >
              <span [style.width.%]="x.done"></span>
            </div>
            <p class="muted small">{{ 'events.readyPercent' | translate: { n: x.done } }}</p>
          }
        </a>
      </ng-template>
    </section>
  `,
  styles: `
    .page {
      max-width: 1040px;
      padding-block: var(--space-8) var(--space-16);
    }
    .head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-3);
      margin-block-end: var(--space-6);
    }
    h1 {
      margin: 0;
      font-size: var(--fs-3xl);
    }
    h2 {
      margin: var(--space-8) 0 var(--space-3);
      font-size: var(--fs-lg);
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 280px), 1fr));
      gap: var(--space-4);
    }
    .card {
      display: block;
      padding: var(--space-5);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--bg);
      color: inherit;
      text-decoration: none;
      transition: border-color 0.15s;
    }
    .card:hover,
    .card:focus-visible {
      border-color: var(--primary);
    }
    .top {
      display: flex;
      justify-content: space-between;
      gap: var(--space-2);
      font-size: var(--fs-xs);
    }
    .type {
      color: var(--primary);
      font-weight: 600;
    }
    .role {
      padding: 0 var(--space-2);
      border: 1px solid var(--border);
      border-radius: 999px;
    }
    h3 {
      margin: var(--space-2) 0 var(--space-1);
      font-size: var(--fs-lg);
    }
    p {
      margin: 2px 0;
    }
    .small {
      font-size: var(--fs-sm);
    }
    .progress {
      height: 6px;
      margin-block: var(--space-3) var(--space-1);
      border-radius: 999px;
      background: var(--border);
      overflow: hidden;
    }
    .progress span {
      display: block;
      height: 100%;
      background: var(--primary);
    }
  `,
})
export class MyEventsPage implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly planning = inject(EventPlanningService);

  protected readonly rows = signal<Row[]>([]);
  protected readonly loaded = signal(false);
  private readonly today = todayLocal();

  protected readonly upcoming = computed(() => this.rows().filter((x) => x.daysLeft >= 0));
  protected readonly past = computed(() =>
    this.rows()
      .filter((x) => x.daysLeft < 0)
      .reverse(),
  );

  ngOnInit(): void {
    const user = this.auth.currentUser();
    if (!user) return;
    this.planning.visibleTo(user).subscribe({
      next: (list) => {
        this.rows.set(
          list.map(({ event, role }) => ({
            event,
            role,
            daysLeft: event.date >= this.today ? daysInclusive(this.today, event.date) - 1 : -1,
            done: event.requirements.length
              ? Math.round(
                  (event.requirements.filter((q) => q.status === 'Done').length /
                    event.requirements.length) *
                    100,
                )
              : 0,
          })),
        );
        this.loaded.set(true);
      },
      error: () => this.loaded.set(true),
    });
  }
}
