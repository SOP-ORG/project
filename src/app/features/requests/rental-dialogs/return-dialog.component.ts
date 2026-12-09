import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatRadioModule } from '@angular/material/radio';
import { TranslatePipe } from '@ngx-translate/core';
import { Observable } from 'rxjs';
import {
  calculateEarlyReturn,
  calculateLateFee,
  DAMAGE_PERCENT,
  DamageGrade,
  settleDeposit,
} from '../../../core/services/pricing.service';
import { ReturnCheck } from '../../../core/services/request-flow.service';
import { ConditionDraft } from '../../../core/utils/ai-condition.utils';
import { todayLocal } from '../../../core/utils/date.utils';
import {
  CostBreakdownComponent,
  CostRow,
} from '../../../shared/components/cost-breakdown/cost-breakdown.component';
import { ImageUploaderComponent } from '../../../shared/components/image-uploader/image-uploader.component';
import { QrVerifyComponent } from '../../../shared/components/qr-verify/qr-verify.component';
import { RentalDialogData } from './delivery-dialog.component';
import { ImageToolsComponent } from '../../../shared/components/image-tools/image-tools.component';

/**
 * استلام الإرجاع: مسح QR ← درجة الحالة (السبب والصور إلزامية لغير «سليمة») ← معاينة التسوية.
 * الحساب النهائي في RequestFlowService.receiveReturn، وهذه معاينة بنفس الدوال. [ملحق §7.2–7.4]
 */
@Component({
  selector: 'app-return-dialog',
  imports: [
    FormsModule,
    MatDialogModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatRadioModule,
    TranslatePipe,
    CostBreakdownComponent,
    ImageUploaderComponent,
    QrVerifyComponent,
    ImageToolsComponent,
  ],
  template: `
    <h2 mat-dialog-title>{{ 'rentalFlow.receiveTitle' | translate }} — {{ data.title }}</h2>
    <mat-dialog-content>
      <h3>1. {{ 'rentalFlow.scanStep' | translate }}</h3>
      <app-qr-verify [expected]="data.qrCode" (verified)="scanned.set(true)" />

      <h3>2. {{ 'rentalFlow.conditionIn' | translate }}</h3>
      <app-image-tools
        [inspectionOnly]="true"
        (conditionSuggested)="appendConditionNotes($event)"
        (uploaded)="appendImage($event)"
      />
      <mat-radio-group class="grades" [ngModel]="grade()" (ngModelChange)="grade.set($event)">
        @for (g of grades; track g) {
          <mat-radio-button [value]="g">
            {{ 'rentalFlow.grade.' + g | translate }} ({{ percent[g] }}%)
          </mat-radio-button>
        }
      </mat-radio-group>
      @if (grade() !== 'none') {
        <mat-form-field appearance="outline" class="full">
          <mat-label>{{ 'rentalFlow.damageReason' | translate }}</mat-label>
          <textarea
            matInput
            rows="2"
            [ngModel]="reason()"
            (ngModelChange)="reason.set($event)"
            required
          ></textarea>
        </mat-form-field>
      }
      <mat-form-field appearance="outline" class="full">
        <mat-label>{{ 'rentalFlow.notes' | translate }}</mat-label>
        <textarea matInput rows="2" [(ngModel)]="notes"></textarea>
      </mat-form-field>
      <app-image-uploader
        [images]="images()"
        (imagesChange)="images.set($event)"
        folder="rentals/check-in"
      />
      @if (grade() !== 'none' && !detailsOk()) {
        <p class="danger small">{{ 'errors.flow.DAMAGE_DETAILS_REQUIRED' | translate }}</p>
      }

      <h3>3. {{ 'rentalFlow.settlement' | translate }}</h3>
      @if (early) {
        <p class="muted small">
          {{ 'rentalFlow.earlyUntil' | translate: { date: data.rental.requestedReturnDate } }}
        </p>
      }
      <app-cost-breakdown
        [rows]="rows()"
        [total]="preview().refundTotal"
        totalLabel="rentalFlow.toRefund"
      />
      @if (preview().amountDue > 0) {
        <p class="danger">
          {{ 'rentalFlow.amountDue' | translate: { amount: preview().amountDue } }}
        </p>
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>{{ 'common.cancel' | translate }}</button>
      <button mat-flat-button [disabled]="!scanned() || !detailsOk()" (click)="submit()">
        {{ 'rentalFlow.confirmReturn' | translate }}
      </button>
    </mat-dialog-actions>
  `,
  styles: `
    .full {
      width: 100%;
    }
    h3 {
      margin: var(--space-4) 0 var(--space-2);
      font-size: var(--fs-md);
    }
    .grades {
      display: grid;
      gap: var(--space-1);
      margin-block-end: var(--space-2);
    }
  `,
})
export class ReturnDialogComponent {
  protected readonly data = inject<RentalDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<ReturnDialogComponent, ReturnCheck>);

  protected readonly grades: DamageGrade[] = ['none', 'minor', 'moderate', 'severe'];
  protected readonly percent = DAMAGE_PERCENT;
  protected readonly early =
    this.data.rental.status === 'EarlyReturnRequested' && !!this.data.rental.requestedReturnDate;

  protected readonly scanned = signal(false);
  protected readonly grade = signal<DamageGrade>('none');
  protected readonly reason = signal('');
  protected readonly images = signal<string[]>([]);
  protected notes = '';
  protected appendConditionNotes(draft: ConditionDraft): void {
    this.notes = [this.notes, draft.summary, ...draft.defects].filter(Boolean).join('\n');
  }

  protected appendImage(url: string): void {
    this.images.update((list) => [...list, url]);
  }

  protected readonly detailsOk = computed(
    () => this.grade() === 'none' || (!!this.reason().trim() && this.images().length > 0),
  );

  protected readonly preview = computed(() => {
    const r = this.data.rental;
    const p = r.pricing;
    const refund =
      this.early && p
        ? calculateEarlyReturn(p, r.startDate, r.endDate, r.quantity, r.requestedReturnDate!).refund
        : 0;
    const lateFee = !this.early && p ? calculateLateFee(p, r.endDate, todayLocal(), r.quantity) : 0;
    const s = settleDeposit(r.deposit, this.grade(), lateFee);
    return { refund, lateFee, ...s, refundTotal: refund + s.depositRefunded };
  });

  protected readonly rows = computed<CostRow[]>(() => {
    const p = this.preview();
    const rows: CostRow[] = [{ label: 'cost.deposit', amount: this.data.rental.deposit }];
    if (p.damageDeduction)
      rows.push({ label: 'rentalFlow.damageDeduction', amount: -p.damageDeduction });
    if (p.lateFee) rows.push({ label: 'rentalFlow.lateFee', amount: -p.lateFee });
    if (this.early) rows.push({ label: 'rentalFlow.earlyRefund', amount: p.refund });
    return rows;
  });

  protected submit(): void {
    this.ref.close({
      grade: this.grade(),
      reason: this.reason().trim(),
      notes: this.notes.trim(),
      images: this.images(),
    });
  }
}

export function openReturnDialog(
  dialog: MatDialog,
  data: RentalDialogData,
): Observable<ReturnCheck | undefined> {
  return dialog.open(ReturnDialogComponent, { data, width: '600px' }).afterClosed();
}
