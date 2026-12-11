import { inject, Injectable } from '@angular/core';
import { MatSnackBar } from '@angular/material/snack-bar';
import { TranslateService } from '@ngx-translate/core';
import { LanguageService } from './language.service';
import { SuccessToastComponent } from '../../shared/components/success-toast/success-toast.component';

type ToastKind = 'success' | 'error' | 'info';

/** رسائل النجاح والخطأ فوق MatSnackBar. تستقبل مفتاح ترجمة، لا نصاً ثابتاً. */
@Injectable({ providedIn: 'root' })
export class ToastService {
  private readonly snackBar = inject(MatSnackBar);
  private readonly translate = inject(TranslateService);
  private readonly language = inject(LanguageService);

  success(key: string, params?: Record<string, unknown>): void {
    // النجاح بطاقة واضحة أعلى الشاشة، لا شريطاً صغيراً في أسفلها.
    const duration = 4000;
    this.snackBar.openFromComponent(SuccessToastComponent, {
      data: { message: this.translate.instant(key, params), duration },
      duration,
      direction: this.language.dir(),
      panelClass: 'toast-card',
      horizontalPosition: 'center',
      verticalPosition: 'top',
    });
  }

  error(key: string, params?: Record<string, unknown>): void {
    this.show('error', key, params, 6000);
  }

  info(key: string, params?: Record<string, unknown>): void {
    this.show('info', key, params);
  }

  /** رسالة بزر «تراجع» يستدعي onUndo إن ضُغط قبل اختفائها. */
  undoable(key: string, onUndo: () => void): void {
    this.snackBar
      .open(this.translate.instant(key), this.translate.instant('common.undo'), {
        duration: 6000,
        direction: this.language.dir(),
        panelClass: 'toast-info',
        horizontalPosition: 'center',
        verticalPosition: 'bottom',
      })
      .onAction()
      .subscribe(onUndo);
  }

  private show(kind: ToastKind, key: string, params?: Record<string, unknown>, duration = 4000) {
    this.snackBar.open(
      this.translate.instant(key, params),
      this.translate.instant('common.close'),
      {
        duration,
        direction: this.language.dir(),
        panelClass: `toast-${kind}`,
        horizontalPosition: 'center',
        verticalPosition: 'bottom',
      },
    );
  }
}
