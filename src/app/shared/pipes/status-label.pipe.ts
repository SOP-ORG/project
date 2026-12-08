import { inject, Pipe, PipeTransform } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';

/** يحوّل الحالة إلى نص مترجم: AwaitingPayment ← «بانتظار الدفع». يعمل لحالات الطلبات والحسابات و RFQ. */
@Pipe({ name: 'statusLabel', pure: false })
export class StatusLabelPipe implements PipeTransform {
  private readonly translate = inject(TranslateService);

  transform(status: string | null | undefined): string {
    return status ? this.translate.instant(`status.${status}`) : '';
  }
}
