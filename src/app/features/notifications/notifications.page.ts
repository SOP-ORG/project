import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatIconModule } from '@angular/material/icon';
import { Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { AppNotification } from '../../core/models';
import { NotificationFeedService } from '../../core/services/notification-feed.service';
import {
  filterNotifications,
  groupNotificationsByDay,
  NotificationFilter,
  notificationIcon,
} from '../../core/utils/notification.utils';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { TimeAgoPipe } from '../../shared/pipes/time-ago.pipe';

/** عدد الإشعارات المعروضة في كل دفعة. */
const PAGE_SIZE = 20;

/**
 * كل إشعارات المستخدم، لكل الأدوار. تقرأ من NotificationFeedService (نفس Polling الجرس)،
 * فلا طلبات إضافية. النقر يجعل الإشعار مقروءاً ويفتح رابطه. [الدليل: /me/notifications]
 */
@Component({
  selector: 'app-notifications-page',
  imports: [
    MatButtonModule,
    MatButtonToggleModule,
    MatIconModule,
    TranslatePipe,
    TimeAgoPipe,
    EmptyStateComponent,
  ],
  template: `
    <section class="container page">
      <header class="head">
        <h1>{{ 'notificationsUi.title' | translate }}</h1>
        <button mat-stroked-button [disabled]="!feed.unread()" (click)="feed.markAllRead()">
          <mat-icon>done_all</mat-icon>
          {{ 'notificationsUi.markAll' | translate }}
        </button>
      </header>

      <mat-button-toggle-group
        [value]="filter()"
        (change)="setFilter($event.value)"
        [attr.aria-label]="'notificationsUi.filter' | translate"
      >
        <mat-button-toggle value="all">{{ 'notificationsUi.all' | translate }}</mat-button-toggle>
        <mat-button-toggle value="unread">
          {{ 'notificationsUi.unreadOnly' | translate }}
          @if (feed.unread()) {
            ({{ feed.unread() }})
          }
        </mat-button-toggle>
      </mat-button-toggle-group>

      @for (g of groups(); track g.day) {
        <h2 class="day">{{ 'notificationsUi.day.' + g.day | translate }}</h2>
        <ul class="list">
          @for (n of g.items; track n.id) {
            <li>
              <button type="button" class="item" [class.unread]="!n.read" (click)="open(n)">
                <mat-icon class="icon">{{ icon(n) }}</mat-icon>
                <span class="text">
                  <span class="title">{{ n.title | translate: n.params }}</span>
                  <span class="body">{{ n.body | translate: n.params }}</span>
                </span>
                <span class="meta">
                  <span class="time">{{ n.createdAt | timeAgo }}</span>
                  @if (!n.read) {
                    <span class="dot" [attr.aria-label]="'notificationsUi.new' | translate"></span>
                  }
                </span>
              </button>
            </li>
          }
        </ul>
      } @empty {
        <app-empty-state
          icon="notifications_off"
          [message]="filter() === 'unread' ? 'notificationsUi.noneUnread' : 'notificationsUi.none'"
        />
      }

      @if (visible().length < filtered().length) {
        <div class="more">
          <button mat-button (click)="limit.set(limit() + pageSize)">
            {{ 'notificationsUi.showMore' | translate }}
          </button>
        </div>
      }
    </section>
  `,
  styles: `
    .head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-3);
      flex-wrap: wrap;
    }
    .day {
      margin: var(--space-6) 0 var(--space-2);
      font-size: var(--fs-sm);
      font-weight: 600;
      color: var(--muted);
    }
    .list {
      list-style: none;
      padding: 0;
      margin: 0;
      display: grid;
      gap: var(--space-2);
    }
    .item {
      width: 100%;
      display: flex;
      align-items: flex-start;
      gap: var(--space-3);
      padding: var(--space-3) var(--space-4);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--surface);
      color: var(--text);
      font: inherit;
      text-align: start;
      cursor: pointer;
    }
    .item:hover {
      border-color: var(--primary);
    }
    .item.unread {
      background: var(--info-soft);
    }
    .item.unread .title {
      font-weight: 700;
    }
    .icon {
      color: var(--primary);
      flex-shrink: 0;
    }
    .text {
      flex: 1;
      min-width: 0;
      display: grid;
      gap: 2px;
      line-height: 1.4;
    }
    .title {
      font-weight: 600;
    }
    .body {
      font-size: var(--fs-sm);
      color: var(--muted);
    }
    .meta {
      display: grid;
      justify-items: end;
      gap: var(--space-2);
      flex-shrink: 0;
    }
    .time {
      font-size: var(--fs-2xs);
      color: var(--muted);
    }
    .dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--primary);
    }
    .more {
      display: flex;
      justify-content: center;
      margin-top: var(--space-4);
    }
  `,
})
export class NotificationsPage {
  protected readonly feed = inject(NotificationFeedService);
  private readonly router = inject(Router);

  protected readonly pageSize = PAGE_SIZE;
  protected readonly filter = signal<NotificationFilter>('all');
  protected readonly limit = signal(PAGE_SIZE);

  protected readonly filtered = computed(() =>
    filterNotifications(this.feed.items(), this.filter()),
  );
  protected readonly visible = computed(() => this.filtered().slice(0, this.limit()));
  protected readonly groups = computed(() => groupNotificationsByDay(this.visible()));

  constructor() {
    // البيانات من الـ Polling، لكن نجلب الآن حتى لا ينتظر المستخدم 20 ثانية.
    this.feed.refresh();
  }

  protected setFilter(value: NotificationFilter): void {
    this.filter.set(value);
    this.limit.set(PAGE_SIZE);
  }

  protected icon(n: AppNotification): string {
    return notificationIcon(n.type);
  }

  protected open(n: AppNotification): void {
    this.feed.markRead(n).subscribe();
    void this.router.navigateByUrl(n.link);
  }
}
