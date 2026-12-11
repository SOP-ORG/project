import { Component, computed, inject, input } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDividerModule } from '@angular/material/divider';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { AuthService, homeRouteFor } from '../../../core/services/auth.service';

/** قائمة الحساب: زر الدخول للزائر، أو اسم المستخدم مع روابط لوحته والخروج. */
@Component({
  selector: 'app-user-menu',
  imports: [
    MatButtonModule,
    MatIconModule,
    MatMenuModule,
    MatDividerModule,
    RouterLink,
    TranslatePipe,
  ],
  template: `
    @if (auth.currentUser(); as user) {
      <button mat-button [matMenuTriggerFor]="menu" class="user-button" [attr.aria-label]="user.fullName">
        <mat-icon>account_circle</mat-icon>
        @if (!compact()) {
          <span class="name">{{ user.fullName }}</span>
        }
      </button>
      <mat-menu #menu="matMenu">
        <div class="menu-header">
          <strong>{{ user.fullName }}</strong>
          <span class="muted">{{ 'role.' + user.role | translate }}</span>
        </div>
        <mat-divider />
        @if (user.role === 'Customer') {
          <a mat-menu-item routerLink="/me">
            <mat-icon>person</mat-icon>{{ 'nav.myAccount' | translate }}
          </a>
          <a mat-menu-item routerLink="/me/wishlist">
            <mat-icon>favorite</mat-icon>{{ 'me.wishlist' | translate }}
          </a>
          <a mat-menu-item routerLink="/me/reviews">
            <mat-icon>rate_review</mat-icon>{{ 'me.reviews' | translate }}
          </a>
          <a mat-menu-item routerLink="/me/rfqs">
            <mat-icon>request_quote</mat-icon>{{ 'nav.myRfqs' | translate }}
          </a>
          <a mat-menu-item routerLink="/events">
            <mat-icon>celebration</mat-icon>{{ 'nav.myEvents' | translate }}
          </a>
        } @else {
          <a mat-menu-item [routerLink]="home() + '/profile'">
            <mat-icon>person</mat-icon>{{ 'me.profile' | translate }}
          </a>
        }
        <button mat-menu-item (click)="logout()">
          <mat-icon class="flip">logout</mat-icon>{{ 'nav.logout' | translate }}
        </button>
      </mat-menu>
    } @else {
      <a mat-flat-button routerLink="/login">{{ 'nav.login' | translate }}</a>
    }
  `,
  styles: `
    .user-button .name {
      max-width: 140px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .menu-header {
      display: flex;
      flex-direction: column;
      padding: var(--space-2) var(--space-4);
    }
    @media (max-width: 600px) {
      .user-button .name {
        display: none;
      }
    }
  `,
})
export class UserMenuComponent {
  readonly compact = input(false);
  protected readonly auth = inject(AuthService);
  protected readonly home = computed(() => homeRouteFor(this.auth.role()));

  protected logout(): void {
    this.auth.signOut().subscribe();
  }
}
