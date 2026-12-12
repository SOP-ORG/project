import { Component, computed, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TranslatePipe } from '@ngx-translate/core';
import { Delivery, DeliveryStatus } from '../../../core/models';
import { TRACKING_STEPS } from '../../../core/utils/delivery.utils';
import { LocalDatePipe } from '../../pipes/local-date.pipe';

interface Step {
  status: DeliveryStatus;
  at?: string;
  state: 'done' | 'current' | 'todo';
}

const STEP_ICONS: Partial<Record<DeliveryStatus, string>> = {
  Requested: 'receipt_long',
  Accepted: 'handshake',
  Assigned: 'person',
  PickedUp: 'inventory_2',
  OnTheWay: 'local_shipping',
  Delivered: 'home',
};

/**
 * تتبع الطلب كخطوات: بانتظار الشركة ← مقبول ← عامل ← استلام ← في الطريق ← تسليم.
 * الأوقات من سجل المهمة. الرفض والإلغاء يظهران كتنبيه بدل الخطوات المتبقية.
 */
@Component({
  selector: 'app-delivery-tracker',
  imports: [MatIconModule, MatTooltipModule, TranslatePipe, LocalDatePipe],
  template: `
    <ol class="steps" [class.compact]="compact()" [attr.aria-label]="'delivery.trackingTitle' | translate">
      @for (s of steps(); track s.status) {
        @let description = ((delivery().purpose === 'pickup' ? 'delivery.trackPickup_' : 'delivery.track_') + s.status) | translate;
        <li [class]="s.state"
          [attr.tabindex]="compact() ? 0 : null"
          [attr.aria-current]="s.state === 'current' ? 'step' : null"
          [matTooltipDisabled]="!compact()"
          [matTooltip]="description + (s.at ? ' · ' + (s.at | localDate: 'dateTime') : '')">
          <span class="dot"
            ><mat-icon>{{ icon(s) }}</mat-icon></span
          >
          <span class="text">
            <b>{{ compact() ? (('companyPreview.stage_' + s.status) | translate) : description }}</b>
            @if (s.at && !compact()) {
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
    @if (delivery().status === 'Cancelled') {
      <p class="alert" role="status">
        {{ 'delivery.status_' + delivery().status | translate }}
      </p>
    }
  `,
  styles: `
    .steps {
      /* لون المراحل المنجزة من ألوان العلامة. */
      --step: var(--brand-wine);
      display: grid;
      margin: var(--space-2) 0;
      padding: 0;
      list-style: none;
    }
    :host-context(html.dark) .steps {
      --step: var(--brand-rose);
    }
    li {
      position: relative;
      display: flex;
      align-items: flex-start;
      gap: var(--space-3);
      padding-bottom: var(--space-4);
      color: var(--muted);
    }
    /* الخط يصل بين مركزي الدائرتين، وتغطي الدائرتان طرفيه. */
    li:not(:last-child)::before {
      content: '';
      position: absolute;
      inset-inline-start: 15px;
      top: 16px;
      bottom: -16px;
      width: 3px;
      border-radius: 3px;
      background: var(--border);
    }
    li.done:not(:last-child)::before {
      background: var(--step);
    }
    .dot {
      position: relative;
      z-index: 1;
      display: grid;
      place-items: center;
      flex-shrink: 0;
      box-sizing: border-box;
      width: 34px;
      height: 34px;
      border-radius: 50%;
      border: 2px solid var(--border);
      background: var(--surface-solid);
      color: var(--muted);
      transition: transform 0.25s;
    }
    .dot mat-icon {
      width: 18px;
      height: 18px;
      font-size: 18px;
      line-height: 18px;
    }
    li.done .dot {
      border-color: var(--step);
      background: var(--step);
      color: var(--brand-white);
    }
    li.current .dot {
      border-color: var(--step);
      color: var(--step);
      box-shadow: 0 0 0 5px color-mix(in srgb, var(--step) 18%, transparent);
      animation: pulse 2s ease-in-out infinite;
    }
    :host-context(html.dark) li.current .dot {
      color: var(--brand-white);
    }
    @keyframes pulse {
      50% {
        box-shadow: 0 0 0 9px color-mix(in srgb, var(--step) 6%, transparent);
      }
    }
    li:hover .dot {
      transform: scale(1.1);
    }
    li.current,
    li.done {
      color: inherit;
    }
    li.current b {
      font-weight: 700;
    }
    .text {
      display: grid;
      gap: 2px;
    }
    small {
      color: var(--muted);
    }
    /* أعمدة متساوية، فتتساوى المسافات والخطوط. */
    .steps.compact {
      grid-template-columns: repeat(6, minmax(68px, 1fr));
      overflow-x: auto;
      padding: 10px 0 6px;
    }
    .compact li {
      flex-direction: column;
      align-items: center;
      gap: 8px;
      min-inline-size: 0;
      padding: 0 0 4px;
      text-align: center;
      font-size: 0.75rem;
    }
    .compact li:not(:last-child)::before {
      inset-inline-start: 50%;
      top: 16px;
      bottom: auto;
      width: 100%;
      height: 3px;
    }
    .compact li:focus-visible {
      outline: 1px solid var(--step);
      outline-offset: -1px;
      border-radius: var(--radius-sm);
    }
    @media (prefers-reduced-motion: reduce) {
      li.current .dot {
        animation: none;
      }
      .dot {
        transition: none;
      }
    }
    .proof {
      display: grid;
      gap: var(--space-2);
    }
    .photos {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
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
  readonly compact = input(false);

  protected readonly steps = computed<Step[]>(() => {
    const d = this.delivery();
    const base = TRACKING_STEPS;
    const reached = new Map((d.history ?? []).map((h) => [h.status, h.at]));
    if (!reached.has('Requested')) reached.set('Requested', d.createdAt);
    const index = d.status === 'Cancelled' ? 0 : base.indexOf(d.status);
    const current = d.status === 'Delivered' ? base.length : Math.max(index, 0);
    return base.map((status, i) => ({
      status,
      at: i <= current ? reached.get(status) : undefined,
      state: i < current ? 'done' : i === current ? 'current' : 'todo',
    }));
  });

  /** أيقونة لكل مرحلة، والمنجزة تتحوّل إلى علامة صح. */
  protected icon(s: Step): string {
    return s.state === 'done' ? 'check' : (STEP_ICONS[s.status] ?? 'circle');
  }
}
