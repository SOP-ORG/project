import { Component, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { TranslatePipe } from '@ngx-translate/core';
import { BarcodeFormat } from '@zxing/library';
import { ZXingScannerModule } from '@zxing/ngx-scanner';

/**
 * التحقق من المعدات بمسح رمز QR الخاص بالمنتج (أو كتابته يدوياً إن لم تتوفر كاميرا).
 * يُخرج verified عند تطابق الرمز مع expected. [الدليل: الميزة 23 — المسح عند التسليم والإرجاع]
 */
@Component({
  selector: 'app-qr-verify',
  imports: [
    FormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    TranslatePipe,
    ZXingScannerModule,
  ],
  template: `
    @if (ok()) {
      <p class="ok"><mat-icon>verified</mat-icon>{{ 'qr.verified' | translate }}</p>
    } @else {
      @if (scanning()) {
        <zxing-scanner
          [formats]="formats"
          (scanSuccess)="check($event)"
          (camerasNotFound)="noCamera()"
          (permissionResponse)="$event || noCamera()"
        />
        <button mat-button type="button" (click)="scanning.set(false)">
          {{ 'common.cancel' | translate }}
        </button>
      } @else {
        <button mat-stroked-button type="button" (click)="scanning.set(true)">
          <mat-icon>qr_code_scanner</mat-icon>{{ 'qr.scan' | translate }}
        </button>
      }
      <mat-form-field appearance="outline" class="manual">
        <mat-label>{{ 'qr.manual' | translate }}</mat-label>
        <input matInput dir="ltr" [(ngModel)]="manual" (keyup.enter)="check(manual)" />
        <button
          mat-icon-button
          matSuffix
          type="button"
          [attr.aria-label]="'qr.check' | translate"
          (click)="check(manual)"
        >
          <mat-icon>check</mat-icon>
        </button>
      </mat-form-field>
      @if (error(); as e) {
        <p class="danger small">{{ e | translate }}</p>
      }
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: var(--space-2);
    }
    zxing-scanner {
      max-width: 320px;
    }
    .ok {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      color: var(--success);
      font-weight: 600;
    }
    .manual {
      max-width: 320px;
    }
  `,
})
export class QrVerifyComponent {
  readonly expected = input.required<string>();
  readonly verified = output<void>();

  protected readonly formats = [BarcodeFormat.QR_CODE];
  protected readonly scanning = signal(false);
  protected readonly ok = signal(false);
  protected readonly error = signal<string | null>(null);
  protected manual = '';

  protected check(code: string): void {
    if (code.trim() && code.trim() === this.expected().trim()) {
      this.ok.set(true);
      this.scanning.set(false);
      this.error.set(null);
      this.verified.emit();
    } else {
      this.error.set('errors.flow.QR_MISMATCH');
    }
  }

  protected noCamera(): void {
    this.scanning.set(false);
    this.error.set('qr.noCamera');
  }
}
