import { Component, computed, inject, input, output, signal } from '@angular/core';
import { VoiceFillDirective } from '../../../shared/components/voice-fill/voice-fill.directive';
import { VoiceFillComponent } from '../../../shared/components/voice-fill/voice-fill.component';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { TranslatePipe } from '@ngx-translate/core';
import { Subscription } from 'rxjs';
import { EventPlan, EventScheduleItem } from '../../../core/models';
import { aiErrorKey } from '../../../core/services/ai.service';
import { AiFeaturesService } from '../../../core/services/ai-features.service';
import { parseSpeakers, scheduleProblem } from '../../../core/utils/ai-schedule.utils';
import { timeRangeValidator } from '../../../shared/validators';

export interface ScheduleApply {
  items: EventScheduleItem[];
  replace: boolean;
}

/**
 * مولّد الجدول الزمني (الميزة 13): من وقت البداية والنهاية وعدد الجلسات والاستراحات
 * والمتحدثين يقترح برنامجاً. لا يحفظ شيئاً حتى يضغط المستخدم «إضافة» أو «استبدال».
 */
@Component({
  selector: 'app-schedule-generator',
  imports: [VoiceFillDirective, VoiceFillComponent, 
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
    TranslatePipe,
  ],
  template: `
    @if (!opened()) {
      <button mat-stroked-button type="button" class="open" (click)="open()">
        <mat-icon>auto_awesome</mat-icon>{{ 'events.aiSchedule.open' | translate }}
      </button>
    } @else {
      <section class="gen" aria-labelledby="gen-title">
        <header>
          <mat-icon aria-hidden="true">auto_awesome</mat-icon>
          <h3 id="gen-title">{{ 'events.aiSchedule.title' | translate }}</h3>
        </header>
        <p class="muted small">{{ 'events.aiSchedule.intro' | translate }}</p>

        <form appVoiceFill [formGroup]="form" (ngSubmit)="generate()" novalidate>
          <app-voice-fill />
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="num">
            <mat-label>{{ 'events.from' | translate }}</mat-label>
            <input matInput type="time" formControlName="start" />
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="num">
            <mat-label>{{ 'events.to' | translate }}</mat-label>
            <input matInput type="time" formControlName="end" />
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="num">
            <mat-label>{{ 'events.aiSchedule.sessions' | translate }}</mat-label>
            <input matInput type="number" min="1" max="20" formControlName="sessions" />
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="num">
            <mat-label>{{ 'events.aiSchedule.breaks' | translate }}</mat-label>
            <input matInput type="number" min="0" max="6" formControlName="breaks" />
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="wide">
            <mat-label>{{ 'events.aiSchedule.speakers' | translate }}</mat-label>
            <textarea matInput rows="2" formControlName="speakers" maxlength="400"></textarea>
            <mat-hint>{{ 'events.aiSchedule.speakersHint' | translate }}</mat-hint>
          </mat-form-field>

          <div class="actions wide">
            @if (busy()) {
              <mat-spinner diameter="18" />
              <span class="muted">{{ 'ai.thinking' | translate }}</span>
              <button mat-button type="button" (click)="cancel()">
                {{ 'ai.cancel' | translate }}
              </button>
            } @else {
              <button mat-flat-button type="submit" [disabled]="form.invalid || !!problem()">
                <mat-icon>auto_awesome</mat-icon>
                {{
                  (draft() ? 'events.aiSchedule.regenerate' : 'events.aiSchedule.generate')
                    | translate
                }}
              </button>
              <button mat-button type="button" (click)="close()">
                {{ 'events.aiSchedule.close' | translate }}
              </button>
            }
          </div>
          @if (form.hasError('timeRange')) {
            <p class="error wide">{{ 'validation.timeRange' | translate }}</p>
          } @else if (problem(); as p) {
            <p class="error wide">
              {{
                (p === 'breaks' ? 'events.aiSchedule.tooManyBreaks' : 'events.aiSchedule.tooShort')
                  | translate
              }}
            </p>
          }
        </form>

        @if (error()) {
          <p class="error" role="alert">{{ error()! | translate }}</p>
        }

        @if (draft(); as items) {
          <div class="preview">
            <h4>{{ 'events.aiSchedule.previewTitle' | translate }}</h4>
            <p class="muted small">{{ 'events.aiSchedule.note' | translate }}</p>
            <ol>
              @for (s of items; track $index) {
                <li>
                  <span class="chip">{{ s.start }} – {{ s.end }}</span>
                  <input
                    class="title-edit"
                    [value]="s.title"
                    maxlength="120"
                    [attr.aria-label]="'events.itemTitle' | translate"
                    (input)="editTitle($index, $any($event.target).value)"
                  />
                  @if (s.speaker) {
                    <span class="muted small">{{ s.speaker }}</span>
                  }
                </li>
              }
            </ol>
            <div class="actions">
              <button
                mat-flat-button
                type="button"
                [disabled]="saving()"
                (click)="apply.emit({ items, replace: false })"
              >
                <mat-icon>playlist_add</mat-icon>{{ 'events.aiSchedule.add' | translate }}
              </button>
              @if (existing() > 0) {
                <button
                  mat-stroked-button
                  type="button"
                  [disabled]="saving()"
                  (click)="apply.emit({ items, replace: true })"
                >
                  {{ 'events.aiSchedule.replace' | translate }}
                </button>
              }
              <button mat-button type="button" (click)="draft.set(null)">
                {{ 'events.aiSchedule.discard' | translate }}
              </button>
            </div>
          </div>
        }
      </section>
    }
  `,
  styles: `
    :host {
      display: block;
    }
    .gen {
      display: grid;
      gap: var(--space-3);
      padding: var(--space-4);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--surface);
    }
    header {
      display: flex;
      align-items: center;
      gap: var(--space-2);
    }
    header mat-icon {
      color: var(--accent);
    }
    h3,
    h4,
    p {
      margin: 0;
    }
    h3,
    h4 {
      font-size: var(--fs-base);
      font-weight: 600;
    }
    form {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
      gap: var(--space-3);
      align-items: start;
    }
    .wide {
      grid-column: 1 / -1;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-2);
    }
    .error {
      color: var(--danger);
    }
    .preview {
      display: grid;
      gap: var(--space-2);
      padding-block-start: var(--space-3);
      border-block-start: 1px solid var(--border);
    }
    ol {
      display: grid;
      gap: var(--space-2);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    li {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-2) var(--space-3);
      padding: var(--space-2) var(--space-3);
      border-radius: var(--radius-sm);
      background: var(--neutral-soft);
    }
    .title-edit {
      flex: 1 1 180px;
      min-height: 36px;
      padding: 0 var(--space-2);
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      background: var(--surface);
      color: inherit;
      font: inherit;
      font-weight: 500;
    }
    .title-edit:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 1px;
    }
  `,
})
export class ScheduleGeneratorComponent {
  readonly event = input.required<EventPlan>();
  readonly existing = input(0);
  readonly saving = input(false);
  readonly apply = output<ScheduleApply>();

  private readonly features = inject(AiFeaturesService);
  private sub?: Subscription;

  protected readonly opened = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly draft = signal<EventScheduleItem[] | null>(null);

  protected readonly form = new FormGroup(
    {
      start: new FormControl('09:00', { nonNullable: true, validators: [Validators.required] }),
      end: new FormControl('17:00', { nonNullable: true, validators: [Validators.required] }),
      sessions: new FormControl(4, {
        nonNullable: true,
        validators: [Validators.required, Validators.min(1), Validators.max(20)],
      }),
      breaks: new FormControl(1, {
        nonNullable: true,
        validators: [Validators.required, Validators.min(0), Validators.max(6)],
      }),
      speakers: new FormControl('', { nonNullable: true }),
    },
    { validators: timeRangeValidator('start', 'end') },
  );

  private readonly formTick = signal(0);

  /** سبب تعذّر البناء (وقت لا يكفي أو استراحات كثيرة)، بعد صحة الوقتين. */
  protected readonly problem = computed(() => {
    void this.formTick();
    const v = this.form.getRawValue();
    if (this.form.hasError('timeRange') || !v.start || !v.end) return null;
    return scheduleProblem({ ...v, sessions: Number(v.sessions), breaks: Number(v.breaks) });
  });

  constructor() {
    this.form.valueChanges.subscribe(() => this.formTick.update((n) => n + 1));
  }

  protected open(): void {
    const e = this.event();
    this.form.patchValue({
      ...(e.startTime ? { start: e.startTime } : {}),
      ...(e.endTime ? { end: e.endTime } : {}),
    });
    this.opened.set(true);
  }

  protected close(): void {
    this.cancel();
    this.opened.set(false);
    this.draft.set(null);
    this.error.set(null);
  }

  protected generate(): void {
    const v = this.form.getRawValue();
    const req = {
      start: v.start,
      end: v.end,
      sessions: Number(v.sessions),
      breaks: Number(v.breaks),
      speakers: parseSpeakers(v.speakers),
    };
    if (this.form.invalid || scheduleProblem(req)) {
      this.form.markAllAsTouched();
      return;
    }
    const e = this.event();
    this.error.set(null);
    this.busy.set(true);
    this.sub = this.features
      .scheduleDraft(req, { name: e.name, type: e.type, attendees: e.attendees })
      .subscribe({
        next: (items) => {
          this.busy.set(false);
          this.draft.set(items);
        },
        error: (err) => {
          this.busy.set(false);
          this.error.set(aiErrorKey(err));
        },
      });
  }

  /** تعديل عنوان بند في المعاينة قبل الحفظ (العنوان غير الفارغ فقط). */
  protected editTitle(index: number, value: string): void {
    const title = value.trim();
    if (!title) return;
    this.draft.update((items) =>
      items ? items.map((s, i) => (i === index ? { ...s, title: title.slice(0, 120) } : s)) : items,
    );
  }

  protected cancel(): void {
    this.sub?.unsubscribe();
    this.busy.set(false);
  }
}
