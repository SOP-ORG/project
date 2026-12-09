import { Component, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { TranslatePipe } from '@ngx-translate/core';
import { User } from '../../core/models';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { WorkerService } from '../../core/services/worker.service';
import { scrollToFirstInvalid } from '../../core/utils/form-focus.utils';
import { flowErrorKey } from '../../core/utils/request.utils';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { jordanPhoneValidator } from '../../shared/validators';
import { authErrorKey } from '../auth/auth-errors';

export const VEHICLE_TYPES = ['motorcycle', 'car', 'van', 'truck'] as const;

/**
 * عمال شركة التوصيل: إضافة عامل بمعلوماته وحساب دخول، وتعديله وإيقافه.
 * العامل لا يُحذف: يُوقف فقط، حتى تبقى مهامه السابقة مفهومة.
 */
@Component({
  selector: 'app-workers-page',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    TranslatePipe,
    EmptyStateComponent,
  ],
  template: `
    <header class="head">
      <h2>{{ 'delivery.workersTitle' | translate }}</h2>
      @if (!formOpen()) {
        <button mat-flat-button (click)="openNew()">
          <mat-icon>person_add</mat-icon>{{ 'delivery.addWorker' | translate }}
        </button>
      }
    </header>

    @if (formOpen()) {
      <form class="card grid" [formGroup]="form" (ngSubmit)="save()">
        <h3 class="wide">
          {{ (editing() ? 'delivery.editWorker' : 'delivery.addWorker') | translate }}
        </h3>
        <mat-form-field appearance="outline">
          <mat-label>{{ 'auth.fullName' | translate }}</mat-label>
          <input matInput formControlName="fullName" maxlength="60" />
          @if (form.controls.fullName.invalid) {
            <mat-error>{{ 'validation.required' | translate }}</mat-error>
          }
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label>{{ 'auth.phone' | translate }}</mat-label>
          <input matInput formControlName="phone" dir="ltr" placeholder="07XXXXXXXX" />
          @if (form.controls.phone.invalid) {
            <mat-error>{{ 'validation.jordanPhone' | translate }}</mat-error>
          }
        </mat-form-field>
        @if (!editing()) {
          <mat-form-field appearance="outline">
            <mat-label>{{ 'auth.email' | translate }}</mat-label>
            <input matInput type="email" formControlName="email" dir="ltr" />
            @if (form.controls.email.invalid) {
              <mat-error>{{ 'validation.email' | translate }}</mat-error>
            }
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>{{ 'auth.password' | translate }}</mat-label>
            <input
              matInput
              type="password"
              formControlName="password"
              autocomplete="new-password"
            />
            <mat-hint>{{ 'delivery.workerPasswordHint' | translate }}</mat-hint>
            @if (form.controls.password.invalid) {
              <mat-error>{{ 'validation.minLength' | translate: { n: 6 } }}</mat-error>
            }
          </mat-form-field>
        }
        <mat-form-field appearance="outline">
          <mat-label>{{ 'delivery.nationalId' | translate }}</mat-label>
          <input matInput formControlName="nationalId" dir="ltr" maxlength="10" />
          @if (form.controls.nationalId.invalid) {
            <mat-error>{{ 'delivery.nationalIdInvalid' | translate }}</mat-error>
          }
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label>{{ 'delivery.vehicle' | translate }}</mat-label>
          <mat-select formControlName="vehicleType">
            @for (v of vehicles; track v) {
              <mat-option [value]="v">{{ 'delivery.vehicle_' + v | translate }}</mat-option>
            }
          </mat-select>
          @if (form.controls.vehicleType.invalid) {
            <mat-error>{{ 'validation.required' | translate }}</mat-error>
          }
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label>{{ 'delivery.plate' | translate }}</mat-label>
          <input matInput formControlName="plateNumber" dir="ltr" maxlength="15" />
        </mat-form-field>
        <div class="actions wide">
          <button mat-flat-button type="submit" [disabled]="saving()">
            {{ 'common.save' | translate }}
          </button>
          <button mat-button type="button" (click)="closeForm()">
            {{ 'common.cancel' | translate }}
          </button>
        </div>
      </form>
    }

    @if (loaded()) {
      @for (w of workers(); track w.id) {
        <article class="card">
          <div class="row">
            <div>
              <h3>{{ w.fullName }}</h3>
              <p class="muted small">
                <span dir="ltr">{{ w.phone }}</span> · {{ w.email }}
              </p>
              <p class="muted small">
                {{ 'delivery.vehicle_' + w.worker?.vehicleType | translate }}
                @if (w.worker?.plateNumber) {
                  · <span dir="ltr">{{ w.worker?.plateNumber }}</span>
                }
                · {{ 'delivery.nationalId' | translate }}:
                <span dir="ltr">{{ w.worker?.nationalId }}</span>
              </p>
            </div>
            <span class="chip" [class.ok]="w.worker?.active" [class.bad]="!w.worker?.active">
              {{
                (w.worker?.active ? 'delivery.workerActive' : 'delivery.workerStopped') | translate
              }}
            </span>
          </div>
          <div class="actions">
            <button mat-stroked-button (click)="edit(w)">{{ 'common.edit' | translate }}</button>
            <button mat-stroked-button [disabled]="busyId() === w.id" (click)="toggle(w)">
              {{ (w.worker?.active ? 'delivery.stopWorker' : 'delivery.resumeWorker') | translate }}
            </button>
          </div>
        </article>
      } @empty {
        <app-empty-state icon="badge" message="delivery.noWorkers" />
      }
    }
  `,
  styleUrl: './delivery.scss',
})
export class WorkersPage {
  private readonly auth = inject(AuthService);
  private readonly service = inject(WorkerService);
  private readonly toast = inject(ToastService);

  protected readonly vehicles = VEHICLE_TYPES;
  protected readonly workers = signal<User[]>([]);
  protected readonly loaded = signal(false);
  protected readonly formOpen = signal(false);
  protected readonly saving = signal(false);
  protected readonly busyId = signal<string | null>(null);
  private readonly editingId = signal<string | null>(null);
  protected readonly editing = computed(() => this.editingId() !== null);

  protected readonly form = new FormGroup({
    fullName: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(3), Validators.pattern(/\S/)],
    }),
    phone: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, jordanPhoneValidator],
    }),
    email: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.email],
    }),
    password: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(6)],
    }),
    nationalId: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern(/^\d{10}$/)],
    }),
    vehicleType: new FormControl('', { nonNullable: true, validators: Validators.required }),
    plateNumber: new FormControl('', { nonNullable: true, validators: Validators.maxLength(15) }),
  });

  constructor() {
    this.reload();
  }

  protected openNew(): void {
    this.editingId.set(null);
    this.form.reset();
    this.form.controls.email.enable();
    this.form.controls.password.enable();
    this.formOpen.set(true);
  }

  protected edit(w: User): void {
    this.editingId.set(w.id);
    this.form.reset({
      fullName: w.fullName,
      phone: w.phone,
      nationalId: w.worker?.nationalId ?? '',
      vehicleType: w.worker?.vehicleType ?? '',
      plateNumber: w.worker?.plateNumber ?? '',
    });
    // البريد وكلمة المرور لا يتغيران من هنا.
    this.form.controls.email.disable();
    this.form.controls.password.disable();
    this.formOpen.set(true);
  }

  protected closeForm(): void {
    this.formOpen.set(false);
    this.editingId.set(null);
  }

  protected save(): void {
    const company = this.auth.currentUser();
    if (!company) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.toast.error('validation.fixErrors');
      scrollToFirstInvalid();
      return;
    }
    const v = this.form.getRawValue();
    const id = this.editingId();
    const target = id ? this.workers().find((w) => w.id === id) : undefined;
    this.saving.set(true);
    const save$ = target
      ? this.service.update(target, v)
      : this.service.create(company, { ...v, plateNumber: v.plateNumber || undefined });
    save$.subscribe({
      next: () => {
        this.saving.set(false);
        this.closeForm();
        this.toast.success(target ? 'delivery.workerSaved' : 'delivery.workerAdded');
        this.reload();
      },
      error: (err: unknown) => {
        this.saving.set(false);
        this.toast.error(target ? flowErrorKey(err) : authErrorKey(err));
      },
    });
  }

  protected toggle(w: User): void {
    this.busyId.set(w.id);
    this.service.setActive(w, !w.worker?.active).subscribe({
      next: () => {
        this.busyId.set(null);
        this.toast.success('delivery.workerSaved');
        this.reload();
      },
      error: (err: unknown) => {
        this.busyId.set(null);
        this.toast.error(flowErrorKey(err));
      },
    });
  }

  private reload(): void {
    const id = this.auth.currentUser()?.id;
    if (!id) return;
    this.service.forCompany(id).subscribe((list) => {
      this.workers.set(list);
      this.loaded.set(true);
    });
  }
}
