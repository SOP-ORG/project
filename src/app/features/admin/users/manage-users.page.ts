import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { Observable } from 'rxjs';
import { Role, User } from '../../../core/models';
import { AccountAdminService } from '../../../core/services/account-admin.service';
import { UsersApiService } from '../../../core/services/api';
import { AuthService } from '../../../core/services/auth.service';
import { matchesText } from '../../../core/services/catalog.service';
import { ToastService } from '../../../core/services/toast.service';
import { openConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge.component';
import { LocalDatePipe } from '../../../shared/pipes/local-date.pipe';

type RoleFilter = Role | 'All';
const PAGE = 20;

/**
 * كل المستخدمين: بحث وفلترة بالدور، وتعليق الحساب أو إعادة تفعيله.
 * اعتماد الشركات والمزوّدين الجدد في /admin/businesses. لا يُعلَّق حساب أدمن. [الدليل: ManageUsersPage]
 */
@Component({
  selector: 'app-manage-users-page',
  imports: [
    FormsModule,
    RouterLink,
    MatButtonModule,
    MatButtonToggleModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    TranslatePipe,
    LocalDatePipe,
    StatusBadgeComponent,
    EmptyStateComponent,
  ],
  template: `
    <header class="head">
      <h2>{{ 'sidebar.users' | translate }} ({{ filtered().length }})</h2>
      <mat-button-toggle-group [value]="role()" (change)="setRole($event.value)">
        @for (r of roles; track r) {
          <mat-button-toggle [value]="r">{{
            (r === 'All' ? 'common.all' : 'role.' + r) | translate
          }}</mat-button-toggle>
        }
      </mat-button-toggle-group>
    </header>
    <mat-form-field appearance="outline" subscriptSizing="dynamic" class="search">
      <mat-icon matPrefix>search</mat-icon>
      <mat-label>{{ 'common.search' | translate }}</mat-label>
      <input matInput [ngModel]="q()" (ngModelChange)="q.set($event); shown.set(page)" name="q" />
    </mat-form-field>

    @if (loaded()) {
      @for (u of filtered().slice(0, shown()); track u.id) {
        <article class="card">
          <div class="info">
            <h3>{{ u.fullName }}</h3>
            <p class="muted">
              {{ 'role.' + u.role | translate }} · {{ u.email }} ·
              <span dir="ltr">{{ u.phone }}</span>
              @if (u.business?.name) {
                · {{ u.business!.name }}
              }
            </p>
            <p class="muted small">
              {{ 'admin.registeredAt' | translate }} {{ u.createdAt | localDate }}
            </p>
          </div>
          <div class="side">
            <app-status-badge [status]="u.status" />
            <div class="actions">
              @if (u.role !== 'Admin' && u.id !== meId()) {
                @switch (u.status) {
                  @case ('Pending') {
                    <a mat-stroked-button routerLink="/admin/businesses">{{
                      'admin.review' | translate
                    }}</a>
                  }
                  @case ('Approved') {
                    <button
                      mat-stroked-button
                      class="danger"
                      [disabled]="busyId() === u.id"
                      (click)="suspend(u)"
                    >
                      {{ 'admin.suspend' | translate }}
                    </button>
                  }
                  @case ('Suspended') {
                    <button
                      mat-stroked-button
                      [disabled]="busyId() === u.id"
                      (click)="reactivate(u)"
                    >
                      {{ 'admin.reactivate' | translate }}
                    </button>
                  }
                }
              }
            </div>
          </div>
        </article>
      } @empty {
        <app-empty-state icon="group" />
      }
      @if (shown() < filtered().length) {
        <button mat-button class="more" (click)="shown.set(shown() + page)">
          {{ 'common.loadMore' | translate }}
        </button>
      }
    }
  `,
  styleUrl: '../../owner/owner-list.scss',
  styles: `
    .search {
      width: 100%;
      margin-bottom: var(--space-3);
    }
    .more {
      justify-self: center;
    }
  `,
})
export class ManageUsersPage implements OnInit {
  private readonly usersApi = inject(UsersApiService);
  private readonly accounts = inject(AccountAdminService);
  private readonly auth = inject(AuthService);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(ToastService);

  protected readonly roles: RoleFilter[] = [
    'All',
    'Customer',
    'Company',
    'ServiceProvider',
    'DeliveryCompany',
    'DeliveryWorker',
    'Admin',
  ];
  protected readonly page = PAGE;
  protected readonly role = signal<RoleFilter>('All');
  protected readonly q = signal('');
  protected readonly shown = signal(PAGE);
  protected readonly users = signal<User[]>([]);
  protected readonly loaded = signal(false);
  protected readonly busyId = signal<string | null>(null);
  protected readonly meId = computed(() => this.auth.currentUser()?.id);

  protected readonly filtered = computed(() =>
    this.users()
      .filter((u) => this.role() === 'All' || u.role === this.role())
      .filter((u) => matchesText(this.q(), u.fullName, u.email, u.phone, u.business?.name)),
  );

  ngOnInit(): void {
    this.usersApi.getAll().subscribe((list) => {
      this.users.set([...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
      this.loaded.set(true);
    });
  }

  protected setRole(r: RoleFilter): void {
    this.role.set(r);
    this.shown.set(PAGE);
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
