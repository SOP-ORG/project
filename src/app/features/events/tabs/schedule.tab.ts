import { Component, computed, inject } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { TranslatePipe } from '@ngx-translate/core';
import { EventPlan, EventScheduleItem } from '../../../core/models';
import { timeToMinutes } from '../../../core/utils/date.utils';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { timeRangeValidator } from '../../../shared/validators';
import { EventPlanningService } from '../../../core/services/event-planning.service';
import { EventContext } from '../event-context';
import { ScheduleApply, ScheduleGeneratorComponent } from './schedule-generator.component';

/** برنامج يوم الفعالية. [الدليل: EventScheduleTab] */
@Component({
  selector: 'app-event-schedule-tab',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    TranslatePipe,
    EmptyStateComponent,
    ScheduleGeneratorComponent,
  ],
  template: `
    @if (ctx.event(); as e) {
      @for (s of items(); track $index) {
        <article class="row">
          <span class="chip">{{ s.start }} – {{ s.end }}</span>
          <div class="info">
            <h3>{{ s.title }}</h3>
            @if (s.speaker) {
              <p class="muted small">{{ s.speaker }}</p>
            }
            @if (outside(s)) {
              <p class="small danger">{{ 'events.outsideEventHours' | translate }}</p>
            }
          </div>
          <div class="actions">
            @if (ctx.can('edit')) {
              <button
                mat-icon-button
                (click)="remove(s)"
                [disabled]="ctx.busy()"
                [attr.aria-label]="'listing.delete' | translate"
              >
                <mat-icon>delete</mat-icon>
              </button>
            }
          </div>
        </article>
      } @empty {
        <app-empty-state icon="schedule" message="events.noSchedule" />
      }

      @if (ctx.can('edit')) {
        <app-schedule-generator
          [event]="e"
          [existing]="items().length"
          [saving]="ctx.busy()"
          (apply)="applyDraft($event)"
        />
        <form class="add" [formGroup]="form" (ngSubmit)="add()" novalidate>
          <h3>{{ 'events.addScheduleItem' | translate }}</h3>
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="time">
            <mat-label>{{ 'events.from' | translate }}</mat-label>
            <input matInput type="time" formControlName="start" />
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="time">
            <mat-label>{{ 'events.to' | translate }}</mat-label>
            <input matInput type="time" formControlName="end" />
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>{{ 'events.itemTitle' | translate }}</mat-label>
            <input matInput formControlName="title" maxlength="120" />
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>{{ 'events.speaker' | translate }}</mat-label>
            <input matInput formControlName="speaker" maxlength="80" />
          </mat-form-field>
          <button mat-flat-button type="submit" [disabled]="form.invalid || ctx.busy()">
            <mat-icon>add</mat-icon>{{ 'events.add' | translate }}
          </button>
          @if (form.hasError('timeRange')) {
            <p class="error">{{ 'validation.timeRange' | translate }}</p>
          }
        </form>
      }
    }
  `,
  styleUrl: './tabs.scss',
})
export class ScheduleTab {
  protected readonly ctx = inject(EventContext);
  private readonly planning = inject(EventPlanningService);

  protected readonly items = computed(() =>
    [...(this.ctx.event()?.schedule ?? [])].sort(
      (a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end),
    ),
  );

  protected readonly form = new FormGroup(
    {
      start: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
      end: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
      title: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required, Validators.pattern(/\S/)],
      }),
      speaker: new FormControl('', { nonNullable: true }),
    },
    { validators: timeRangeValidator('start', 'end') },
  );

  /** تنبيه فقط: الفقرة خارج وقت الفعالية المحدد في بياناتها. */
  protected outside(s: EventScheduleItem): boolean {
    const e = this.ctx.event();
    if (!e?.startTime || !e.endTime) return false;
    return (
      timeToMinutes(s.start) < timeToMinutes(e.startTime) ||
      timeToMinutes(s.end) > timeToMinutes(e.endTime)
    );
  }

  protected add(): void {
    if (this.form.invalid) return;
    const v = this.form.getRawValue();
    const item: EventScheduleItem = {
      start: v.start,
      end: v.end,
      title: v.title.trim(),
      ...(v.speaker.trim() ? { speaker: v.speaker.trim() } : {}),
    };
    this.ctx
      .save('edit', (current) => ({ schedule: [...current.schedule, item] }))
      .subscribe((updated) => {
        this.form.reset({ start: v.end, end: '', title: '', speaker: '' });
        this.notify(updated);
      });
  }

  protected applyDraft(d: ScheduleApply): void {
    this.ctx
      .save('edit', (current) => ({
        schedule: d.replace ? d.items : [...current.schedule, ...d.items],
      }))
      .subscribe((updated) => this.notify(updated));
  }

  protected remove(s: EventScheduleItem): void {
    // البنود بلا معرّف: نطابق بكل الحقول ونحذف أول تطابق فقط.
    this.ctx
      .save('edit', (current) => {
        const i = current.schedule.findIndex(
          (x) =>
            x.start === s.start &&
            x.end === s.end &&
            x.title === s.title &&
            x.speaker === s.speaker,
        );
        return { schedule: i < 0 ? current.schedule : current.schedule.filter((_, j) => j !== i) };
      })
      .subscribe((updated) => this.notify(updated));
  }

  private notify(event: EventPlan): void {
    const user = this.ctx.user;
    if (user) this.planning.notifyTeam(event, user.id, 'ScheduleChanged').subscribe();
  }
}
