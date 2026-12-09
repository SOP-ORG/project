import { Component, inject } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { TranslatePipe } from '@ngx-translate/core';
import { Observable } from 'rxjs';

export interface ApproveDialogData {
  mode: 'approve' | 'reject';
  /** القيمة الافتراضية: paymentDeadlineHours للخدمة، و24 للمنتجات. [ملحق §6.2] */
  defaultHours?: number;
}

export type ApproveDialogResult =
  { mode: 'approve'; hours: number } | { mode: 'reject'; reason: string };

/** نافذة الموافقة مع مدة المهلة (1–72 ساعة)، أو الرفض مع سبب إلزامي. */
@Component({
  selector: 'app-approve-dialog',
  imports: [
    ReactiveFormsModule,
    MatDialogModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    TranslatePipe,
  ],
  template: `
    <h2 mat-dialog-title>
      {{ (data.mode === 'approve' ? 'approve.title' : 'approve.rejectTitle') | translate }}
    </h2>
    <mat-dialog-content>
      @if (data.mode === 'approve') {
        <p class="muted">{{ 'approve.hint' | translate }}</p>
        <mat-form-field appearance="outline" class="full">
          <mat-label>{{ 'approve.hours' | translate }}</mat-label>
          <input matInput type="number" min="1" max="72" [formControl]="hours" />
          @if (hours.invalid) {
            <mat-error>{{ 'validation.hoursRange' | translate }}</mat-error>
          }
        </mat-form-field>
      } @else {
        <mat-form-field appearance="outline" class="full">
          <mat-label>{{ 'approve.reason' | translate }}</mat-label>
          <textarea matInput rows="3" [formControl]="reason"></textarea>
          @if (reason.invalid && reason.touched) {
            <mat-error>{{ 'validation.required' | translate }}</mat-error>
          }
        </mat-form-field>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>{{ 'common.cancel' | translate }}</button>
      <button
        mat-flat-button
        [class.danger]="data.mode === 'reject'"
        [disabled]="data.mode === 'approve' ? hours.invalid : reason.invalid"
        (click)="submit()"
      >
        {{ (data.mode === 'approve' ? 'approve.confirm' : 'approve.reject') | translate }}
      </button>
    </mat-dialog-actions>
  `,
  styles: `
    .full {
      width: 100%;
    }
    .danger {
      background: var(--danger);
      color: #fff;
    }
  `,
})
export class ApproveDialogComponent {
  protected readonly data = inject<ApproveDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<ApproveDialogComponent, ApproveDialogResult>);

  protected readonly hours = new FormControl(this.data.defaultHours ?? 24, {
    nonNullable: true,
    validators: [Validators.required, Validators.min(1), Validators.max(72)],
  });
  protected readonly reason = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.pattern(/\S/)],
  });

  protected submit(): void {
    if (this.data.mode === 'approve') {
      this.ref.close({ mode: 'approve', hours: Math.round(this.hours.value) });
    } else {
      this.ref.close({ mode: 'reject', reason: this.reason.value.trim() });
    }
  }
}

export function openApproveDialog(
  dialog: MatDialog,
  data: ApproveDialogData,
): Observable<ApproveDialogResult | undefined> {
  return dialog.open(ApproveDialogComponent, { data, width: '420px' }).afterClosed();
}
