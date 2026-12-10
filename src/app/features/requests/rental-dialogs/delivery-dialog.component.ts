import { Component, inject, signal } from '@angular/core';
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
import { TranslatePipe } from '@ngx-translate/core';
import { Observable } from 'rxjs';
import { Rental } from '../../../core/models';
import { RentalDelivery } from '../../../core/services/request-flow.service';
import { ContractComponent } from '../../../shared/components/contract/contract.component';
import { ImageUploaderComponent } from '../../../shared/components/image-uploader/image-uploader.component';
import { QrVerifyComponent } from '../../../shared/components/qr-verify/qr-verify.component';
import { SignaturePadComponent } from '../../../shared/components/signature-pad/signature-pad.component';

export interface RentalDialogData {
  rental: Rental;
  title: string;
  /** رمز QR المطبوع على المنتج. */
  qrCode: string;
}

/**
 * تسليم التأجير: مسح QR ← فحص الحالة عند التسليم ← توقيع الشركة على العقد. [ملحق §7.1]
 * الشركة لا تسلّم قبل توقيع العميل (يظهر العقد للمراجعة).
 */
@Component({
  selector: 'app-delivery-dialog',
  imports: [
    FormsModule,
    MatDialogModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    TranslatePipe,
    ContractComponent,
    QrVerifyComponent,
    ImageUploaderComponent,
    SignaturePadComponent,
  ],
  template: `
    <h2 mat-dialog-title>{{ 'rentalFlow.deliverTitle' | translate }} — {{ data.title }}</h2>
    <mat-dialog-content>
      <h3>1. {{ 'rentalFlow.scanStep' | translate }}</h3>
      <app-qr-verify [expected]="data.qrCode" (verified)="scanned.set(true)" />

      <h3>2. {{ 'rentalFlow.conditionOut' | translate }}</h3>
      <mat-form-field appearance="outline" class="full">
        <mat-label>{{ 'rentalFlow.notes' | translate }}</mat-label>
        <textarea matInput rows="2" [(ngModel)]="notes"></textarea>
      </mat-form-field>
      <app-image-uploader [(images)]="images" folder="rentals/check-out" />

      <h3>3. {{ 'rentalFlow.signStep' | translate }}</h3>
      <app-contract [rental]="data.rental" [title]="data.title" />
      <app-signature-pad (signed)="signature.set($event)" />
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>{{ 'common.cancel' | translate }}</button>
      <button mat-flat-button [disabled]="!scanned() || !signature()" (click)="submit()">
        {{ 'requests.deliver' | translate }}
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
  `,
})
export class DeliveryDialogComponent {
  protected readonly data = inject<RentalDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<DeliveryDialogComponent, RentalDelivery>);

  protected readonly scanned = signal(false);
  protected readonly signature = signal<string | null>(null);
  protected notes = '';
  protected images: string[] = [];

  protected submit(): void {
    this.ref.close({
      companySignature: this.signature()!,
      conditionCheckOut: { notes: this.notes.trim(), images: this.images },
    });
  }
}

export function openDeliveryDialog(
  dialog: MatDialog,
  data: RentalDialogData,
): Observable<RentalDelivery | undefined> {
  return dialog.open(DeliveryDialogComponent, { data, width: '640px' }).afterClosed();
}
