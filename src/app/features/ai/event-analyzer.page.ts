import { Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { Subscription, switchMap } from 'rxjs';
import { EventPlan } from '../../core/models';
import { aiErrorKey } from '../../core/services/ai.service';
import { AiFeaturesService, EventAnalysis } from '../../core/services/ai-features.service';
import { AuthService } from '../../core/services/auth.service';
import {
  EventBudget,
  eventBudget,
  EventPlanningService,
} from '../../core/services/event-planning.service';
import { eventMetrics, EventMetrics } from '../../core/utils/ai-tools.utils';
import { MoneyPipe } from '../../shared/pipes/money.pipe';

/**
 * محلل الفعالية (الميزة 8): أرقام الفعالية (الأيام المتبقية، الميزانية، المهام، الاحتياجات)
 * يحسبها الكود، والنموذج يقيّم الجدوى ويقترح خطوات واستدامة. للقراءة فقط. [الدليل: /ai/analyzer]
 */
@Component({
  selector: 'app-event-analyzer-page',
  imports: [
    FormsModule,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatProgressSpinnerModule,
    MatSelectModule,
    TranslatePipe,
    MoneyPipe,
  ],
  template: `
    <section class="container page">
      <a class="back" routerLink="/ai"
        ><mat-icon class="flip">arrow_forward</mat-icon> {{ 'ai.hub.title' | translate }}</a
      >
      <h1>{{ 'ai.tools.analyzer.title' | translate }}</h1>
      <p class="muted">{{ 'ai.analyzer.intro' | translate }}</p>

      @if (loaded() && !events().length) {
        <p class="muted">{{ 'ai.analyzer.noEvents' | translate }}</p>
        <a mat-stroked-button routerLink="/events">{{ 'ai.analyzer.toEvents' | translate }}</a>
      } @else {
        <div class="controls">
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="grow">
            <mat-label>{{ 'ai.analyzer.event' | translate }}</mat-label>
            <mat-select [ngModel]="eventId()" (ngModelChange)="select($event)">
              @for (e of events(); track e.id) {
                <mat-option [value]="e.id">{{ e.name }} · {{ e.date }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
          @if (busy()) {
            <span class="busy">
              <mat-spinner diameter="20" />{{ 'ai.thinking' | translate }}
              <button mat-button (click)="cancel()">{{ 'ai.cancel' | translate }}</button>
            </span>
          } @else {
            <button mat-flat-button [disabled]="!selected()" (click)="analyze()">
              <mat-icon>insights</mat-icon>{{ 'ai.analyzer.go' | translate }}
            </button>
          }
        </div>
      }
      @if (error()) {
        <p class="error">{{ error()! | translate }}</p>
      }

      @if (metrics(); as m) {
        <div class="grid2">
          <div class="panel">
            <h3>{{ 'ai.analyzer.facts' | translate }}</h3>
            <ul>
              <li>{{ 'ai.analyzer.daysLeft' | translate: { n: m.daysLeft } }}</li>
              <li>{{ 'ai.analyzer.perGuest' | translate }}: {{ m.budgetPerGuest | money }}</li>
              <li>
                {{ 'ai.analyzer.tasks' | translate: { done: m.tasksDone, total: m.tasksTotal } }}
              </li>
              <li>
                {{
                  'ai.analyzer.requirements'
                    | translate: { done: m.requirementsMet, total: m.requirementsTotal }
                }}
              </li>
              @if (budget(); as b) {
                <li>
                  {{ 'events.remaining' | translate }}: {{ b.remaining | money }} ({{
                    b.usedPercent
                  }}%)
                </li>
              }
            </ul>
          </div>
          @if (result(); as r) {
            <div class="panel">
              <h3>
                {{ 'ai.analyzer.feasibility' | translate }}
                <span class="badge" [class]="r.feasibility">{{
                  'ai.analyzer.level.' + r.feasibility | translate
                }}</span>
              </h3>
              <p>{{ r.summary }}</p>
            </div>
          }
        </div>
      }
      @if (result(); as r) {
        <div class="grid2">
          @for (s of sections; track s) {
            @if (r[s].length) {
              <div class="panel">
                <h3>{{ 'ai.analyzer.' + s | translate }}</h3>
                <ul>
                  @for (x of r[s]; track $index) {
                    <li>{{ x }}</li>
                  }
                </ul>
              </div>
            }
          }
        </div>
        <a mat-stroked-button [routerLink]="['/events', eventId()]">{{
          'ai.analyzer.openEvent' | translate
        }}</a>
      }
    </section>
  `,
  styleUrl: './ai-tool.scss',
})
export class EventAnalyzerPage implements OnInit {
  private readonly ai = inject(AiFeaturesService);
  private readonly auth = inject(AuthService);
  private readonly planning = inject(EventPlanningService);

  /** ?event= لفتح فعالية محددة. */
  readonly event = input<string>();

  protected readonly sections = ['risks', 'suggestions', 'sustainability'] as const;
  protected readonly events = signal<EventPlan[]>([]);
  protected readonly loaded = signal(false);
  protected readonly eventId = signal<string | null>(null);
  protected readonly budget = signal<EventBudget | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly result = signal<EventAnalysis | null>(null);
  private running?: Subscription;

  protected readonly selected = computed(
    () => this.events().find((e) => e.id === this.eventId()) ?? null,
  );
  protected readonly metrics = computed<EventMetrics | null>(() => {
    const e = this.selected();
    return e ? eventMetrics(e) : null;
  });

  ngOnInit(): void {
    const user = this.auth.currentUser();
    if (!user) return;
    this.planning.visibleTo(user).subscribe((list) => {
      const events = list.map((x) => x.event).sort((a, b) => a.date.localeCompare(b.date));
      this.events.set(events);
      this.loaded.set(true);
      const wanted = this.event();
      if (wanted && events.some((e) => e.id === wanted)) this.select(wanted);
    });
  }

  protected select(id: string): void {
    this.eventId.set(id);
    this.result.set(null);
    this.error.set(null);
    this.budget.set(null);
  }

  protected analyze(): void {
    const e = this.selected();
    const m = this.metrics();
    if (!e || !m) return;
    this.busy.set(true);
    this.error.set(null);
    this.running = this.planning
      .requestsOf(e)
      .pipe(
        switchMap((requests) => {
          const b = eventBudget(e.budget, requests);
          this.budget.set(b);
          const facts = [
            `Event type: ${e.type}. Guests: ${e.attendees}. Location: ${e.location}.`,
            e.description ? `Description: ${e.description.slice(0, 500)}` : '',
            `Days left until the event: ${m.daysLeft}.`,
            `Budget: ${b.budget}. Committed: ${b.committed}. Pending: ${b.pending}. Remaining: ${b.remaining} (${b.usedPercent}% used).`,
            `Budget per guest: ${m.budgetPerGuest}.`,
            `Tasks done: ${m.tasksDone} of ${m.tasksTotal}.`,
            `Requirements covered: ${m.requirementsMet} of ${m.requirementsTotal}.`,
            `Uncovered requirements: ${
              e.requirements
                .filter((r) => r.status === 'Needed')
                .map((r) => r.title)
                .join(', ') || 'none'
            }.`,
            `Bookings/orders linked: ${requests.length}.`,
          ].join('\n');
          return this.ai.eventAnalysis(facts);
        }),
      )
      .subscribe({
        next: (r) => this.result.set(r),
        error: (err: unknown) => {
          this.busy.set(false);
          this.error.set(aiErrorKey(err));
        },
        complete: () => this.busy.set(false),
      });
  }

  protected cancel(): void {
    this.running?.unsubscribe();
    this.busy.set(false);
  }
}
