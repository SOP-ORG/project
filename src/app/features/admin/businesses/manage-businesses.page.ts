import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { SecretaryActionsService } from '../../../core/services/secretary-actions.service';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { Observable } from 'rxjs';
import { AccountStatus, Role, User } from '../../../core/models';
import { matchesText } from '../../../core/services/catalog.service';
import { LanguageService } from '../../../core/services/language.service';
import { AccountAdminService } from '../../../core/services/account-admin.service';
import { ToastService } from '../../../core/services/toast.service';
import { openApproveDialog } from '../../../shared/components/approve-dialog/approve-dialog.component';
import { openConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge.component';
import {
  KitHeroComponent,
  KitKpi,
  KitOption,
  KitPagerComponent,
  KitSegmentedComponent,
  KitToolbarComponent,
} from '../../../shared/admin-kit';
import { LocalDatePipe } from '../../../shared/pipes/local-date.pipe';

type Filter = AccountStatus | 'All';
const PAGE = 6;
type RoleFilter = Role | 'All';

/** الشركات والمزوّدون: اعتماد الحسابات الجديدة وتعليقها. [الدليل: صفحة 53 + ملحق §3] */
@Component({
  selector: 'app-manage-businesses-page',
  imports: [
    MatIconModule,
    TranslatePipe,
    LocalDatePipe,
    StatusBadgeComponent,
    EmptyStateComponent,
    KitHeroComponent,
    KitToolbarComponent,
    KitSegmentedComponent,
    KitPagerComponent,
  ],
  template: `
    <app-kit-hero
      [title]="'admin.businessesTitle' | translate"
      [subtitle]="'admin.businessesSubtitle' | translate"
      [kpis]="kpis()"
    />

    <app-kit-toolbar
      [placeholder]="'admin.searchBusinesses' | translate"
      [q]="q()"
      (qChange)="setQuery($event)"
    >
      <app-kit-segmented
        [options]="options()"
        [value]="filter()"
        (valueChange)="setFilter($event)"
      />
      <label class="kit-select">
        <select [value]="role()" (change)="setRole($any($event.target).value)">
          <option value="All">{{ 'admin.allTypes' | translate }}</option>
          @for (r of roles; track r) {
            <option [value]="r">{{ 'role.' + r | translate }}</option>
          }
        </select>
      </label>
    </app-kit-toolbar>

    @if (loaded()) {
      <div class="kit-grid">
        @for (u of visible(); track u.id) {
          <article class="kit-card kit-glass" [class.kit-attn]="u.status === 'Pending'">
            <header class="top">
              <span class="kit-avatar kit-tint" [class]="tone(u.role)">
                <mat-icon>{{ roleIcon(u.role) }}</mat-icon>
              </span>
              <div class="who">
                <h3>{{ u.business?.name ?? u.fullName }}</h3>
                <span class="kit-pill">{{ 'role.' + u.role | translate }}</span>
              </div>
              <app-status-badge [status]="u.status" />
            </header>

            @if (u.business?.description) {
              <p>{{ u.business?.description }}</p>
            }

            <div class="meta">
              @if (u.business?.city) {
                <span
                  ><mat-icon aria-hidden="true">location_on</mat-icon>{{ u.business?.city }}</span
                >
              }
              <span><mat-icon aria-hidden="true">mail</mat-icon>{{ u.email }}</span>
              <span dir="ltr"><mat-icon aria-hidden="true">call</mat-icon>{{ u.phone }}</span>
              <span
                ><mat-icon aria-hidden="true">calendar_month</mat-icon>
                {{ 'admin.registeredAt' | translate }} {{ u.createdAt | localDate }}</span
              >
            </div>

            <div class="actions">
              @switch (u.status) {
                @case ('Pending') {
                  <button
                    type="button"
                    class="kit-btn primary"
                    [disabled]="busyId() === u.id"
                    (click)="approve(u)"
                  >
                    <mat-icon>check</mat-icon>{{ 'admin.approve' | translate }}
                  </button>
                  <button
                    type="button"
                    class="kit-btn danger"
                    [disabled]="busyId() === u.id"
                    (click)="reject(u)"
                  >
                    <mat-icon>close</mat-icon>{{ 'admin.reject' | translate }}
                  </button>
                }
                @case ('Rejected') {
                  @if (u.rejectReason) {
                    <p class="reject-reason">
                      <strong>{{ 'account.rejectReason' | translate }}</strong> {{ u.rejectReason }}
                    </p>
                  }
                  <button
                    type="button"
                    class="kit-btn"
                    [disabled]="busyId() === u.id"
                    (click)="approve(u)"
                  >
                    <mat-icon>check</mat-icon>{{ 'admin.approve' | translate }}
                  </button>
                }
                @case ('Approved') {
                  <button
                    type="button"
                    class="kit-btn danger"
                    [disabled]="busyId() === u.id"
                    (click)="suspend(u)"
                  >
                    <mat-icon>block</mat-icon>{{ 'admin.suspend' | translate }}
                  </button>
                }
                @case ('Suspended') {
                  <button
                    type="button"
                    class="kit-btn"
                    [disabled]="busyId() === u.id"
                    (click)="approve(u)"
                  >
                    <mat-icon>lock_open</mat-icon>{{ 'admin.reactivate' | translate }}
                  </button>
                }
              }
            </div>
          </article>
        } @empty {
          <app-empty-state icon="storefront" />
        }
      </div>
      <app-kit-pager [total]="matches().length" [pageSize]="pageSize" [(page)]="current" />
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: 18px;
    }
    .kit-card {
      grid-template-rows: auto 1fr auto auto;
    }
    .reject-reason {
      flex-basis: 100%;
      margin: 0;
      padding: 8px 12px;
      border-radius: var(--radius-sm);
      background: var(--danger-soft);
      font-size: 0.85rem;
    }
    .top {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .who {
      flex: 1;
      min-width: 0;
      display: grid;
      gap: 6px;
      justify-items: start;
    }
  `,
})
export class ManageBusinessesPage {
  private readonly accounts = inject(AccountAdminService);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(ToastService);

  protected readonly filters: Filter[] = ['Pending', 'Approved', 'Rejected', 'Suspended', 'All'];
  protected readonly filter = signal<Filter>('All');
  protected readonly users = signal<User[]>([]);
  protected readonly loaded = signal(false);
  protected readonly busyId = signal<string | null>(null);

  protected readonly roles: Role[] = ['Company', 'ServiceProvider', 'DeliveryCompany'];
  protected readonly role = signal<RoleFilter>('All');
  protected readonly q = signal('');
  protected readonly pageSize = PAGE;
  protected readonly current = signal(1);
  private readonly translate = inject(TranslateService);
  private readonly language = inject(LanguageService);

  protected readonly matches = computed(() =>
    this.users()
      .filter((u) => this.filter() === 'All' || u.status === this.filter())
      .filter((u) => this.role() === 'All' || u.role === this.role())
      .filter((u) =>
        matchesText(this.q(), u.business?.name, u.fullName, u.email, u.phone, u.business?.city),
      ),
  );
  protected readonly visible = computed(() => {
    const start = (this.current() - 1) * PAGE;
    return this.matches().slice(start, start + PAGE);
  });

  protected readonly options = computed<KitOption[]>(() => {
    this.language.lang();
    return this.filters.map((f) => ({
      value: f,
      label: this.translate.instant(f === 'All' ? 'common.all' : 'status.' + f),
      badge: f === 'Pending' ? this.pendingCount() : null,
    }));
  });

  protected readonly kpis = computed<KitKpi[]>(() => {
    this.language.lang();
    const all = this.users();
    const count = (st: string) => all.filter((u) => u.status === st).length;
    const t = (k: string) => this.translate.instant(k);
    return [
      {
        label: t('status.Pending'),
        icon: 'hourglass_top',
        tone: 'kit-t-accent',
        value: count('Pending'),
      },
      {
        label: t('status.Approved'),
        icon: 'check_circle',
        tone: 'kit-t-success',
        value: count('Approved'),
      },
      {
        label: t('status.Suspended'),
        icon: 'pause_circle',
        tone: 'kit-t-warn',
        value: count('Suspended'),
      },
      {
        label: t('admin.statBusinesses'),
        icon: 'storefront',
        tone: 'kit-t-info',
        value: all.length,
      },
    ];
  });
  protected readonly pendingCount = computed(
    () => this.users().filter((u) => u.status === 'Pending').length,
  );

  private readonly secretary = inject(SecretaryActionsService);

  constructor() {
    this.load();
    // السكرتيرة اعتمدت أو رفضت أو علّقت حساباً: أعد التحميل دون ريفرش.
    effect(() => {
      if (this.secretary.changed() > 0) untracked(() => this.load());
    });
  }

  private load(): void {
    this.accounts.businesses().subscribe((list) => {
      this.users.set(list);
      this.loaded.set(true);
    });
  }

  protected setFilter(f: string): void {
    this.filter.set(f as Filter);
    this.current.set(1);
  }

  protected setQuery(value: string): void {
    this.q.set(value);
    this.current.set(1);
  }

  protected setRole(r: string): void {
    this.role.set(r as RoleFilter);
    this.current.set(1);
  }

  protected roleIcon(role: string): string {
    return role === 'Company'
      ? 'business'
      : role === 'DeliveryCompany'
        ? 'local_shipping'
        : 'design_services';
  }

  /** الشركات بالبرتقالي، وغيرها رمادي هادئ. */
  protected tone(role: string): string {
    return role === 'Company' ? 'kit-t-accent' : 'kit-t-ink';
  }

  protected approve(u: User): void {
    this.run(u, this.accounts.approve(u), 'admin.approved');
  }

  protected reject(u: User): void {
    openApproveDialog(this.dialog, { mode: 'reject', rejectTitle: 'admin.rejectTitle' }).subscribe(
      (res) => {
        if (res?.mode === 'reject')
          this.run(u, this.accounts.reject(u, res.reason), 'admin.rejected');
      },
    );
  }

  protected suspend(u: User): void {
    openConfirmDialog(this.dialog, {
      title: 'admin.suspendTitle',
      message: 'admin.suspendMessage',
      confirmText: 'admin.suspend',
      danger: true,
    }).subscribe((ok) => ok && this.run(u, this.accounts.suspend(u), 'admin.suspended'));
  }

  private run(u: User, action$: Observable<User>, successKey: string): void {
    this.busyId.set(u.id);
    action$.subscribe({
      next: (updated) => {
        this.users.update((list) => list.map((x) => (x.id === updated.id ? updated : x)));
        this.busyId.set(null);
        this.toast.success(successKey);
      },
      error: () => this.busyId.set(null),
    });
  }
}
