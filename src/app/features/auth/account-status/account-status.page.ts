import { Component, computed, inject, input } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { AuthService, homeRouteFor } from '../../../core/services/auth.service';

/**
 * صفحتا «حسابك قيد المراجعة» و«حسابك معلّق»: مكوّن واحد يقرأ نوعه من route.data.kind.
 * زر «تحديث الحالة» يعيد جلب سجل المستخدم، فإن اعتُمد يُحوَّل إلى لوحته.
 */
@Component({
  selector: 'app-account-status-page',
  imports: [MatButtonModule, MatIconModule, RouterLink, TranslatePipe],
  template: `
    <section class="container page">
      <mat-icon class="icon" [class.danger]="kind() !== 'pending'">
        {{ kind() === 'pending' ? 'hourglass_top' : 'block' }}
      </mat-icon>
      <h1>{{ 'account.' + kind() + 'Title' | translate }}</h1>
      <p class="muted">{{ 'account.' + kind() + 'Body' | translate }}</p>
      @if (kind() === 'rejected' && user()?.rejectReason) {
        <p class="reason">
          <strong>{{ 'account.rejectReason' | translate }}</strong> {{ user()!.rejectReason }}
        </p>
      }
      <div class="actions">
        @if (kind() === 'pending') {
          <button mat-flat-button (click)="refresh()">{{ 'account.refresh' | translate }}</button>
        } @else {
          <a mat-flat-button routerLink="/contact">{{ 'account.contact' | translate }}</a>
        }
        <button mat-stroked-button (click)="logout()">{{ 'nav.logout' | translate }}</button>
      </div>
    </section>
  `,
  styles: `
    .page {
      max-width: 560px;
      padding-block: 72px;
      text-align: center;
    }
    .icon {
      width: 56px;
      height: 56px;
      font-size: 56px;
      color: var(--warning);
    }
    .icon.danger {
      color: var(--danger);
    }
    p {
      line-height: 1.7;
    }
    .reason {
      padding: var(--space-3);
      border-radius: var(--radius-sm);
      background: var(--danger-soft);
    }
    .actions {
      display: flex;
      justify-content: center;
      gap: var(--space-3);
      margin-block-start: var(--space-6);
    }
  `,
})
export class AccountStatusPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  /** من route.data. */
  readonly kind = input<'pending' | 'suspended' | 'rejected'>('pending');

  protected readonly user = computed(() => this.auth.currentUser());

  protected refresh(): void {
    this.auth.refreshUser().subscribe((user) => {
      if (user?.status === 'Approved') void this.router.navigateByUrl(homeRouteFor(user.role));
    });
  }

  protected logout(): void {
    this.auth.signOut().subscribe();
  }
}
