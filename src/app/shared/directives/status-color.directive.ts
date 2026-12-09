import { computed, Directive, input } from '@angular/core';

export type StatusTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

/** لون كل حالة (طلبات، حسابات، RFQ، عروض). مُصدَّرة للاختبار ولـ StatusBadgeComponent. */
export function statusTone(status: string | null | undefined): StatusTone {
  switch (status) {
    case 'Confirmed':
    case 'Delivered':
    case 'Returned':
    case 'Completed':
    case 'Approved':
    case 'Accepted':
    case 'Awarded':
      return 'success';
    case 'Pending':
    case 'AwaitingPayment':
    case 'EarlyReturnRequested':
    case 'Submitted':
    case 'Open':
      return 'warning';
    case 'Rejected':
    case 'Expired':
    case 'Cancelled':
    case 'Suspended':
      return 'danger';
    case 'Closed':
      return 'neutral';
    default:
      return 'info';
  }
}

/** يلوّن شارة الحالة: <span [appStatusColor]="order.status">. الألوان من متغيرات _themes.scss. */
@Directive({
  selector: '[appStatusColor]',
  host: { '[class]': 'toneClass()' },
})
export class StatusColorDirective {
  readonly appStatusColor = input<string | null | undefined>();
  protected readonly toneClass = computed(
    () => `status-tone status-${statusTone(this.appStatusColor())}`,
  );
}
