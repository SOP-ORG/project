import { Component, computed, effect, inject, OnInit, signal, untracked } from '@angular/core';
import { SecretaryActionsService } from '../../../core/services/secretary-actions.service';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { Observable } from 'rxjs';
import { Role, User } from '../../../core/models';
import { AccountAdminService } from '../../../core/services/account-admin.service';
import { UsersApiService } from '../../../core/services/api';
import { AuthService } from '../../../core/services/auth.service';
import { LanguageService } from '../../../core/services/language.service';
import { matchesText } from '../../../core/services/catalog.service';
import { ToastService } from '../../../core/services/toast.service';
import { openConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge.component';
import {
  KitHeroComponent,
  KitKpi,
  KitPagerComponent,
  KitToolbarComponent,
} from '../../../shared/admin-kit';
import { LocalDatePipe } from '../../../shared/pipes/local-date.pipe';
import { initials, ROLE_ICONS, ROLE_TONES } from './user-display';

type RoleFilter = Role | 'All';
type StatusFilter = 'All' | 'Approved' | 'Pending' | 'Suspended';
const PAGE = 8;

/**
 * كل المستخدمين: بطاقات أرقام، بحث وفلترة بالدور والحالة، جدول مرقّم، وتعليق الحساب أو إعادة تفعيله من قائمة الإجراءات.
 * اعتماد الشركات والمزوّدين الجدد في /admin/businesses. لا يُعلَّق حساب أدمن. [الدليل: ManageUsersPage]
 */
@Component({
  selector: 'app-manage-users-page',
  imports: [
    RouterLink,
    MatIconModule,
    MatMenuModule,
    TranslatePipe,
    LocalDatePipe,
    StatusBadgeComponent,
    EmptyStateComponent,
    KitHeroComponent,
    KitToolbarComponent,
    KitPagerComponent,
  ],
  template: `
    <app-kit-hero
      [title]="'sidebar.users' | translate"
      [subtitle]="'admin.usersSubtitle' | translate"
      [kpis]="kpis()"
    />

    <app-kit-toolbar
      [placeholder]="'common.search' | translate"
      [q]="q()"
      (qChange)="setQuery($event)"
    >
      <label class="kit-select">
        <span>{{ 'admin.filterRole' | translate }}</span>
        <select [value]="role()" (change)="setRole($any($event.target).value)">
          @for (r of roles; track r) {
            <option [value]="r">
              {{ (r === 'All' ? 'common.all' : 'role.' + r) | translate }}
            </option>
          }
        </select>
      </label>
      <label class="kit-select">
        <span>{{ 'admin.filterStatus' | translate }}</span>
        <select [value]="status()" (change)="setStatus($any($event.target).value)">
          @for (st of statuses; track st) {
            <option [value]="st">
              {{ (st === 'All' ? 'common.all' : 'status.' + st) | translate }}
            </option>
          }
        </select>
      </label>
    </app-kit-toolbar>

    @if (loaded()) {
      <section
        class="kit-table kit-glass"
        role="table"
        style="--cols: 1.7fr 1.5fr 2fr 1.2fr 1.1fr 1fr 104px"
      >
        <div class="kit-row head" role="row">
          <span role="columnheader">{{ 'admin.colUser' | translate }}</span>
          <span role="columnheader">{{ 'admin.colRole' | translate }}</span>
          <span role="columnheader">{{ 'admin.colEmail' | translate }}</span>
          <span role="columnheader">{{ 'admin.colPhone' | translate }}</span>
          <span role="columnheader">{{ 'admin.colJoined' | translate }}</span>
          <span role="columnheader">{{ 'admin.colStatus' | translate }}</span>
          <span role="columnheader" class="end">{{ 'admin.colActions' | translate }}</span>
        </div>

        @for (u of visible(); track u.id) {
          <div class="kit-row" role="row">
            <span class="kit-cell user" role="cell">
              <span class="kit-avatar kit-tint" [class]="tone(u.role)">{{
                initials(u.fullName)
              }}</span>
              <span class="name">
                <a class="name-link" [routerLink]="['/admin/users', u.id]">{{ u.fullName }}</a>
                @if (u.business?.name) {
                  <small>{{ u.business!.name }}</small>
                }
              </span>
            </span>
            <span class="kit-cell" role="cell">
              <span class="kit-pill"
                ><mat-icon aria-hidden="true">{{ roleIcon(u.role) }}</mat-icon>
                {{ 'role.' + u.role | translate }}</span
              >
            </span>
            <span class="kit-cell mail" role="cell">
              <mat-icon aria-hidden="true">mail</mat-icon>{{ u.email }}
            </span>
            <span class="kit-cell" role="cell" dir="ltr">
              <mat-icon aria-hidden="true">call</mat-icon>{{ u.phone }}
            </span>
            <span class="kit-cell" role="cell">
              <mat-icon aria-hidden="true">calendar_month</mat-icon>{{ u.createdAt | localDate }}
            </span>
            <span class="kit-cell" role="cell"><app-status-badge [status]="u.status" /></span>
            <span class="kit-cell end" role="cell">
              <a
                class="kit-more"
                [routerLink]="['/admin/users', u.id]"
                [attr.aria-label]="'adminUser.view' | translate"
                ><mat-icon>visibility</mat-icon></a
              >
              @if (canAct(u)) {
                <button
                  type="button"
                  class="kit-more"
                  [matMenuTriggerFor]="menu"
                  [matMenuTriggerData]="{ u: u }"
                  [attr.aria-label]="'admin.colActions' | translate"
                  [disabled]="busyId() === u.id"
                >
                  <mat-icon>more_horiz</mat-icon>
                </button>
              }
            </span>
          </div>
        } @empty {
          <app-empty-state icon="group" />
        }
      </section>

      <mat-menu #menu="matMenu">
        <ng-template matMenuContent let-u="u">
          @switch (u.status) {
            @case ('Pending') {
              <a mat-menu-item routerLink="/admin/businesses">
                <mat-icon>fact_check</mat-icon>{{ 'admin.review' | translate }}
              </a>
            }
            @case ('Approved') {
              <button mat-menu-item class="danger" (click)="suspend(u)">
                <mat-icon>block</mat-icon>{{ 'admin.suspend' | translate }}
              </button>
            }
            @case ('Suspended') {
              <button mat-menu-item (click)="reactivate(u)">
                <mat-icon>lock_open</mat-icon>{{ 'admin.reactivate' | translate }}
              </button>
            }
          }
        </ng-template>
      </mat-menu>

      <app-kit-pager [total]="filtered().length" [pageSize]="pageSize" [(page)]="current" />
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: 18px;
    }
    .name {
      display: grid;
      font-weight: 700;
    }
    .name small {
      color: var(--muted);
      font-weight: 400;
    }
    .user {
      gap: 12px;
    }
    .mail {
      overflow-wrap: anywhere;
    }
    .name-link {
      color: inherit;
      text-decoration: none;
    }
    .name-link:hover,
    .name-link:focus-visible {
      color: var(--accent);
      text-decoration: underline;
    }
    .end {
      gap: 6px;
    }
    :host ::ng-deep .danger {
      color: var(--danger);
    }
  `,
})
export class ManageUsersPage implements OnInit {
  private readonly usersApi = inject(UsersApiService);
  private readonly accounts = inject(AccountAdminService);
  private readonly auth = inject(AuthService);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(ToastService);
  private readonly translate = inject(TranslateService);
  private readonly language = inject(LanguageService);

  protected readonly roles: RoleFilter[] = [
    'All',
    'Customer',
    'Company',
    'ServiceProvider',
    'DeliveryCompany',
    'DeliveryWorker',
    'Admin',
  ];
  protected readonly statuses: StatusFilter[] = ['All', 'Approved', 'Pending', 'Suspended'];
  protected readonly role = signal<RoleFilter>('All');
  protected readonly status = signal<StatusFilter>('All');
  protected readonly q = signal('');
  protected readonly pageSize = PAGE;
  protected readonly current = signal(1);
  protected readonly users = signal<User[]>([]);
  protected readonly loaded = signal(false);
  protected readonly busyId = signal<string | null>(null);
  protected readonly meId = computed(() => this.auth.currentUser()?.id);

  protected readonly filtered = computed(() =>
    this.users()
      .filter((u) => this.role() === 'All' || u.role === this.role())
      .filter((u) => this.status() === 'All' || u.status === this.status())
      .filter((u) => matchesText(this.q(), u.fullName, u.email, u.phone, u.business?.name)),
  );

  protected readonly visible = computed(() => {
    const start = (this.current() - 1) * PAGE;
    return this.filtered().slice(start, start + PAGE);
  });

  /** أرقام الرأس: كل المستخدمين (لا تتأثر بالفلاتر). */
  protected readonly kpis = computed<KitKpi[]>(() => {
    this.language.lang(); // تبعية: تُعاد الترجمة عند تبديل اللغة
    const all = this.users();
    const month = new Date().toISOString().slice(0, 7);
    const t = (k: string) => this.translate.instant('admin.' + k);
    return [
      { label: t('statTotal'), icon: 'group', tone: 'kit-t-accent', value: all.length },
      {
        label: t('statActive'),
        icon: 'check_circle',
        tone: 'kit-t-success',
        value: all.filter((u) => u.status === 'Approved').length,
      },
      {
        label: t('statSuspended'),
        icon: 'pause_circle',
        tone: 'kit-t-warn',
        value: all.filter((u) => u.status === 'Suspended').length,
      },
      {
        label: t('statNew'),
        icon: 'auto_awesome',
        tone: 'kit-t-info',
        value: all.filter((u) => u.createdAt.startsWith(month)).length,
      },
    ];
  });

  private readonly secretary = inject(SecretaryActionsService);

  constructor() {
    // السكرتيرة علّقت حساباً: أعد التحميل دون ريفرش.
    effect(() => {
      if (this.secretary.changed() > 0) untracked(() => this.load());
    });
  }

  ngOnInit(): void {
    this.load();
  }

  private load(): void {
    this.usersApi.getAll().subscribe((list) => {
      this.users.set([...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
      this.loaded.set(true);
    });
  }

  protected setRole(r: RoleFilter): void {
    this.role.set(r);
    this.current.set(1);
  }

  protected setStatus(st: StatusFilter): void {
    this.status.set(st);
    this.current.set(1);
  }

  protected setQuery(value: string): void {
    this.q.set(value);
    this.current.set(1);
  }

  /** الأدمن وحسابك لا يُعلَّقان؛ فلا قائمة إجراءات لهما. */
  protected canAct(u: User): boolean {
    return (
      u.role !== 'Admin' &&
      u.id !== this.meId() &&
      ['Pending', 'Approved', 'Suspended'].includes(u.status)
    );
  }

  protected readonly initials = initials;

  protected roleIcon(role: Role): string {
    return ROLE_ICONS[role];
  }

  protected tone(role: Role): string {
    return ROLE_TONES[role];
  }

  protected suspend(u: User): void {
    openConfirmDialog(this.dialog, {
      title: 'admin.suspendTitle',
      message: 'admin.suspendMessage',
      confirmText: 'admin.suspend',
      danger: true,
    }).subscribe((ok) => ok && this.run(u, this.accounts.suspend(u), 'admin.suspended'));
  }

  protected reactivate(u: User): void {
    this.run(u, this.accounts.reactivate(u), 'admin.approved');
  }

  private run(u: User, action$: Observable<User>, successKey: string): void {
    this.busyId.set(u.id);
    action$.subscribe({
      next: (updated) => {
        this.users.update((list) => list.map((x) => (x.id === updated.id ? updated : x)));
        this.busyId.set(null);
        this.toast.success(successKey);
      },
      error: () => {
        this.busyId.set(null);
        this.toast.error('errors.generic');
      },
    });
  }
}
