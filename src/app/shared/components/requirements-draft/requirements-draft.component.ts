import { Component, DestroyRef, OnInit, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { finalize } from 'rxjs';
import { EventPlan } from '../../../core/models';
import { AuthService } from '../../../core/services/auth.service';
import {
  canDo,
  EventPlanningService,
  newLocalId,
} from '../../../core/services/event-planning.service';
import { appendRequirements, RequirementDraft } from '../../../core/utils/ai-requirements.utils';
import { flowErrorKey } from '../../../core/utils/request.utils';

@Component({
  selector: 'app-requirements-draft',
  imports: [
    FormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatSelectModule,
    RouterLink,
    TranslatePipe,
  ],
  template: `<section class="draft">
    <h3>{{ 'ai.requirementsDraft.title' | translate }}</h3>
    <p>{{ 'ai.requirementsDraft.hint' | translate }}</p>
    @if (events().length) {
      <mat-form-field appearance="outline"
        ><mat-label>{{ 'ai.analyzer.event' | translate }}</mat-label
        ><mat-select
          [(ngModel)]="target"
          [ngModelOptions]="{ standalone: true }"
          [disabled]="saving()"
        >
          @for (e of events(); track e.id) {
            <mat-option [value]="e.id">{{ e.name }}</mat-option>
          }
        </mat-select></mat-form-field
      >
      <p>{{ 'ai.requirementsDraft.count' | translate: { n: draft().length } }}</p>
      <button
        mat-flat-button
        type="button"
        [disabled]="!target || !draft().length || saving()"
        (click)="save()"
      >
        {{ 'ai.requirementsDraft.add' | translate }}
      </button>
    } @else {
      <p>{{ 'ai.requirementsDraft.noEvents' | translate }}</p>
      <a mat-button routerLink="/events">{{ 'ai.requirementsDraft.events' | translate }}</a>
    }
    @if (saved(); as id) {
      <p role="status">{{ 'ai.requirementsDraft.saved' | translate: { n: added() } }}</p>
      <a mat-button [routerLink]="['/events', id, 'requirements']">{{
        'ai.requirementsDraft.open' | translate
      }}</a>
    }
    @if (error()) {
      <p role="alert">{{ error()! | translate }}</p>
    }
  </section>`,
  styles: `
    .draft {
      padding: var(--space-4);
      background: var(--surface-subtle);
      border-radius: var(--radius);
      margin-block: var(--space-3);
    }
    mat-form-field {
      width: min(100%, 320px);
      display: block;
    }
  `,
})
export class RequirementsDraftComponent implements OnInit {
  private readonly planning = inject(EventPlanningService);
  private readonly auth = inject(AuthService);
  private readonly destroy = inject(DestroyRef);
  readonly draft = input.required<RequirementDraft[]>();
  readonly eventId = input<string>();
  protected readonly events = signal<EventPlan[]>([]);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly saved = signal<string | null>(null);
  protected readonly added = signal(0);
  protected target = '';
  ngOnInit(): void {
    const user = this.auth.currentUser();
    if (!user) return;
    this.planning
      .visibleTo(user)
      .pipe(takeUntilDestroyed(this.destroy))
      .subscribe({
        next: (list) => {
          this.events.set(list.filter((x) => canDo(x.role, 'edit')).map((x) => x.event));
          if (this.events().some((x) => x.id === this.eventId())) this.target = this.eventId()!;
        },
        error: (e) => this.error.set(flowErrorKey(e)),
      });
  }
  protected save(): void {
    const user = this.auth.currentUser(),
      id = this.target,
      draft = [...this.draft()];
    if (!user || !id || !draft.length || this.saving()) return;
    this.saving.set(true);
    this.error.set(null);
    this.saved.set(null);
    let count = 0;
    this.planning
      .mutate(id, user, 'edit', (current) => {
        const requirements = appendRequirements(current.requirements, draft, () =>
          newLocalId('req'),
        );
        count = requirements.length - current.requirements.length;
        return { requirements };
      })
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: () => {
          this.added.set(count);
          this.saved.set(id);
        },
        error: (e) => this.error.set(flowErrorKey(e)),
      });
  }
}
