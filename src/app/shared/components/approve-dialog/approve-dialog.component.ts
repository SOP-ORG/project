import { Component, inject, signal } from '@angular/core';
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
import { catchError, forkJoin, Observable, of } from 'rxjs';
import { silentContext } from '../../../core/http/http-context';
import {
  BookingsApiService,
  OrdersApiService,
  RentalsApiService,
} from '../../../core/services/api';
import { CustomerRecord, customerRecord } from '../../../core/utils/customer-record.utils';
import { todayLocal } from '../../../core/utils/date.utils';
import { MoneyPipe } from '../../pipes/money.pipe';

export interface ApproveDialogData {
  mode: 'approve' | 'reject';
  /** القيمة الافتراضية: paymentDeadlineHours للخدمة، و24 للمنتجات. [ملحق §6.2] */
  defaultHours?: number;
  /** عنوان نافذة الرفض. الافتراضي: رفض الطلب. */
  rejectTitle?: string;
  /** عند الموافقة: يعرض سجل العميل (تأخير، تلف، مبالغ غير مدفوعة) قبل القرار. */
  customerId?: string;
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
    MoneyPipe,
  ],
  template: `
    <h2 mat-dialog-title>
      {{
        (data.mode === 'approve' ? 'approve.title' : (data.rejectTitle ?? 'approve.rejectTitle'))
          | translate
      }}
    </h2>
    <mat-dialog-content>
      @if (data.mode === 'approve' && data.customerId) {
        @if (record(); as rec) {
          <section class="record" [class]="rec.level" role="status">
            <h3>{{ 'customerRecord.title.' + rec.level | translate }}</h3>
            @if (rec.level !== 'none') {
              <ul>
                <li>{{ 'customerRecord.completed' | translate: { n: rec.completed } }}</li>
                @if (rec.lateReturns) {
                  <li>{{ 'customerRecord.late' | translate: { n: rec.lateReturns } }}</li>
                }
                @if (rec.lateNow) {
                  <li>{{ 'customerRecord.lateNow' | translate: { n: rec.lateNow } }}</li>
                }
                @if (rec.damaged) {
                  <li>{{ 'customerRecord.damaged' | translate: { n: rec.damaged } }}</li>
                }
                @if (rec.unpaidDues) {
                  <li>
                    {{ 'customerRecord.unpaid' | translate: { n: rec.unpaidDues } }}
                    ({{ rec.unpaidAmount | money }})
                  </li>
                }
                @if (rec.expiredUnpaid) {
                  <li>{{ 'customerRecord.expired' | translate: { n: rec.expiredUnpaid } }}</li>
                }
              </ul>
            }
            <p class="small">{{ 'customerRecord.note' | translate }}</p>
          </section>
        } @else if (recordFailed()) {
          <p class="muted small">{{ 'customerRecord.failed' | translate }}</p>
        } @else {
          <p class="muted small" role="status">{{ 'customerRecord.loading' | translate }}</p>
        }
      }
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
    .record {
      margin-block-end: 12px;
      padding: 10px 14px;
      border-radius: var(--radius-sm);
      border-inline-start: 4px solid var(--border);
      background: var(--neutral-soft);
    }
    .record.good {
      border-color: var(--success);
      background: var(--success-soft);
    }
    .record.caution {
      border-color: var(--warning);
      background: var(--warning-soft);
    }
    .record.risk {
      border-color: var(--danger);
      background: var(--danger-soft);
    }
    .record h3 {
      margin: 0 0 6px;
      font-size: 0.95rem;
    }
    .record ul {
      margin: 0;
      padding-inline-start: 18px;
    }
    .small {
      font-size: 0.8rem;
    }
    .danger {
      background: var(--danger);
      color: var(--on-danger);
    }
  `,
})
export class ApproveDialogComponent {
  protected readonly data = inject<ApproveDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<ApproveDialogComponent, ApproveDialogResult>);

  protected readonly record = signal<CustomerRecord | null>(null);
  protected readonly recordFailed = signal(false);

  constructor() {
    const id = this.data.mode === 'approve' ? this.data.customerId : undefined;
    if (!id) return;
    const opts = { context: silentContext() };
    const q = { customerId: id };
    forkJoin([
      inject(RentalsApiService).getAll(q, opts),
      inject(OrdersApiService).getAll(q, opts),
      inject(BookingsApiService).getAll(q, opts),
    ])
      .pipe(catchError(() => of(null)))
      .subscribe((res) => {
        if (!res) this.recordFailed.set(true);
        else this.record.set(customerRecord(res[0], res[1], res[2], todayLocal()));
      });
  }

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
