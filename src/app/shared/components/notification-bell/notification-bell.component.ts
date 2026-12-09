import { Component, computed, inject } from '@angular/core';
import { MatBadgeModule } from '@angular/material/badge';
import { MatButtonModule } from '@angular/material/button';
import { MatDividerModule } from '@angular/material/divider';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { AppNotification } from '../../../core/models';
import { AuthService } from '../../../core/services/auth.service';
import { NotificationFeedService } from '../../../core/services/notification-feed.service';
import { notificationIcon } from '../../../core/utils/notification.utils';
import { TimeAgoPipe } from '../../pipes/time-ago.pipe';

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
    RouterLink,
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
        <mat-divider />
        <a mat-menu-item routerLink="/me/notifications">
          <mat-icon>list</mat-icon>
          <span>{{ 'notificationsUi.viewAll' | translate }}</span>
        </a>
      </mat-menu>
    }
  `,
  styles: `
    .head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-2);
      padding: var(--space-1) var(--space-2) var(--space-1) var(--space-4);
    }
    .item {
      height: auto;
      min-height: 64px;
      align-items: flex-start;
      padding-block: var(--space-2);
    }
    .item.unread {
      background: var(--primary-soft);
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
      font-size: var(--fs-xs);
    }
    .time {
      font-size: var(--fs-2xs);
      color: var(--muted);
    }
    .empty {
      padding: var(--space-4);
      margin: 0;
      color: var(--muted);
    }
  `,
})
export class NotificationBellComponent {
  protected readonly auth = inject(AuthService);
  protected readonly feed = inject(NotificationFeedService);
  private readonly router = inject(Router);

  protected readonly latest = computed(() => this.feed.items().slice(0, 15));

  protected icon(n: AppNotification): string {
    return notificationIcon(n.type);
  }

  protected open(n: AppNotification): void {
    this.feed.markRead(n).subscribe();
    void this.router.navigateByUrl(n.link);
  }
}
