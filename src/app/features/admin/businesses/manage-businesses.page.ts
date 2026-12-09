import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import { Observable } from 'rxjs';
import { AccountStatus, User } from '../../../core/models';
import { AccountAdminService } from '../../../core/services/account-admin.service';
import { ToastService } from '../../../core/services/toast.service';
import { openConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { StatusBadgeComponent } from '../../../shared/components/status-badge/status-badge.component';
import { LocalDatePipe } from '../../../shared/pipes/local-date.pipe';

type Filter = AccountStatus | 'All';

/** الشركات والمزوّدون: اعتماد الحسابات الجديدة وتعليقها. [الدليل: صفحة 53 + ملحق §3] */
@Component({
  selector: 'app-manage-businesses-page',
  imports: [
    MatButtonModule,
    MatButtonToggleModule,
    MatIconModule,
    TranslatePipe,
    LocalDatePipe,
    StatusBadgeComponent,
    EmptyStateComponent,
  ],
  template: `
    <header class="head">
      <h2>{{ 'admin.businessesTitle' | translate }}</h2>
      <mat-button-toggle-group [value]="filter()" (change)="filter.set($event.value)">
        @for (f of filters; track f) {
          <mat-button-toggle [value]="f">
            {{ (f === 'All' ? 'common.all' : 'status.' + f) | translate }}
            @if (f === 'Pending' && pendingCount()) {
              <span class="count">{{ pendingCount() }}</span>
            }
          </mat-button-toggle>
        }
      </mat-button-toggle-group>
    </header>

    @if (loaded()) {
      @for (u of visible(); track u.id) {
        <article class="card">
          <div class="info">
            <h3>{{ u.business?.name ?? u.fullName }}</h3>
            <p class="muted">
              {{ 'role.' + u.role | translate }} · {{ u.business?.city }} · {{ u.email }} ·
              <span dir="ltr">{{ u.phone }}</span>
            </p>
            @if (u.business?.description) {
              <p class="desc">{{ u.business?.description }}</p>
            }
            <p class="muted small">
              {{ 'admin.registeredAt' | translate }} {{ u.createdAt | localDate }}
            </p>
          </div>
          <div class="side">
            <app-status-badge [status]="u.status" />
            <div class="actions">
              @switch (u.status) {
                @case ('Pending') {
                  <button mat-flat-button [disabled]="busyId() === u.id" (click)="approve(u)">
                    {{ 'admin.approve' | translate }}
                  </button>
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
                  <button mat-stroked-button [disabled]="busyId() === u.id" (click)="approve(u)">
                    {{ 'admin.reactivate' | translate }}
                  </button>
                }
              }
            </div>
          </div>
        </article>
      } @empty {
        <app-empty-state icon="storefront" />
      }
    }
  `,
  styleUrl: '../../owner/owner-list.scss',
})
export class ManageBusinessesPage {
  private readonly accounts = inject(AccountAdminService);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(ToastService);

  protected readonly filters: Filter[] = ['Pending', 'Approved', 'Suspended', 'All'];
  protected readonly filter = signal<Filter>('Pending');
  protected readonly users = signal<User[]>([]);
  protected readonly loaded = signal(false);
  protected readonly busyId = signal<string | null>(null);

  protected readonly visible = computed(() =>
    this.filter() === 'All' ? this.users() : this.users().filter((u) => u.status === this.filter()),
  );
  protected readonly pendingCount = computed(
    () => this.users().filter((u) => u.status === 'Pending').length,
  );

  constructor() {
    this.accounts.businesses().subscribe((list) => {
      this.users.set(list);
      this.loaded.set(true);
    });
  }

  protected approve(u: User): void {
    this.run(u, this.accounts.approve(u), 'admin.approved');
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
