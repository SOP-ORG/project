import { Component, inject, input, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatTabsModule } from '@angular/material/tabs';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { Observable } from 'rxjs';
import { User } from '../../../core/models';
import { AuthService, homeRouteFor } from '../../../core/services/auth.service';
import { CameraCaptureComponent } from '../../../shared/components/camera-capture/camera-capture.component';
import { authErrorKey } from '../auth-errors';

/** الدخول بالوجه، والإيميل وكلمة المرور كخيار احتياطي. */
@Component({
  selector: 'app-login-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatTabsModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule,
    TranslatePipe,
    CameraCaptureComponent,
  ],
  template: `
    <section class="container auth-card">
      <h1>{{ 'auth.loginTitle' | translate }}</h1>

      <mat-tab-group mat-stretch-tabs animationDuration="0ms">
        <mat-tab [label]="'auth.withFace' | translate">
          <div class="tab">
            <p class="muted">{{ 'auth.faceHint' | translate }}</p>
            <app-camera-capture (captured)="loginWithFace($event)" />
          </div>
        </mat-tab>

        <mat-tab [label]="'auth.withEmail' | translate">
          <form class="tab" [formGroup]="form" (ngSubmit)="loginWithEmail()">
            <mat-form-field appearance="outline">
              <mat-label>{{ 'auth.email' | translate }}</mat-label>
              <input matInput type="email" formControlName="email" autocomplete="email" />
              @if (form.controls.email.invalid && form.controls.email.touched) {
                <mat-error>{{ 'validation.email' | translate }}</mat-error>
              }
            </mat-form-field>
            <mat-form-field appearance="outline">
              <mat-label>{{ 'auth.password' | translate }}</mat-label>
              <input
                matInput
                type="password"
                formControlName="password"
                autocomplete="current-password"
              />
              @if (form.controls.password.invalid && form.controls.password.touched) {
                <mat-error>{{ 'validation.required' | translate }}</mat-error>
              }
            </mat-form-field>
            <button mat-flat-button type="submit" [disabled]="busy()">
              {{ 'nav.login' | translate }}
            </button>
          </form>
        </mat-tab>
      </mat-tab-group>

      @if (busy()) {
        <div class="status"><mat-spinner diameter="24" /> {{ 'auth.checking' | translate }}</div>
      }
      @if (error(); as e) {
        <p class="error" role="alert">{{ e | translate }}</p>
      }

      <p class="switch">
        {{ 'auth.noAccount' | translate }}
        <a routerLink="/register">{{ 'auth.createAccount' | translate }}</a>
      </p>
    </section>
  `,
  styleUrl: '../auth.scss',
})
export class LoginPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  /** من رابط ?returnUrl= الذي يضيفه authGuard. */
  readonly returnUrl = input<string>();

  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly form = inject(FormBuilder).nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
  });

  protected loginWithFace(image: string): void {
    this.run(this.auth.signInWithFace(image));
  }

  protected loginWithEmail(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { email, password } = this.form.getRawValue();
    this.run(this.auth.signIn(email.trim(), password));
  }

  private run(login$: Observable<User | null>): void {
    this.busy.set(true);
    this.error.set(null);
    login$.subscribe({
      next: (user) => {
        this.busy.set(false);
        if (!user) {
          this.error.set('errors.auth.noProfile');
          return;
        }
        // الحالة (Pending/Suspended) يتعامل معها statusGuard عند فتح الصفحة.
        void this.router.navigateByUrl(this.returnUrl() || homeRouteFor(user.role));
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.error.set(authErrorKey(err));
      },
    });
  }
}
