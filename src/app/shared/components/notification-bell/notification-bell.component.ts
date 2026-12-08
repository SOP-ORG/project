import { Component, computed, inject } from '@angular/core';
import { MatBadgeModule } from '@angular/material/badge';
import { MatButtonModule } from '@angular/material/button';
import { MatDividerModule } from '@angular/material/divider';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { AppNotification, NotificationType } from '../../../core/models';
import { AuthService } from '../../../core/services/auth.service';
import { NotificationFeedService } from '../../../core/services/notification-feed.service';
import { TimeAgoPipe } from '../../pipes/time-ago.pipe';

/** أيقونة لكل نوع إشعار. */
const ICONS: Partial<Record<NotificationType, string>> = {
  RequestReceived: 'inbox',
  RequestApproved: 'check_circle',
  RequestRejected: 'cancel',
  RequestCancelled: 'cancel',
  PaymentDue: 'payments',
  PaymentReceived: 'paid',
  Expired: 'timer_off',
  Delivered: 'local_shipping',
  DeliveryDue: 'local_shipping',
  ReturnDue: 'event_busy',
  ReturnRequested: 'assignment_return',
  Returned: 'assignment_returned',
  RefundIssued: 'currency_exchange',
  NewMessage: 'chat',
  ChangeProposed: 'edit_calendar',
  ChangeApplied: 'event_available',
  AccountApproved: 'verified_user',
  AccountSuspended: 'block',
  NewBusinessPending: 'store',
};

/**
 * الجرس: عدّاد غير المقروء، وآخر الإشعارات بلغة المستخدم الحالية.
 * النقر يجعل الإشعار مقروءاً ويفتح رابطه. [الدليل: NotificationBellComponent]
 */
@Component({
  selector: 'app-notification-bell',
  imports: [
    MatBadgeModule,
    MatButtonModule,
    MatDividerModule,
    MatIconModule,
    MatMenuModule,
    MatTooltipModule,
    TranslatePipe,
    TimeAgoPipe,
  ],
  template: `
    @if (auth.currentUser()) {
      <button
        mat-icon-button
        [matMenuTriggerFor]="menu"
        [matTooltip]="'notificationsUi.title' | translate"
        [attr.aria-label]="'notificationsUi.title' | translate"
      >
        <mat-icon
          aria-hidden="false"
          [matBadge]="feed.unread() || null"
          matBadgeSize="small"
          matBadgeColor="warn"
          [matBadgeDescription]="'notificationsUi.unread' | translate: { n: feed.unread() }"
          >notifications</mat-icon
        >
      </button>
      <mat-menu #menu="matMenu" class="notification-menu" xPosition="before">
        <div class="head" (click)="$event.stopPropagation()">
          <strong>{{ 'notificationsUi.title' | translate }}</strong>
          <button mat-button [disabled]="!feed.unread()" (click)="feed.markAllRead()">
            {{ 'notificationsUi.markAll' | translate }}
          </button>
        </div>
        <mat-divider />
        @for (n of latest(); track n.id) {
          <button mat-menu-item class="item" [class.unread]="!n.read" (click)="open(n)">
            <mat-icon>{{ icon(n) }}</mat-icon>
            <span class="text">
              <span class="title">{{ n.title | translate: n.params }}</span>
              <span class="body">{{ n.body | translate: n.params }}</span>
              <span class="time">{{ n.createdAt | timeAgo }}</span>
            </span>
          </button>
        } @empty {
          <p class="empty">{{ 'notificationsUi.none' | translate }}</p>
        }
      </mat-menu>
    }
  `,
  styles: `
    .head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 4px 8px 4px 16px;
    }
    .item {
      height: auto;
      min-height: 64px;
      align-items: flex-start;
      padding-block: 8px;
    }
    .item.unread {
      background: color-mix(in srgb, var(--mat-sys-primary) 8%, transparent);
    }
    .text {
      display: grid;
      gap: 2px;
      white-space: normal;
      line-height: 1.35;
    }
    .title {
      font-weight: 600;
    }
    .body {
      font-size: 13px;
    }
    .time {
      font-size: 12px;
      color: var(--mat-sys-on-surface-variant);
    }
    .empty {
      padding: 16px;
      margin: 0;
      color: var(--mat-sys-on-surface-variant);
    }
  `,
})
export class NotificationBellComponent {
  protected readonly auth = inject(AuthService);
  protected readonly feed = inject(NotificationFeedService);
  private readonly router = inject(Router);

  protected readonly latest = computed(() => this.feed.items().slice(0, 15));

  protected icon(n: AppNotification): string {
    return ICONS[n.type] ?? 'notifications';
  }

  protected open(n: AppNotification): void {
    this.feed.markRead(n).subscribe();
    void this.router.navigateByUrl(n.link);
  }
}
