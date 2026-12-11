import { Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import {
  AbstractControl,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { HasUnsavedChanges } from '../../core/guards/unsaved-changes.guard';
import { EventPlan } from '../../core/models';
import { AssistantBridgeService } from '../../core/services/assistant-bridge.service';
import { AuthService } from '../../core/services/auth.service';
import { EventPlanningService } from '../../core/services/event-planning.service';
import { RfqService } from '../../core/services/rfq.service';
import { ToastService } from '../../core/services/toast.service';
import { todayLocal } from '../../core/utils/date.utils';
import { flowErrorKey } from '../../core/utils/request.utils';
import { futureDateValidator } from '../../shared/validators';

/** آخر موعد للعروض لا يتجاوز تاريخ الفعالية. */
export function deadlineBeforeEventValidator(group: AbstractControl): ValidationErrors | null {
  const deadline = group.get('deadline')?.value as string;
  const eventDate = group.get('eventDate')?.value as string;
  return deadline && eventDate && deadline > eventDate ? { deadlineAfterEvent: true } : null;
}

/** إنشاء طلب عرض سعر. [الدليل: RfqFormPage] */
@Component({
  selector: 'app-rfq-form-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    TranslatePipe,
  ],
  template: `
    <section class="container page">
      <a class="back muted" routerLink="/me/rfqs"
        ><mat-icon inline>arrow_back</mat-icon>{{ 'rfq.myTitle' | translate }}</a
      >
      <h1>{{ 'rfq.new' | translate }}</h1>
      <p class="muted">{{ 'rfq.formHint' | translate }}</p>
      @if (fromAssistant()) {
        <p class="assistant-note wide" role="status">
          <mat-icon aria-hidden="true">auto_awesome</mat-icon>
          {{ 'ai.plan.rfqPageNote' | translate }}
        </p>
      }

      <form [formGroup]="form" (ngSubmit)="submit()" novalidate>
        <mat-form-field appearance="outline" class="wide">
          <mat-label>{{ 'rfq.titleLabel' | translate }}</mat-label>
          <input matInput formControlName="title" maxlength="120" />
          @if (form.controls.title.invalid) {
            <mat-error>{{ 'validation.required' | translate }}</mat-error>
          }
        </mat-form-field>

        <mat-form-field appearance="outline" class="wide">
          <mat-label>{{ 'rfq.description' | translate }}</mat-label>
          <textarea matInput rows="5" formControlName="description" maxlength="2000"></textarea>
          <mat-hint>{{ 'rfq.descriptionHint' | translate }}</mat-hint>
          @if (form.controls.description.invalid) {
            <mat-error>{{ 'validation.minLength' | translate: { n: 10 } }}</mat-error>
          }
        </mat-form-field>

        <mat-form-field appearance="outline">
          <mat-label>{{ 'rfq.eventDate' | translate }}</mat-label>
          <input matInput type="date" [min]="today" formControlName="eventDate" />
          @if (form.controls.eventDate.hasError('futureDate')) {
            <mat-error>{{
              'validation.futureDate' | translate: form.controls.eventDate.getError('futureDate')
            }}</mat-error>
          } @else if (form.controls.eventDate.invalid) {
            <mat-error>{{ 'validation.required' | translate }}</mat-error>
          }
        </mat-form-field>

        <mat-form-field appearance="outline">
          <mat-label>{{ 'rfq.deadline' | translate }}</mat-label>
          <input
            matInput
            type="date"
            [min]="today"
            [max]="form.controls.eventDate.value || null"
            formControlName="deadline"
          />
          <mat-hint>{{ 'rfq.deadlineHint' | translate }}</mat-hint>
          @if (form.controls.deadline.hasError('futureDate')) {
            <mat-error>{{
              'validation.futureDate' | translate: form.controls.deadline.getError('futureDate')
            }}</mat-error>
          } @else if (form.controls.deadline.invalid) {
            <mat-error>{{ 'validation.required' | translate }}</mat-error>
          }
        </mat-form-field>

        <mat-form-field appearance="outline">
          <mat-label>{{ 'rfq.budgetOptional' | translate }}</mat-label>
          <input matInput type="number" min="0" step="1" formControlName="budget" />
          <span matTextSuffix>JOD</span>
          @if (form.controls.budget.invalid) {
            <mat-error>{{ 'rfq.budgetMin' | translate }}</mat-error>
          }
        </mat-form-field>

        @if (events().length) {
          <mat-form-field appearance="outline">
            <mat-label>{{ 'rfq.forEvent' | translate }}</mat-label>
            <mat-select formControlName="eventId" (selectionChange)="fromEvent($event.value)">
              <mat-option value="">{{ 'rfq.noEvent' | translate }}</mat-option>
              @for (e of events(); track e.id) {
                <mat-option [value]="e.id">{{ e.name }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
        }

        @if (form.hasError('deadlineAfterEvent')) {
          <p class="warn wide">{{ 'rfq.deadlineAfterEvent' | translate }}</p>
        }

        <div class="actions wide">
          <button mat-flat-button type="submit" [disabled]="busy()">
            <mat-icon>send</mat-icon>{{ 'rfq.publish' | translate }}
          </button>
          <a mat-button routerLink="/me/rfqs">{{ 'common.cancel' | translate }}</a>
        </div>
      </form>
    </section>
  `,
  styleUrl: './rfq.scss',
  styles: `
    .assistant-note {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      padding: var(--space-3);
      border: 1px dashed var(--primary);
      border-radius: var(--radius, 12px);
      background: var(--primary-soft);
    }
  `,
})
export class RfqFormPage implements OnInit, HasUnsavedChanges {
  private readonly auth = inject(AuthService);
  private readonly rfqService = inject(RfqService);
  private readonly planning = inject(EventPlanningService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly bridge = inject(AssistantBridgeService);
  /** المساعد ملأ الطلب: موافقة العميل في الدردشة («موافق») ترسله أيضاً. */
  protected readonly fromAssistant = signal(false);

  protected readonly today = todayLocal();
  protected readonly busy = signal(false);
  /** فعالياتي القادمة التي أملكها، لربط الطلب بها. */
  protected readonly events = signal<EventPlan[]>([]);
  private saved = false;

  protected readonly form = new FormGroup(
    {
      title: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required, Validators.pattern(/\S/)],
      }),
      description: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required, Validators.minLength(10)],
      }),
      eventDate: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required, futureDateValidator(0)],
      }),
      deadline: new FormControl('', {
        nonNullable: true,
        validators: [Validators.required, futureDateValidator(0)],
      }),
      budget: new FormControl<number | null>(null, { validators: [Validators.min(0)] }),
      eventId: new FormControl('', { nonNullable: true }),
    },
    { validators: deadlineBeforeEventValidator },
  );

  constructor() {
    const draft = this.bridge.rfqDraft();
    if (draft) {
      this.form.patchValue({
        title: draft.title,
        description: draft.description,
        eventDate: draft.eventDate,
        deadline: draft.deadline,
        budget: draft.budget ?? null,
      });
      this.fromAssistant.set(true);
      this.bridge.rfqPageReady.set(true);
    }
    const sub = this.bridge.confirmRfq$.subscribe(() => this.submit());
    inject(DestroyRef).onDestroy(() => {
      sub.unsubscribe();
      this.bridge.rfqPageReady.set(false);
    });
  }

  ngOnInit(): void {
    const user = this.auth.currentUser();
    if (!user) return;
    this.planning.visibleTo(user).subscribe((list) => {
      const own = list
        .filter((x) => x.role === 'Owner' && x.event.date >= this.today)
        .map((x) => x.event);
      this.events.set(own);
      const preset = this.route.snapshot.queryParamMap.get('eventId');
      if (preset && own.some((e) => e.id === preset)) {
        this.form.controls.eventId.setValue(preset);
        this.fromEvent(preset);
      }
    });
  }

  /** تعبئة التاريخ والميزانية من الفعالية المختارة إن كانت الحقول فارغة. */
  protected fromEvent(id: string): void {
    const e = this.events().find((x) => x.id === id);
    if (!e) return;
    const c = this.form.controls;
    if (!c.eventDate.value) c.eventDate.setValue(e.date);
    if (c.budget.value === null && e.budget) c.budget.setValue(e.budget);
    if (!c.title.value) c.title.setValue(e.name);
  }

  hasUnsavedChanges(): boolean {
    return this.form.dirty && !this.saved;
  }

  protected submit(): void {
    this.form.markAllAsTouched();
    const user = this.auth.currentUser();
    if (this.form.invalid || !user || this.busy()) {
      if (this.fromAssistant() && this.form.invalid) this.bridge.rfqFailed$.next('invalid');
      return;
    }
    const v = this.form.getRawValue();
    this.busy.set(true);
    this.rfqService
      .create(user.id, {
        title: v.title,
        description: v.description,
        eventDate: v.eventDate,
        deadline: v.deadline,
        ...(v.budget !== null && v.budget !== undefined && String(v.budget) !== ''
          ? { budget: Number(v.budget) }
          : {}),
        ...(v.eventId ? { eventId: v.eventId } : {}),
      })
      .subscribe({
        next: (rfq) => {
          this.saved = true;
          if (this.fromAssistant()) {
            this.bridge.rfqDraft.set(null);
            this.bridge.rfqSent$.next(rfq);
          }
          this.toast.success('rfq.created');
          void this.router.navigate(['/me/rfqs', rfq.id]);
        },
        error: (err: unknown) => {
          this.busy.set(false);
          this.toast.error(flowErrorKey(err));
          if (this.fromAssistant()) this.bridge.rfqFailed$.next('failed');
        },
      });
  }
}
