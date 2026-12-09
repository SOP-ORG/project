import { Component, computed, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import { Delivery, DeliveryStatus } from '../../../core/models';
import { TRACKING_STEPS } from '../../../core/utils/delivery.utils';
import { LocalDatePipe } from '../../pipes/local-date.pipe';

interface Step {
  status: DeliveryStatus;
  at?: string;
  state: 'done' | 'current' | 'todo';
}

/**
 * تتبع الطلب كخطوات: بانتظار الشركة ← مقبول ← عامل ← استلام ← في الطريق ← تسليم.
 * الأوقات من سجل المهمة. الرفض والإلغاء يظهران كتنبيه بدل الخطوات المتبقية.
 */
@Component({
  selector: 'app-delivery-tracker',
  imports: [MatIconModule, TranslatePipe, LocalDatePipe],
  template: `
    <ol class="steps" [attr.aria-label]="'delivery.trackingTitle' | translate">
      @for (s of steps(); track s.status) {
        <li [class]="s.state">
          <span class="dot"
            ><mat-icon>{{ icon(s) }}</mat-icon></span
          >
          <span class="text">
            <b>{{
              (delivery().purpose === 'pickup' ? 'delivery.trackPickup_' : 'delivery.track_') +
                s.status | translate
            }}</b>
            @if (s.at) {
              <small>{{ s.at | localDate: 'dateTime' }}</small>
            }
          </span>
        </li>
      }
    </ol>
    @if (delivery().proofPhoto; as proof) {
      <div class="proof">
        <b>{{ 'delivery.proofPhotos' | translate }}</b>
        <div class="photos">
          <a [href]="proof" target="_blank" rel="noopener">
            <img [src]="proof" [alt]="'delivery.proofPhoto' | translate" />
          </a>
          @if (delivery().setupPhoto; as setup) {
            <a [href]="setup" target="_blank" rel="noopener">
              <img [src]="setup" [alt]="'delivery.setupPhoto' | translate" />
            </a>
          }
        </div>
      </div>
    }
    @if (delivery().status === 'Rejected' || delivery().status === 'Cancelled') {
      <p class="alert" role="status">
        {{ 'delivery.status_' + delivery().status | translate }}
        @if (delivery().rejectReason) {
          — {{ delivery().rejectReason }}
        }
      </p>
    }
  `,
  styles: `
    .steps {
      display: grid;
      gap: 0;
      margin: 8px 0;
      padding: 0;
      list-style: none;
    }
    li {
      position: relative;
      display: flex;
      align-items: flex-start;
      gap: 10px;
      padding-bottom: 14px;
      color: var(--muted);
    }
    li:not(:last-child)::before {
      content: '';
      position: absolute;
      inset-inline-start: 11px;
      top: 24px;
      bottom: 0;
      width: 2px;
      background: var(--border);
    }
    li.done:not(:last-child)::before {
      background: var(--success);
    }
    .dot {
      display: grid;
      place-items: center;
      flex-shrink: 0;
      width: 24px;
      height: 24px;
      border-radius: 50%;
      border: 2px solid var(--border);
      background: var(--surface);
    }
    .dot mat-icon {
      width: 16px;
      height: 16px;
      font-size: 14px;
      line-height: 16px;
    }
    li.done .dot {
      border-color: var(--success);
      background: var(--success);
      color: var(--surface);
    }
    li.current .dot {
      border-color: var(--primary);
      color: var(--primary);
    }
    li.current,
    li.done {
      color: inherit;
    }
    .text {
      display: grid;
      gap: 2px;
    }
    small {
      color: var(--muted);
    }
    .proof {
      display: grid;
      gap: 6px;
    }
    .photos {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .photos img {
      width: 96px;
      height: 96px;
      object-fit: cover;
      border-radius: var(--radius);
      border: 1px solid var(--border);
    }
    .alert {
      margin: 0;
      color: var(--danger);
    }
  `,
})
export class DeliveryTrackerComponent {
  readonly delivery = input.required<Delivery>();

  protected readonly steps = computed<Step[]>(() => {
    const d = this.delivery();
    const base = TRACKING_STEPS;
    const reached = new Map((d.history ?? []).map((h) => [h.status, h.at]));
    if (!reached.has('Requested')) reached.set('Requested', d.createdAt);
    // الرفض يعيد المهمة للبداية: الخطوة الحالية هي آخر ما بلغته المهمة فعلاً.
    const index = d.status === 'Rejected' || d.status === 'Cancelled' ? 0 : base.indexOf(d.status);
    const current = d.status === 'Delivered' ? base.length : Math.max(index, 0);
    return base.map((status, i) => ({
      status,
      at: i <= current ? reached.get(status) : undefined,
      state: i < current ? 'done' : i === current ? 'current' : 'todo',
    }));
  });

  protected icon(s: Step): string {
    if (s.state === 'done') return 'check';
    return s.state === 'current' ? 'radio_button_checked' : '';
  }
}
