import { Component, inject, input, signal } from '@angular/core';
import { FormBuilder, FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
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
import { AuthShellComponent } from '../auth-shell.component';
import { authErrorKey } from '../auth-errors';
import { PasswordVisibilityComponent } from '../password-visibility.component';

/** الدخول بالوجه، والإيميل وكلمة المرور كخيار احتياطي. */
@Component({
  selector: 'app-login-page',
  imports: [
    AuthShellComponent,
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
    PasswordVisibilityComponent,
  ],
  templateUrl: './login.page.html',
  styleUrls: ['../auth.scss', '../auth-camera.scss', './login.page.scss'],
})
export class LoginPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  /** من رابط ?returnUrl= الذي يضيفه authGuard. */
  readonly returnUrl = input<string>();

  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly feedbackTab = signal(0);
  protected readonly faceEmail = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.email],
  });

  protected readonly form = inject(FormBuilder).nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
  });

  protected loginWithFace(image: string): void {
    if (this.busy() || this.faceEmail.invalid) return;
    this.run(this.auth.signInWithFace(this.faceEmail.value.trim(), image));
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
