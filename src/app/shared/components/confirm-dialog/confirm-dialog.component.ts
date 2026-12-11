import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule } from '@angular/material/dialog';
import { TranslatePipe } from '@ngx-translate/core';
import { Observable, map } from 'rxjs';

export interface ConfirmDialogData {
  /** مفاتيح ترجمة. */
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  /** يلوّن زر التأكيد بالأحمر (حذف، إلغاء طلب...). */
  danger?: boolean;
  params?: Record<string, unknown>;
}

/** تأكيد الحذف والإلغاء ومغادرة النموذج. */
@Component({
  selector: 'app-confirm-dialog',
  imports: [MatDialogModule, MatButtonModule, TranslatePipe],
  template: `
    <h2 mat-dialog-title>{{ data.title | translate: data.params }}</h2>
    <mat-dialog-content>{{ data.message | translate: data.params }}</mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button [mat-dialog-close]="false">
        {{ data.cancelText ?? 'common.cancel' | translate }}
      </button>
      <button
        mat-flat-button
        [class.danger]="data.danger"
        [mat-dialog-close]="true"
        cdkFocusInitial
      >
        {{ data.confirmText ?? 'common.confirm' | translate }}
      </button>
    </mat-dialog-actions>
  `,
  styles: `
    .danger {
      background-color: var(--danger);
      color: var(--on-danger);
    }
  `,
})
export class ConfirmDialogComponent {
  protected readonly data = inject<ConfirmDialogData>(MAT_DIALOG_DATA);
}

/** يفتح نافذة التأكيد ويعيد true عند التأكيد. */
export function openConfirmDialog(dialog: MatDialog, data: ConfirmDialogData): Observable<boolean> {
  return dialog
    .open(ConfirmDialogComponent, { data, width: '420px', autoFocus: 'dialog' })
    .afterClosed()
    .pipe(map((result) => result === true));
}
