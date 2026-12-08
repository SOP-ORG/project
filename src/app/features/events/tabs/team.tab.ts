import { Component, computed, inject } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { TranslatePipe } from '@ngx-translate/core';
import { EventTask, EventTeamMember } from '../../../core/models';
import {
  EventPlanningService,
  newLocalId,
  normEmail,
} from '../../../core/services/event-planning.service';
import { todayLocal } from '../../../core/utils/date.utils';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { EventContext } from '../event-context';

/** المهام والفريق. المهام لـ Editor فأعلى، والفريق للمالك فقط. [الدليل: EventTeamTab + ملحق §11.1] */
@Component({
  selector: 'app-event-team-tab',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    TranslatePipe,
    EmptyStateComponent,
  ],
  template: `
    @if (ctx.event(); as e) {
      <section>
        <div class="summary">
          <h3>{{ 'events.tasks' | translate }}</h3>
          <span class="muted">{{
            'events.tasksDone' | translate: { done: doneCount(), total: e.tasks.length }
          }}</span>
        </div>

        @for (t of sortedTasks(); track t.id) {
          <article class="row" [attr.data-done]="t.done">
            <mat-checkbox
              [checked]="t.done"
              [disabled]="!ctx.can('edit') || ctx.busy()"
              (change)="toggle(t)"
              [attr.aria-label]="t.title"
            />
            <div class="info">
              <h3>{{ t.title }}</h3>
              <p class="muted small">
                {{ t.assigneeEmail || ('events.unassigned' | translate) }}
                @if (t.dueDate) {
                  · {{ 'events.due' | translate: { date: t.dueDate } }}
                  @if (!t.done && t.dueDate < today) {
                    <span class="danger">· {{ 'events.overdue' | translate }}</span>
                  }
                }
              </p>
            </div>
            @if (ctx.can('edit')) {
              <div class="actions">
                <button
                  mat-icon-button
                  (click)="removeTask(t)"
                  [disabled]="ctx.busy()"
                  [attr.aria-label]="'listing.delete' | translate"
                >
                  <mat-icon>delete</mat-icon>
                </button>
              </div>
            }
          </article>
        } @empty {
          <app-empty-state icon="task_alt" message="events.noTasks" />
        }

        @if (ctx.can('edit')) {
          <form class="add" [formGroup]="taskForm" (ngSubmit)="addTask()" novalidate>
            <h3>{{ 'events.addTask' | translate }}</h3>
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-label>{{ 'events.taskTitle' | translate }}</mat-label>
              <input matInput formControlName="title" maxlength="120" />
            </mat-form-field>
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-label>{{ 'events.assignee' | translate }}</mat-label>
              <mat-select formControlName="assigneeEmail">
                <mat-option value="">{{ 'events.unassigned' | translate }}</mat-option>
                @for (m of assignees(); track m) {
                  <mat-option [value]="m">{{ m }}</mat-option>
                }
              </mat-select>
            </mat-form-field>
            <mat-form-field appearance="outline" subscriptSizing="dynamic" class="time">
              <mat-label>{{ 'events.dueDate' | translate }}</mat-label>
              <input matInput type="date" [max]="e.date" formControlName="dueDate" />
            </mat-form-field>
            <button mat-flat-button type="submit" [disabled]="taskForm.invalid || ctx.busy()">
              <mat-icon>add</mat-icon>{{ 'events.add' | translate }}
            </button>
          </form>
        }
      </section>

      <section>
        <h3>{{ 'events.team' | translate }}</h3>
        <article class="row">
          <span class="chip">{{ 'events.role.Owner' | translate }}</span>
          <div class="info">
            <p>
              {{ ctx.role() === 'Owner' ? ctx.user?.email : ('events.ownerLabel' | translate) }}
            </p>
          </div>
          <div class="actions"></div>
        </article>
        @for (m of e.team; track m.email) {
          <article class="row">
            <span class="chip">{{ 'events.role.' + m.role | translate }}</span>
            <div class="info">
              <p>{{ m.email }}</p>
            </div>
            <div class="actions">
              @if (ctx.can('manage')) {
                <mat-form-field appearance="outline" subscriptSizing="dynamic">
                  <mat-select
                    [value]="m.role"
                    (selectionChange)="setRole(m, $event.value)"
                    [attr.aria-label]="'events.roleLabel' | translate"
                  >
                    <mat-option value="Editor">{{ 'events.role.Editor' | translate }}</mat-option>
                    <mat-option value="Viewer">{{ 'events.role.Viewer' | translate }}</mat-option>
                  </mat-select>
                </mat-form-field>
                <button
                  mat-icon-button
                  (click)="removeMember(m)"
                  [disabled]="ctx.busy()"
                  [attr.aria-label]="'events.removeMember' | translate"
                >
                  <mat-icon>person_remove</mat-icon>
                </button>
              }
            </div>
          </article>
        }

        @if (ctx.can('manage')) {
          <form class="add" [formGroup]="inviteForm" (ngSubmit)="invite()" novalidate>
            <h3>{{ 'events.invite' | translate }}</h3>
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-label>{{ 'auth.email' | translate }}</mat-label>
              <input matInput type="email" formControlName="email" autocomplete="off" />
            </mat-form-field>
            <mat-form-field appearance="outline" subscriptSizing="dynamic" class="time">
              <mat-label>{{ 'events.roleLabel' | translate }}</mat-label>
              <mat-select formControlName="role">
                <mat-option value="Editor">{{ 'events.role.Editor' | translate }}</mat-option>
                <mat-option value="Viewer">{{ 'events.role.Viewer' | translate }}</mat-option>
              </mat-select>
            </mat-form-field>
            <button mat-flat-button type="submit" [disabled]="inviteForm.invalid || ctx.busy()">
              <mat-icon>person_add</mat-icon>{{ 'events.inviteSend' | translate }}
            </button>
            <p class="muted small">{{ 'events.inviteHint' | translate }}</p>
          </form>
        }
      </section>
    }
  `,
  styleUrl: './tabs.scss',
})
export class TeamTab {
  protected readonly ctx = inject(EventContext);
  private readonly planning = inject(EventPlanningService);

  protected readonly today = todayLocal();

  protected readonly sortedTasks = computed(() =>
    // غير المنجزة أولاً، ثم الأقرب موعداً.
    [...(this.ctx.event()?.tasks ?? [])].sort(
      (a, b) =>
        Number(a.done) - Number(b.done) || (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999'),
    ),
  );
  protected readonly doneCount = computed(
    () => (this.ctx.event()?.tasks ?? []).filter((t) => t.done).length,
  );
  protected readonly assignees = computed(() => {
    const e = this.ctx.event();
    const emails = (e?.team ?? []).map((m) => m.email);
    const own = this.ctx.role() === 'Owner' ? this.ctx.user?.email : undefined;
    return [...new Set([own, ...emails].filter((x): x is string => !!x))];
  });

  protected readonly taskForm = new FormGroup({
    title: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern(/\S/)],
    }),
    assigneeEmail: new FormControl('', { nonNullable: true }),
    dueDate: new FormControl('', { nonNullable: true }),
  });

  protected readonly inviteForm = new FormGroup({
    email: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.email],
    }),
    role: new FormControl<EventTeamMember['role']>('Editor', { nonNullable: true }),
  });

  protected addTask(): void {
    if (this.taskForm.invalid) return;
    const v = this.taskForm.getRawValue();
    const task: EventTask = {
      id: newLocalId('t'),
      title: v.title.trim(),
      done: false,
      ...(v.assigneeEmail ? { assigneeEmail: v.assigneeEmail } : {}),
      ...(v.dueDate ? { dueDate: v.dueDate } : {}),
    };
    this.ctx
      .save('edit', (current) => ({ tasks: [...current.tasks, task] }))
      .subscribe(() => this.taskForm.reset({ title: '', assigneeEmail: '', dueDate: '' }));
  }

  protected toggle(t: EventTask): void {
    this.ctx
      .save('edit', (current) => ({
        tasks: current.tasks.map((x) => (x.id === t.id ? { ...x, done: !t.done } : x)),
      }))
      .subscribe();
  }

  protected removeTask(t: EventTask): void {
    this.ctx
      .save('edit', (current) => ({ tasks: current.tasks.filter((x) => x.id !== t.id) }))
      .subscribe();
  }

  protected invite(): void {
    const e = this.ctx.event();
    const user = this.ctx.user;
    if (!e || !user || this.inviteForm.invalid) return;
    const { email, role } = this.inviteForm.getRawValue();
    this.ctx.run(this.planning.invite(e, user, email, role), 'events.invited', () =>
      this.inviteForm.reset({ email: '', role: 'Editor' }),
    );
  }

  protected setRole(m: EventTeamMember, role: EventTeamMember['role']): void {
    if (m.role === role) return;
    this.ctx
      .save(
        'manage',
        (current) => ({
          team: current.team.map((x) =>
            normEmail(x.email) === normEmail(m.email) ? { ...x, role } : x,
          ),
        }),
        'events.roleChanged',
      )
      .subscribe();
  }

  protected removeMember(m: EventTeamMember): void {
    this.ctx
      .save('manage', (current) => ({
        team: current.team.filter((x) => normEmail(x.email) !== normEmail(m.email)),
      }))
      .subscribe();
  }
}
