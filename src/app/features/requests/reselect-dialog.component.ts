import { Component, inject, OnInit, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { TranslatePipe } from '@ngx-translate/core';
import { Observable } from 'rxjs';
import { Delivery, User } from '../../core/models';
import { DeliveryService } from '../../core/services/delivery.service';
import { DeliveryOffer, feeDifference } from '../../core/utils/delivery.utils';
import { DeliveryPickerComponent } from '../../shared/components/delivery-picker/delivery-picker.component';
import { MoneyPipe } from '../../shared/pipes/money.pipe';

/** اختيار شركة توصيل بديلة بعد الرفض: يُعرض فرق الرسم (يُدفع الزائد ويُرد الناقص). */
@Component({
  selector: 'app-reselect-dialog',
  imports: [MatDialogModule, MatButtonModule, TranslatePipe, MoneyPipe, DeliveryPickerComponent],
  template: `
    <h2 mat-dialog-title>{{ 'delivery.reselectTitle' | translate }}</h2>
    <mat-dialog-content>
      @if (delivery.rejectReason) {
        <p class="muted">
          {{ 'delivery.rejectReasonLabel' | translate }}: {{ delivery.rejectReason }}
        </p>
      }
      @if (ready()) {
        <app-delivery-picker
          [companies]="companies()"
          [allowedIds]="allowed()"
          [city]="delivery.city"
          [excluded]="delivery.rejectedBy"
          (chosen)="offer.set($event)"
        />
      }
      @if (offer(); as o) {
        @let diff = difference(o);
        @if (diff > 0) {
          <p>{{ 'delivery.diffPay' | translate: { amount: (diff | money) } }}</p>
        } @else if (diff < 0) {
          <p>{{ 'delivery.diffRefund' | translate: { amount: (-diff | money) } }}</p>
        }
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>{{ 'common.cancel' | translate }}</button>
      <button mat-flat-button [disabled]="!offer()" (click)="ref.close(offer()!.company.id)">
        {{ 'delivery.reselectConfirm' | translate }}
      </button>
    </mat-dialog-actions>
  `,
  styles: `
    .muted {
      color: var(--muted);
    }
  `,
})
export class ReselectDialogComponent implements OnInit {
  protected readonly delivery = inject<Delivery>(MAT_DIALOG_DATA);
  protected readonly ref = inject(MatDialogRef<ReselectDialogComponent, string>);
  private readonly service = inject(DeliveryService);

  protected readonly companies = signal<User[]>([]);
  protected readonly allowed = signal<string[]>([]);
  protected readonly ready = signal(false);
  protected readonly offer = signal<DeliveryOffer | null>(null);

  ngOnInit(): void {
    this.service.companies().subscribe((list) => {
      this.companies.set(list);
      this.service.allowedCompanyIds(this.delivery).subscribe((ids) => {
        this.allowed.set(ids);
        this.ready.set(true);
      });
    });
  }

  protected difference(o: DeliveryOffer): number {
    return feeDifference(this.delivery.fee, o.fee);
  }
}

/** يعيد معرّف الشركة المختارة، أو undefined عند الإلغاء. */
export function openReselectDialog(
  dialog: MatDialog,
  delivery: Delivery,
): Observable<string | undefined> {
  return dialog.open(ReselectDialogComponent, { data: delivery, width: '480px' }).afterClosed();
}
