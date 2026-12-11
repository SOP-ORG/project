import { DOCUMENT } from '@angular/common';
import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatTabsModule } from '@angular/material/tabs';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { map, Observable, take } from 'rxjs';
import { User } from '../../../core/models';
import { AuthService, homeRouteFor } from '../../../core/services/auth.service';
import { CameraCaptureComponent } from '../../../shared/components/camera-capture/camera-capture.component';
import { AuthShellComponent } from '../auth-shell.component';
import { authErrorKey } from '../auth-errors';
import { PasswordVisibilityComponent } from '../password-visibility.component';
import { AuthSceneComponent } from '../scene/auth-scene.component';
import { loginScene, SCENE_UNLOADING_READY_MS } from '../scene/scene-state';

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
    AuthSceneComponent,
  ],
  templateUrl: './login.page.html',
  styleUrls: ['../auth.scss', '../auth-camera.scss', './login.page.scss'],
})
export class LoginPage {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly motionPreference = inject(DOCUMENT).defaultView?.matchMedia?.(
    '(prefers-reduced-motion: reduce)',
  );
  private readonly reducedMotion = signal(this.motionPreference?.matches ?? true);
  private readonly camera = viewChild(CameraCaptureComponent);
  private readonly successDestination = signal<string | null>(null);
  private readonly unloadingReady = signal(false);

  /** من رابط ?returnUrl= الذي يضيفه authGuard. */
  readonly returnUrl = input<string>();

  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly feedbackTab = signal(0);
  protected readonly method = signal(0);
  protected readonly emailFocused = signal(false);
  protected readonly passwordFocused = signal(false);
  protected readonly succeeded = computed(() => this.successDestination() !== null);
  protected readonly faceEmail = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.email],
  });

  protected readonly form = inject(FormBuilder).nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
  });
  // Retain only scene-safe values. Password text stays in the existing form/auth path.
  private readonly fields = toSignal(
    this.form.valueChanges.pipe(
      map(() => ({
        email: this.form.controls.email.value,
        emailValid: this.form.controls.email.valid,
        hasPassword: this.form.controls.password.value.length > 0,
      })),
    ),
    { initialValue: { email: '', emailValid: false, hasPassword: false } },
  );
  private readonly unloading = computed(
    () => this.method() === 0 && this.fields().emailValid && this.fields().hasPassword,
  );
  protected readonly sceneState = computed(() =>
    loginScene({
      ...this.fields(),
      method: this.method() === 0 ? 'email' : 'face',
      emailFocused: this.emailFocused(),
      passwordFocused: this.passwordFocused(),
      cameraOpen: this.camera()?.active() ?? false,
      verifying: this.busy() && this.feedbackTab() === 1 && !this.succeeded(),
      outcome: this.succeeded() ? 'success' : this.error() ? 'error' : 'idle',
      unloadingElapsedMs: this.unloadingReady() ? SCENE_UNLOADING_READY_MS : 0,
    }),
  );

  constructor() {
    const preference = this.motionPreference;
    const syncPreference = (event: MediaQueryListEvent) => this.reducedMotion.set(event.matches);
    preference?.addEventListener('change', syncPreference);
    this.destroyRef.onDestroy(() => preference?.removeEventListener('change', syncPreference));
    effect((onCleanup) => {
      this.unloadingReady.set(false);
      if (!this.unloading()) return;
      const timer = setTimeout(() => this.unloadingReady.set(true), SCENE_UNLOADING_READY_MS);
      onCleanup(() => clearTimeout(timer));
    });
    effect((onCleanup) => {
      const target = this.successDestination();
      const reduced = this.reducedMotion();
      if (!target) return;
      if (reduced) {
        void this.router.navigateByUrl(target);
        return;
      }
      // Brief §7 caps navigation at 1800ms, before the contradictory 1900ms departure pose.
      const timer = setTimeout(() => void this.router.navigateByUrl(target), 1800);
      onCleanup(() => clearTimeout(timer));
    });
  }

  protected loginWithFace(image: string): void {
    if (this.busy() || this.faceEmail.invalid) return;
    this.feedbackTab.set(1);
    this.run(this.auth.signInWithFace(this.faceEmail.value.trim(), image));
  }

  protected loginWithEmail(): void {
    if (this.busy()) return;
    this.feedbackTab.set(0);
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
    login$.pipe(take(1), takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (user) => {
        if (!user) {
          this.busy.set(false);
          this.error.set('errors.auth.noProfile');
          return;
        }
        // الحالة (Pending/Suspended) يتعامل معها statusGuard عند فتح الصفحة.
        this.successDestination.set(this.returnUrl() || homeRouteFor(user.role));
      },
      error: (err: unknown) => {
        this.busy.set(false);
        this.error.set(authErrorKey(err));
      },
    });
  }
}
