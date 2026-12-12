import { Component, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatStepperIntl, MatStepperModule } from '@angular/material/stepper';
import { Router, RouterLink } from '@angular/router';
import { translate, TranslatePipe } from '@ngx-translate/core';
import { Role } from '../../../core/models';
import { AuthService, homeRouteFor } from '../../../core/services/auth.service';
import { FaceAuthService } from '../../../core/services/face-auth.service';
import { GOVERNORATES, governoratesOf } from '../../../core/utils/governorates';
import { CameraCaptureComponent } from '../../../shared/components/camera-capture/camera-capture.component';
import { jordanPhoneValidator } from '../../../shared/validators';
import { AuthShellComponent } from '../auth-shell.component';
import { authErrorKey } from '../auth-errors';
import { PasswordVisibilityComponent } from '../password-visibility.component';

type RegisterRole = Exclude<Role, 'Admin' | 'DeliveryWorker'>;

function passwordsMatch(group: AbstractControl): ValidationErrors | null {
  const { password, confirm } = group.value as { password: string; confirm: string };
  return password && confirm && password !== confirm ? { passwordMismatch: true } : null;
}

/** إنشاء حساب: البيانات ← النشاط التجاري (للشركة والمزوّد) ← الوجه ← الحفظ. */
@Component({
  selector: 'app-register-page',
  imports: [
    AuthShellComponent,
    ReactiveFormsModule,
    RouterLink,
    MatStepperModule,
    MatFormFieldModule,
    MatInputModule,
    MatButtonModule,
    MatButtonToggleModule,
    MatIconModule,
    MatProgressSpinnerModule,
    MatSelectModule,
    TranslatePipe,
    CameraCaptureComponent,
    PasswordVisibilityComponent,
  ],
  providers: [
    {
      provide: MatStepperIntl,
      useFactory: () => {
        const labels = new MatStepperIntl();
        const optional = translate('authDesign.optional');
        effect(() => {
          labels.optionalLabel = String(optional());
          labels.changes.next();
        });
        return labels;
      },
    },
  ],
  templateUrl: './register.page.html',
  styleUrls: ['../auth.scss', '../auth-camera.scss', './register.page.scss'],
})
export class RegisterPage {
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly auth = inject(AuthService);
  private readonly face = inject(FaceAuthService);
  private readonly router = inject(Router);

  protected readonly roles: RegisterRole[] = [
    'Customer',
    'Company',
    'ServiceProvider',
    'DeliveryCompany',
  ];

  protected readonly account = this.fb.group(
    {
      role: this.fb.control<RegisterRole>('Customer'),
      fullName: ['', [Validators.required, Validators.minLength(3)]],
      email: ['', [Validators.required, Validators.email]],
      phone: ['', [Validators.required, jordanPhoneValidator]],
      password: ['', [Validators.required, Validators.minLength(6)]],
      confirm: ['', Validators.required],
    },
    { validators: passwordsMatch },
  );

  protected readonly business = this.fb.group({
    name: ['', Validators.required],
    description: ['', [Validators.required, Validators.minLength(20)]],
    city: ['', Validators.required],
    location: ['', Validators.required],
    coveredAreas: this.fb.control<string[]>([]),
    website: [''],
  });

  private readonly role = toSignal(this.account.controls.role.valueChanges, {
    initialValue: this.account.controls.role.value,
  });
  protected readonly governorates = GOVERNORATES;
  protected readonly isBusiness = computed(() => this.role() !== 'Customer');

  protected readonly faceToken = signal<string | null>(null);
  protected readonly faceBusy = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected enrollFace(image: string): void {
    this.faceBusy.set(true);
    this.error.set(null);
    this.face.enroll(image).subscribe({
      next: (token) => {
        this.faceToken.set(token);
        this.faceBusy.set(false);
      },
      error: (err: unknown) => {
        this.faceBusy.set(false);
        this.error.set(authErrorKey(err));
      },
    });
  }

  protected submit(): void {
    if (this.account.invalid || (this.isBusiness() && this.business.invalid)) return;
    const a = this.account.getRawValue();
    const b = this.business.getRawValue();
    this.saving.set(true);
    this.error.set(null);
    this.auth
      .register({
        role: a.role,
        fullName: a.fullName.trim(),
        email: a.email.trim(),
        phone: a.phone.trim(),
        password: a.password,
        faceToken: this.faceToken() ?? undefined,
        business: this.isBusiness()
          ? {
              name: b.name.trim(),
              description: b.description.trim(),
              city: b.city.trim(),
              location: b.location.trim(),
              website: b.website.trim() || undefined,
              coveredAreas: governoratesOf(b.coveredAreas),
              gallery: [],
            }
          : undefined,
      })
      .subscribe({
        next: (user) => {
          this.saving.set(false);
          void this.router.navigateByUrl(
            user.status === 'Pending' ? '/account/pending' : homeRouteFor(user.role),
          );
        },
        error: (err: unknown) => {
          this.saving.set(false);
          this.error.set(authErrorKey(err));
        },
      });
  }
}
