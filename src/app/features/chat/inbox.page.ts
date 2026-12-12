import { Component, inject, OnInit, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { catchError, forkJoin, map, of, switchMap } from 'rxjs';
import { User } from '../../core/models';
import { UsersApiService } from '../../core/services/api';
import { AuthService } from '../../core/services/auth.service';
import { chatLink, ChatService, ThreadSummary } from '../../core/services/chat.service';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { TimeAgoPipe } from '../../shared/pipes/time-ago.pipe';

interface InboxRow extends ThreadSummary {
  name: string;
  link: string;
}

/** كل محادثات المستخدم، مرتبة بآخر رسالة. [الدليل: InboxPage] */
@Component({
  selector: 'app-inbox-page',
  imports: [RouterLink, MatIconModule, TranslatePipe, TimeAgoPipe, EmptyStateComponent],
  template: `
    <section [class]="isCustomer ? 'container page' : 'staff-inbox'">
      <h1>{{ 'chat.inbox' | translate }}</h1>
      @if (loaded()) {
        <ul class="threads">
          @for (t of rows(); track t.threadType + t.threadId) {
            <li>
              <a [routerLink]="t.link" [class.unread]="t.unread > 0">
                <mat-icon>{{ icons[t.threadType] }}</mat-icon>
                <span class="main">
                  <span class="name">{{ t.name }}</span>
                  <span class="last">
                    @if (isCustomer) {
                      {{ 'chat.about.' + t.threadType | translate }} #{{ t.threadId }} ·
                    }
                    <bdi>{{ t.last.text || ('chat.changeRequest' | translate) }}</bdi>
                  </span>
                </span>
                <span class="meta">
                  <span class="time">{{ t.last.createdAt | timeAgo }}</span>
                  @if (!isCustomer) {
                    <span class="context">{{ 'chat.about.' + t.threadType | translate }} #{{ t.threadId }}</span>
                  }
                  @if (t.unread) {
                    <span
                      class="count"
                      [attr.aria-label]="'notificationsUi.unread' | translate: { n: t.unread }"
                    >
                      {{ t.unread }}
                    </span>
                  }
                </span>
              </a>
            </li>
          } @empty {
            <app-empty-state icon="forum" message="chat.noThreads" />
          }
        </ul>
      }
    </section>
  `,
  styles: `
    .threads {
      list-style: none;
      padding: 0;
      margin: var(--space-4) 0;
      display: grid;
      gap: var(--space-2);
    }
    a {
      display: flex;
      align-items: center;
      gap: var(--space-3);
      padding: var(--space-3) var(--space-4);
      border-radius: var(--radius);
      background: var(--surface);
      color: inherit;
      text-decoration: none;
    }
    a:hover {
      background: var(--neutral-soft);
    }
    a.unread .name,
    a.unread .last {
      font-weight: 700;
    }
    .main {
      flex: 1;
      min-width: 0;
      display: grid;
    }
    .last {
      color: var(--muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .meta {
      display: grid;
      justify-items: end;
      gap: var(--space-1);
    }
    .staff-inbox .threads {
      gap: 12px;
    }
    .staff-inbox a {
      padding: 16px 18px;
      gap: 14px;
    }
    .staff-inbox .main {
      gap: 4px;
    }
    .staff-inbox .name {
      font-weight: 750;
    }
    .staff-inbox .last {
      font-size: 0.875rem;
      font-weight: 400;
    }
    .context {
      font-size: 0.75rem;
      color: var(--muted);
      overflow-wrap: anywhere;
    }
    .staff-inbox .meta {
      flex: 0 1 25%;
      text-align: end;
    }
    .time {
      font-size: var(--fs-2xs);
      color: var(--muted);
    }
    .count {
      min-width: 20px;
      padding: 0 var(--space-2);
      border-radius: 10px;
      text-align: center;
      font-size: var(--fs-2xs);
      background: var(--primary);
      color: var(--on-primary);
    }
  `,
})
export class InboxPage implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly chat = inject(ChatService);
  private readonly usersApi = inject(UsersApiService);

  protected readonly rows = signal<InboxRow[]>([]);
  protected readonly loaded = signal(false);
  protected readonly isCustomer = this.auth.currentUser()?.role === 'Customer';
  protected readonly icons: Record<ThreadSummary['threadType'], string> = {
    order: 'shopping_bag',
    rental: 'inventory_2',
    booking: 'event',
    rfq: 'request_quote',
  };

  ngOnInit(): void {
    const me = this.auth.currentUser();
    if (!me) return;
    this.chat
      .inbox(me.id)
      .pipe(
        switchMap((threads) => {
          const ids = [...new Set(threads.map((t) => t.otherId))];
          if (!ids.length) return of({ threads, users: [] as (User | null)[] });
          return forkJoin(
            ids.map((id) => this.usersApi.getById(id).pipe(catchError(() => of(null)))),
          ).pipe(map((users) => ({ threads, users })));
        }),
      )
      .subscribe({
        next: ({ threads, users }) => {
          const byId = new Map(users.filter((u) => !!u).map((u) => [u!.id, u!]));
          this.rows.set(
            threads.map((t) => {
              const u = byId.get(t.otherId);
              return {
                ...t,
                name: u?.business?.name || u?.fullName || '—',
                link: chatLink(t.threadType, t.threadId),
              };
            }),
          );
          this.loaded.set(true);
        },
        error: () => this.loaded.set(true),
      });
  }
}
