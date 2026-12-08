import { Component, computed, inject, signal } from '@angular/core';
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
import { Rental } from '../../../core/models';
import { calculateEarlyReturn } from '../../../core/services/pricing.service';
import { addDays, todayLocal } from '../../../core/utils/date.utils';
import {
  CostBreakdownComponent,
  CostRow,
} from '../../../shared/components/cost-breakdown/cost-breakdown.component';

/**
 * طلب إرجاع مبكر: العميل يختار التاريخ ويرى الاسترداد المتوقع قبل التأكيد. [الدليل §5 + ملحق §7.2]
 * النتيجة: requestedReturnDate.
 */
@Component({
  selector: 'app-early-return-dialog',
  imports: [
    MatDialogModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    TranslatePipe,
    CostBreakdownComponent,
  ],
  template: `
    <h2 mat-dialog-title>{{ 'rentalFlow.earlyTitle' | translate }}</h2>
    <mat-dialog-content>
      <p class="muted">{{ 'rentalFlow.earlyHint' | translate }}</p>
      <mat-form-field appearance="outline" class="full">
        <mat-label>{{ 'rentalFlow.returnDate' | translate }}</mat-label>
        <input
          matInput
          type="date"
          [min]="min"
          [max]="max"
          [value]="date()"
          (input)="date.set($any($event.target).value)"
        />
        @if (!valid()) {
          <mat-error>{{ 'errors.flow.INVALID_DATE' | translate }}</mat-error>
        }
      </mat-form-field>
      @if (!valid()) {
        <p class="danger small">{{ 'errors.flow.INVALID_DATE' | translate }}</p>
      } @else if (quote(); as q) {
        <app-cost-breakdown
          [rows]="rows()"
          [total]="q.refund"
          totalLabel="rentalFlow.expectedRefund"
        />
        @if (q.unused === 0) {
          <p class="muted small">{{ 'rentalFlow.noSaving' | translate }}</p>
        }
        <p class="muted small">{{ 'rentalFlow.depositNote' | translate }}</p>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>{{ 'common.cancel' | translate }}</button>
      <button mat-flat-button [disabled]="!valid()" (click)="ref.close(date())">
        {{ 'rentalFlow.requestEarly' | translate }}
      </button>
    </mat-dialog-actions>
  `,
  styles: `
    .full {
      width: 100%;
    }
  `,
})
export class EarlyReturnDialogComponent {
  protected readonly data = inject<{ rental: Rental }>(MAT_DIALOG_DATA);
  protected readonly ref = inject(MatDialogRef<EarlyReturnDialogComponent, string>);

  private readonly r = this.data.rental;
  protected readonly min = todayLocal() > this.r.startDate ? todayLocal() : this.r.startDate;
  protected readonly max = addDays(this.r.endDate, -1);
  protected readonly date = signal(this.min);

  protected readonly valid = computed(() => {
    const d = this.date();
    return !!d && d >= this.min && d <= this.max;
  });

  protected readonly quote = computed(() =>
    this.r.pricing && this.valid()
      ? calculateEarlyReturn(
          this.r.pricing,
          this.r.startDate,
          this.r.endDate,
          this.r.quantity,
          this.date(),
        )
      : null,
  );

  protected readonly rows = computed<CostRow[]>(() => {
    const q = this.quote();
    if (!q) return [];
    return [
      { label: 'rentalFlow.original', amount: q.original },
      { label: 'rentalFlow.actual', amount: q.actual },
      { label: 'rentalFlow.unused', amount: q.unused },
      { label: 'rentalFlow.fee', amount: -q.fee },
    ];
  });
}

export function openEarlyReturnDialog(
  dialog: MatDialog,
  rental: Rental,
): Observable<string | undefined> {
  return dialog
    .open(EarlyReturnDialogComponent, { data: { rental }, width: '440px' })
    .afterClosed();
}
