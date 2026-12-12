import { Component, inject, input, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { SharedCartError, SharedCartService } from '../../../core/services/shared-cart.service';

/**
 * رابط السلة المشتركة: يكتب الشخص الكود فقط (بلا حساب ولا تسجيل دخول)،
 * ثم يتسوق ويختار، ويرسل اختياراته لصاحب السلة الذي يدفع.
 */
@Component({
  selector: 'app-shared-cart-page',
  imports: [FormsModule, MatButtonModule, MatIconModule, MatProgressSpinnerModule, RouterLink, TranslatePipe],
  template: `
    <section class="container page">
      <div class="card">
        <mat-icon class="big" aria-hidden="true">card_giftcard</mat-icon>
        @if (loading()) {
          <mat-spinner diameter="32" />
        } @else if (error() === 'notFound') {
          <h1>{{ 'sharedCart.errors.notFound' | translate }}</h1>
          <a mat-flat-button routerLink="/">{{ 'sharedCart.home' | translate }}</a>
        } @else if (!active()) {
          <h1>{{ 'sharedCart.errors.inactive' | translate }}</h1>
          <p class="muted">{{ 'sharedCart.inactiveHint' | translate: { name: name() } }}</p>
          <a mat-flat-button routerLink="/">{{ 'sharedCart.home' | translate }}</a>
        } @else {
          <h1>{{ 'sharedCart.enterTitle' | translate: { name: name() } }}</h1>
          <p class="muted">{{ 'sharedCart.enterHint' | translate: { name: name() } }}</p>
          <form (ngSubmit)="enter()">
            <label for="sc-code">{{ 'sharedCart.code' | translate }}</label>
            <input
              id="sc-code"
              name="code"
              class="code"
              inputmode="numeric"
              autocomplete="one-time-code"
              maxlength="6"
              [(ngModel)]="code"
              [attr.aria-invalid]="error() === 'wrongCode'"
              required
            />
            @if (error() && error() !== 'notFound') {
              <p class="err" role="alert">{{ 'sharedCart.errors.' + error() | translate }}</p>
            }
            <button mat-flat-button type="submit" [disabled]="busy() || code.trim().length < 4">
              <mat-icon>lock_open</mat-icon>{{ 'sharedCart.enter' | translate }}
            </button>
          </form>
        }
      </div>
    </section>
  `,
  styles: `
    .card {
      max-width: 420px;
      margin: var(--space-8, 48px) auto;
      display: grid;
      justify-items: center;
      gap: var(--space-3);
      padding: var(--space-6, 32px);
      text-align: center;
      border: 1px solid var(--border);
      border-radius: var(--radius, 12px);
      background: var(--surface);
    }
    .big {
      font-size: 48px;
      width: 48px;
      height: 48px;
      color: var(--primary);
    }
    h1 {
      margin: 0;
      font-size: 1.3rem;
    }
    .muted {
      margin: 0;
      color: var(--muted);
    }
    form {
      display: grid;
      gap: var(--space-2);
      width: 100%;
    }
    .code {
      padding: 10px;
      font-size: 1.6rem;
      letter-spacing: 0.4em;
      text-align: center;
      direction: ltr;
      border: 1px solid var(--border);
      border-radius: 10px;
      background: var(--bg);
      color: var(--text);
    }
    .err {
      margin: 0;
      color: var(--danger);
    }
  `,
})
export class SharedCartPage implements OnInit {
  readonly userId = input.required<string>();
  private readonly shared = inject(SharedCartService);
  private readonly router = inject(Router);

  protected readonly loading = signal(true);
  protected readonly busy = signal(false);
  protected readonly name = signal('');
  protected readonly active = signal(false);
  protected readonly error = signal<SharedCartError['code'] | null>(null);
  protected code = '';

  ngOnInit(): void {
    const g = this.shared.guest();
    if (g?.ownerId === this.userId()) {
      void this.router.navigateByUrl('/products');
      return;
    }
    this.shared.preview(this.userId()).subscribe({
      next: (p) => {
        this.name.set(p.name);
        this.active.set(p.active);
        this.loading.set(false);
      },
      error: () => {
        this.error.set('notFound');
        this.loading.set(false);
      },
    });
  }

  protected enter(): void {
    this.busy.set(true);
    this.error.set(null);
    // سلة مشتركة أخرى مفتوحة في هذا التبويب: نعيد سلة الزائر أولاً.
    this.shared.exit();
    this.shared.enter(this.userId(), this.code).subscribe({
      next: () => {
        this.busy.set(false);
        void this.router.navigateByUrl('/products');
      },
      error: (e: unknown) => {
        this.busy.set(false);
        this.error.set(e instanceof SharedCartError ? e.code : 'failed');
      },
    });
  }
}
