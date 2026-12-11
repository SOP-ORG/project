import {
  afterRenderEffect,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { finalize, Subscription, take, timer } from 'rxjs';
import { AuthService } from '../../../core/services/auth.service';
import { LanguageService } from '../../../core/services/language.service';
import { AuthShellComponent } from '../auth-shell.component';
import { AuthSceneComponent } from '../scene/auth-scene.component';
import { loginScene } from '../scene/scene-state';

@Component({
  selector: 'app-forgot-password-page',
  imports: [
    AuthShellComponent,
    AuthSceneComponent,
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatProgressSpinnerModule,
    TranslatePipe,
  ],
  templateUrl: './forgot-password.page.html',
  styleUrls: ['../auth.scss', './forgot-password.page.scss'],
})
export class ForgotPasswordPage {
  private readonly auth = inject(AuthService);
  private readonly language = inject(LanguageService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly resultHeading = viewChild<ElementRef<HTMLElement>>('resultHeading');
  private cooldown?: Subscription;

  protected readonly form = inject(FormBuilder).nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
  });
  protected readonly busy = signal(false);
  protected readonly sentTo = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly remaining = signal(0);
  protected readonly sceneState = loginScene();

  constructor() {
    afterRenderEffect(() => this.resultHeading()?.nativeElement.focus());
    this.destroyRef.onDestroy(() => this.cooldown?.unsubscribe());
  }

  protected send(): void {
    if (this.busy() || this.remaining() > 0) return;
    const email = this.form.controls.email.value.trim();
    this.form.controls.email.setValue(email);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.error.set(null);
    this.busy.set(true);
    this.form.disable();
    this.auth
      .sendPasswordReset(email, this.language.lang())
      .pipe(
        take(1),
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.busy.set(false);
          this.form.enable();
        }),
      )
      .subscribe({
        next: () => {
          this.sentTo.set(email);
          this.remaining.set(60);
          this.cooldown?.unsubscribe();
          this.cooldown = timer(1000, 1000)
            .pipe(take(60), takeUntilDestroyed(this.destroyRef))
            .subscribe((tick) => this.remaining.set(59 - tick));
        },
        error: (err: unknown) => {
          const code = (err as { code?: string })?.code;
          this.error.set(
            code === 'auth/network-request-failed'
              ? 'errors.network'
              : code === 'auth/too-many-requests'
                ? 'errors.rateLimited'
                : code === 'auth/invalid-email'
                  ? 'validation.email'
                  : 'passwordRecovery.failed',
          );
        },
      });
  }

  protected changeEmail(): void {
    if (this.busy()) return;
    this.sentTo.set(null);
    this.error.set(null);
  }
}
