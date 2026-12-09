import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { TranslatePipe } from '@ngx-translate/core';
import { forkJoin, Observable, of } from 'rxjs';
import { Delivery } from '../../core/models';
import { ToastService } from '../../core/services/toast.service';
import { UploadService } from '../../core/services/upload.service';
import { CameraCaptureComponent } from '../../shared/components/camera-capture/camera-capture.component';
import { DeliveryProof } from '../../core/services/delivery.service';
import { ImageUploaderComponent } from '../../shared/components/image-uploader/image-uploader.component';
import { SignaturePadComponent } from '../../shared/components/signature-pad/signature-pad.component';

/**
 * تسليم المهمة. الشراء: ملاحظة (وتأكيد التركيب إن طُلب).
 * تأجير التسليم: فحص الحالة بالصور وتوقيع العامل نيابة عن الشركة. الاستلام: ملاحظة فقط.
 */
@Component({
  selector: 'app-worker-deliver-dialog',
  imports: [
    FormsModule,
    MatDialogModule,
    MatButtonModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatInputModule,
    TranslatePipe,
    ImageUploaderComponent,
    CameraCaptureComponent,
    SignaturePadComponent,
  ],
  template: `
    <h2 mat-dialog-title>{{ 'delivery.completeTitle' | translate }}</h2>
    <mat-dialog-content>
      @if (needsSetup) {
        <mat-checkbox [(ngModel)]="setupDone">{{ 'delivery.setupDone' | translate }}</mat-checkbox>
        <h3>{{ 'delivery.setupPhoto' | translate }}</h3>
        <app-camera-capture
          facing="environment"
          [maxWidth]="960"
          (captured)="setupPhoto.set($event)"
        />
      }
      <h3>{{ 'delivery.proofPhoto' | translate }}</h3>
      <app-camera-capture
        facing="environment"
        [maxWidth]="960"
        (captured)="proofPhoto.set($event)"
      />
      <p class="muted">{{ 'delivery.proofHint' | translate }}</p>
      @if (isRental) {
        <h3>{{ 'rentalFlow.conditionOut' | translate }}</h3>
        <app-image-uploader [(images)]="images" folder="rentals/check-out" />
      }
      <mat-form-field appearance="outline" class="full">
        <mat-label>{{ 'rentalFlow.notes' | translate }}</mat-label>
        <textarea matInput rows="2" [(ngModel)]="notes"></textarea>
      </mat-form-field>
      @if (isRental) {
        <h3>{{ 'delivery.signOnBehalf' | translate }}</h3>
        <app-signature-pad (signed)="signature.set($event)" />
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>{{ 'common.cancel' | translate }}</button>
      <button mat-flat-button [disabled]="!canSubmit() || busy()" (click)="submit()">
        {{ 'delivery.complete' | translate }}
      </button>
    </mat-dialog-actions>
  `,
  styles: `
    .full {
      width: 100%;
    }
    .muted {
      color: var(--muted);
      font-size: var(--fs-sm);
    }
    h3 {
      margin: var(--space-4) 0 var(--space-2);
      font-size: var(--fs-md);
    }
  `,
})
export class WorkerDeliverDialogComponent {
  protected readonly delivery = inject<Delivery>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<WorkerDeliverDialogComponent, DeliveryProof>);

  protected readonly isRental =
    this.delivery.kind === 'rental' && this.delivery.purpose === 'delivery';
  protected readonly needsSetup =
    this.delivery.setupRequired && this.delivery.purpose === 'delivery';
  private readonly uploader = inject(UploadService);
  private readonly toast = inject(ToastService);
  protected readonly signature = signal<string | null>(null);
  protected readonly proofPhoto = signal<string | null>(null);
  protected readonly setupPhoto = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected setupDone = false;
  protected notes = '';
  protected images: string[] = [];

  protected canSubmit(): boolean {
    if (!this.proofPhoto()) return false;
    if (this.needsSetup && (!this.setupDone || !this.setupPhoto())) return false;
    if (this.isRental && !this.signature()) return false;
    return true;
  }

  protected submit(): void {
    this.busy.set(true);
    // الصور تُرفع أولاً (Cloudinary إن كان مهيأً)، وإلا تُحفظ كما التُقطت.
    forkJoin([this.store(this.proofPhoto()!), this.store(this.setupPhoto())]).subscribe({
      next: ([proofPhoto, setupPhoto]) =>
        this.ref.close({
          setupDone: this.setupDone,
          proofPhoto: proofPhoto!,
          ...(setupPhoto ? { setupPhoto } : {}),
          note: this.notes,
          ...(this.isRental
            ? {
                companySignature: this.signature()!,
                conditionCheckOut: { notes: this.notes.trim(), images: this.images },
              }
            : {}),
        } satisfies DeliveryProof),
      error: () => {
        this.busy.set(false);
        this.toast.error('upload.failed');
      },
    });
  }

  private store(photo: string | null): Observable<string | null> {
    if (!photo) return of(null);
    return this.uploader.configured ? this.uploader.upload(photo, 'deliveries/proof') : of(photo);
  }
}

export function openWorkerDeliverDialog(
  dialog: MatDialog,
  delivery: Delivery,
): Observable<DeliveryProof | undefined> {
  return dialog
    .open(WorkerDeliverDialogComponent, { data: delivery, width: '560px' })
    .afterClosed();
}
