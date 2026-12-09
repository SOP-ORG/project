import { Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { EventType } from '../../core/models';
import { HasUnsavedChanges } from '../../core/guards/unsaved-changes.guard';
import { AuthService } from '../../core/services/auth.service';
import { EventInput, EventPlanningService } from '../../core/services/event-planning.service';
import { ToastService } from '../../core/services/toast.service';
import { todayLocal } from '../../core/utils/date.utils';
import { flowErrorKey } from '../../core/utils/request.utils';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { futureDateValidator, timeRangeValidator } from '../../shared/validators';
import { scrollToFirstInvalid } from '../../core/utils/form-focus.utils';

/** إنشاء أو تعديل فعالية. البيانات والميزانية للمالك فقط. [الدليل: EventFormPage + ملحق §11.1] */
@Component({
  selector: 'app-event-form-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    TranslatePipe,
    EmptyStateComponent,
  ],
  template: `
    <section class="container page">
      @if (notAllowed()) {
        <app-empty-state icon="lock" message="events.ownerOnly">
          <a mat-stroked-button routerLink="/events">{{ 'events.title' | translate }}</a>
        </app-empty-state>
      } @else {
        <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
          <header class="head">
            <h2>{{ (editing() ? 'events.edit' : 'events.new') | translate }}</h2>
            <a mat-button [routerLink]="editing() ? ['/events', id()] : '/events'">{{
              'common.cancel' | translate
            }}</a>
          </header>
          <fieldset>
            <legend>{{ 'listing.basics' | translate }}</legend>
            <mat-form-field appearance="outline" class="wide">
              <mat-label>{{ 'events.name' | translate }}</mat-label>
              <input matInput formControlName="name" maxlength="100" />
              @if (form.controls.name.invalid) {
                <mat-error>{{ 'validation.required' | translate }}</mat-error>
              }
            </mat-form-field>
            <mat-form-field appearance="outline">
              <mat-label>{{ 'packages.eventType' | translate }}</mat-label>
              <mat-select formControlName="type">
                @for (t of types; track t) {
                  <mat-option [value]="t">{{ 'eventType.' + t | translate }}</mat-option>
                }
              </mat-select>
            </mat-form-field>
            <mat-form-field appearance="outline">
              <mat-label>{{ 'events.attendees' | translate }}</mat-label>
              <input matInput type="number" min="1" step="1" formControlName="attendees" />
              @if (form.controls.attendees.invalid) {
                <mat-error>{{ 'validation.positiveInteger' | translate }}</mat-error>
              }
            </mat-form-field>
            <mat-form-field appearance="outline">
              <mat-label>{{ 'events.date' | translate }}</mat-label>
              <input matInput type="date" [min]="today" formControlName="date" />
              @if (form.controls.date.hasError('futureDate')) {
                <mat-error>{{
                  'validation.futureDate' | translate: form.controls.date.getError('futureDate')
                }}</mat-error>
              } @else if (form.controls.date.invalid) {
                <mat-error>{{ 'validation.required' | translate }}</mat-error>
              }
            </mat-form-field>
            <mat-form-field appearance="outline">
              <mat-label>{{ 'booking.startTime' | translate }}</mat-label>
              <input matInput type="time" formControlName="startTime" />
            </mat-form-field>
            <mat-form-field appearance="outline">
              <mat-label>{{ 'booking.endTime' | translate }}</mat-label>
              <input matInput type="time" formControlName="endTime" />
            </mat-form-field>
            @if (form.hasError('timeRange')) {
              <p class="error wide">{{ 'validation.timeRange' | translate }}</p>
            }
            <mat-form-field appearance="outline" class="wide">
              <mat-label>{{ 'events.location' | translate }}</mat-label>
              <input matInput formControlName="location" maxlength="200" />
              @if (form.controls.location.invalid) {
                <mat-error>{{ 'validation.required' | translate }}</mat-error>
              }
            </mat-form-field>
            <mat-form-field appearance="outline">
              <mat-label>{{ 'events.budget' | translate }}</mat-label>
              <input matInput type="number" min="0" step="10" formControlName="budget" />
              <span matTextSuffix>JOD</span>
              @if (form.controls.budget.invalid) {
                <mat-error>{{ 'validation.positivePrice' | translate }}</mat-error>
              }
            </mat-form-field>
            <mat-form-field appearance="outline" class="wide">
              <mat-label>{{ 'listing.description' | translate }}</mat-label>
              <textarea matInput rows="3" formControlName="description" maxlength="2000"></textarea>
            </mat-form-field>
          </fieldset>
          <div class="submit">
            <button mat-flat-button type="submit" [disabled]="saving()">
              <mat-icon>save</mat-icon>{{ 'common.save' | translate }}
            </button>
          </div>
        </form>
      }
    </section>
  `,
  styleUrl: '../owner/listing-form.scss',
  styles: `
    .page {
      max-width: 860px;
      padding-block: var(--space-8) var(--space-16);
    }
  `,
})
export class EventFormPage implements OnInit, HasUnsavedChanges {
  private readonly auth = inject(AuthService);
  private readonly planning = inject(EventPlanningService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  readonly id = input<string>();
  protected readonly editing = computed(() => !!this.id());
  protected readonly notAllowed = signal(false);
  protected readonly saving = signal(false);
  private saved = false;

  protected readonly today = todayLocal();
  protected readonly types: EventType[] = [
    'Wedding',
    'Conference',
    'Exhibition',
    'Birthday',
    'Graduation',
    'Other',
  ];

  protected readonly form = new FormGroup(
    {
      name: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required, Validators.pattern(/\S/), Validators.maxLength(100)],
      }),
      type: new FormControl<EventType>('Wedding', { nonNullable: true }),
      date: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required, futureDateValidator(0)],
      }),
      startTime: new FormControl('', { nonNullable: true }),
      endTime: new FormControl('', { nonNullable: true }),
      location: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required, Validators.pattern(/\S/), Validators.maxLength(200)],
      }),
      attendees: new FormControl(50, {
        nonNullable: true,
        validators: [
          Validators.required,
          Validators.min(1),
          Validators.max(100000),
          Validators.pattern(/^\d+$/),
        ],
      }),
      budget: new FormControl(1000, {
        nonNullable: true,
        validators: [Validators.required, Validators.min(0), Validators.max(10000000)],
      }),
      description: new FormControl('', {
        nonNullable: true,
        validators: Validators.maxLength(2000),
      }),
    },
    { validators: timeRangeValidator('startTime', 'endTime') },
  );

  ngOnInit(): void {
    const id = this.id();
    const user = this.auth.currentUser();
    if (!id || !user) return;
    this.planning.open(id, user).subscribe({
      next: ({ event, role }) => {
        if (role !== 'Owner') {
          this.notAllowed.set(true);
          return;
        }
        this.form.reset({
          ...event,
          startTime: event.startTime ?? '',
          endTime: event.endTime ?? '',
          description: event.description ?? '',
        });
        // فعالية بتاريخ مضى: لا نفرض التاريخ المستقبلي حتى يمكن تعديل غيره.
        if (event.date < this.today) {
          this.form.controls.date.setValidators(Validators.required);
          this.form.controls.date.updateValueAndValidity();
        }
      },
      error: () => this.notAllowed.set(true),
    });
  }

  hasUnsavedChanges(): boolean {
    return this.form.dirty && !this.saved;
  }

  protected submit(): void {
    const user = this.auth.currentUser();
    if (!user) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.toast.error('validation.fixErrors');
      scrollToFirstInvalid();
      return;
    }
    const v = this.form.getRawValue();
    const input: EventInput = {
      name: v.name.trim(),
      type: v.type,
      date: v.date,
      startTime: v.startTime || undefined,
      endTime: v.endTime || undefined,
      location: v.location.trim(),
      attendees: Number(v.attendees),
      budget: Number(v.budget),
      description: v.description.trim() || undefined,
    };
    const id = this.id();
    this.saving.set(true);
    const save$ = id
      ? this.planning.mutate(id, user, 'manage', () => input)
      : this.planning.create(user.id, input);
    save$.subscribe({
      next: (e) => {
        this.saved = true;
        this.toast.success(id ? 'listing.updated' : 'events.created');
        void this.router.navigate(['/events', e.id]);
      },
      error: (err: unknown) => {
        this.saving.set(false);
        this.toast.error(flowErrorKey(err));
      },
    });
  }
}
