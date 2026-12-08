import { inject } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { CanDeactivateFn } from '@angular/router';
import { openConfirmDialog } from '../../shared/components/confirm-dialog/confirm-dialog.component';

/** تطبّقه صفحات النماذج التي تحتاج تحذيراً قبل المغادرة. */
export interface HasUnsavedChanges {
  hasUnsavedChanges(): boolean;
}

/** يحذّر عند مغادرة نموذج لم يُحفظ. */
export const unsavedChangesGuard: CanDeactivateFn<HasUnsavedChanges> = (component) => {
  if (!component?.hasUnsavedChanges?.()) return true;
  return openConfirmDialog(inject(MatDialog), {
    title: 'common.unsavedTitle',
    message: 'common.unsavedMessage',
    confirmText: 'common.leave',
    danger: true,
  });
};
