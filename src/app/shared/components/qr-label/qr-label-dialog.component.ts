import { Component, ElementRef, inject, viewChild } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import { QRCodeComponent } from 'angularx-qrcode';

export interface QrLabelData {
  code: string;
  name: string;
}

/**
 * ملصق QR للمنتج: يُطبع ويُلصق على المعدات، ويُمسح عند التسليم والإرجاع. [الدليل: الميزة 23]
 * الطباعة تفتح نافذة فيها الملصق وحده، فلا تُطبع بقية الصفحة.
 */
@Component({
  selector: 'app-qr-label-dialog',
  imports: [MatDialogModule, MatButtonModule, MatIconModule, TranslatePipe, QRCodeComponent],
  template: `
    <h2 mat-dialog-title>{{ 'listing.qrTitle' | translate }}</h2>
    <mat-dialog-content>
      <div class="label" #label>
        <qrcode
          [qrdata]="data.code"
          [width]="220"
          errorCorrectionLevel="M"
          elementType="img"
          [alt]="data.code"
        />
        <strong>{{ data.name }}</strong>
        <code dir="ltr">{{ data.code }}</code>
      </div>
      <p class="muted small">{{ 'listing.qrHint' | translate }}</p>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>{{ 'common.close' | translate }}</button>
      <button mat-stroked-button (click)="download()">
        <mat-icon>download</mat-icon>{{ 'listing.download' | translate }}
      </button>
      <button mat-flat-button (click)="print()">
        <mat-icon>print</mat-icon>{{ 'listing.print' | translate }}
      </button>
    </mat-dialog-actions>
  `,
  styles: `
    mat-dialog-actions {
      --mat-button-filled-container-color: var(--accent-ink);
      --mat-button-filled-label-text-color: white;
      --mat-button-text-label-text-color: var(--accent-ink);
      --mat-button-outlined-label-text-color: var(--accent-ink);
      --mat-button-outlined-outline-color: var(--accent-ink);
    }

    .label {
      display: grid;
      justify-items: center;
      gap: 6px;
      padding: 16px;
      background: #fff;
      color: #000;
      border-radius: 12px;
    }
    code {
      font-size: 13px;
    }
    .small {
      font-size: 12px;
      text-align: center;
    }
  `,
})
export class QrLabelDialogComponent {
  protected readonly data = inject<QrLabelData>(MAT_DIALOG_DATA);
  private readonly label = viewChild.required<ElementRef<HTMLElement>>('label');

  private imageUrl(): string | null {
    return this.label().nativeElement.querySelector('img')?.src ?? null;
  }

  protected download(): void {
    const url = this.imageUrl();
    if (!url) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = `${this.data.code}.png`;
    a.click();
  }

  protected print(): void {
    const url = this.imageUrl();
    const w = url ? window.open('', '_blank', 'width=420,height=520') : null;
    if (!w || !url) return;
    const doc = w.document;
    doc.title = this.data.code;
    const box = doc.createElement('div');
    box.style.cssText = 'text-align:center;font-family:sans-serif;padding:24px';
    const img = doc.createElement('img');
    img.src = url;
    img.width = 220;
    const name = doc.createElement('p');
    name.textContent = this.data.name; // textContent: لا HTML من بيانات المستخدم
    const code = doc.createElement('p');
    code.textContent = this.data.code;
    code.style.fontFamily = 'monospace';
    box.append(img, name, code);
    doc.body.append(box);
    img.onload = () => {
      w.focus();
      w.print();
    };
  }
}

export function openQrLabel(dialog: MatDialog, data: QrLabelData): void {
  dialog.open(QrLabelDialogComponent, { data, width: '400px', maxWidth: '96vw', panelClass: 'product-editor-theme' });
}
