import { Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { HasUnsavedChanges } from '../../core/guards/unsaved-changes.guard';
import { AccountService } from '../../core/services/account.service';
import { AuthService, homeRouteFor } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { UploadService } from '../../core/services/upload.service';
import { PHONE_PATTERN } from '../../core/utils/account.utils';
import { ImageUploaderComponent } from '../../shared/components/image-uploader/image-uploader.component';
import { CameraCaptureComponent } from '../../shared/components/camera-capture/camera-capture.component';
import { scrollToFirstInvalid } from '../../core/utils/form-focus.utils';
import { authErrorKey } from '../auth/auth-errors';

/**
 * الملف الشخصي: الاسم والهاتف والصورة. البريد للعرض فقط (مرتبط بـ Firebase).
 * [الدليل: /me/profile] صالحة لكل الأدوار.
 */
@Component({
  selector: 'app-profile-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
    TranslatePipe,
    ImageUploaderComponent,
    CameraCaptureComponent,
  ],
  template: `
    <section class="container page pf">
      <a class="back" [routerLink]="backLink()"
        ><mat-icon class="flip">arrow_forward</mat-icon>
        {{ (isCustomer() ? 'nav.myAccount' : 'nav.dashboard') | translate }}</a
      >

      <header class="pf-hero kit-glass">
        <div class="pf-avatar-wrap">
          <button
            type="button"
            class="pf-avatar-btn"
            [disabled]="avatarBusy() || !uploader.configured"
            [attr.aria-label]="'me.avatar' | translate"
            [title]="'me.avatar' | translate"
            (click)="avatarInput.click()"
          >
            <img
              class="pf-avatar"
              [src]="form.controls.avatarUrl.value || 'images/placeholder.svg'"
              alt=""
            />
            <span class="pf-avatar-cam" aria-hidden="true">
              @if (avatarBusy()) {
                <mat-spinner diameter="22" />
              } @else {
                <mat-icon>photo_camera</mat-icon>
              }
            </span>
          </button>
          <input #avatarInput type="file" accept="image/*" hidden (change)="onAvatarFile($event)" />
          @if (form.controls.avatarUrl.value && !avatarBusy()) {
            <button
              type="button"
              class="pf-avatar-del"
              [attr.aria-label]="'upload.remove' | translate"
              [title]="'upload.remove' | translate"
              (click)="setAvatar([])"
            >
              <mat-icon>close</mat-icon>
            </button>
          }
        </div>
        <div class="pf-id">
          <h1>{{ auth.currentUser()?.fullName || ('me.profile' | translate) }}</h1>
          <span class="pf-mail" dir="ltr">{{ auth.currentUser()?.email }}</span>
          @if (auth.currentUser()?.role; as role) {
            <span class="kit-pill pf-role">{{ 'role.' + role | translate }}</span>
          }
        </div>
      </header>

      <div class="pf-grid">
        <form class="pf-card kit-glass" [formGroup]="form" (ngSubmit)="save()" novalidate>
          <h2><mat-icon aria-hidden="true">badge</mat-icon>{{ 'me.personalInfo' | translate }}</h2>
          <div class="row">
            <mat-form-field appearance="outline">
              <mat-label>{{ 'me.fullName' | translate }}</mat-label>
              <input matInput formControlName="fullName" maxlength="80" />
              @if (form.controls.fullName.invalid) {
                <mat-error>{{ 'validation.required' | translate }}</mat-error>
              }
            </mat-form-field>
            <mat-form-field appearance="outline">
              <mat-label>{{ 'me.phone' | translate }}</mat-label>
              <input matInput formControlName="phone" type="tel" maxlength="20" dir="ltr" />
              @if (form.controls.phone.invalid) {
                <mat-error>{{ 'me.phoneInvalid' | translate }}</mat-error>
              }
            </mat-form-field>
          </div>
          @if (!uploader.configured) {
            <div class="pf-photo">
              <span class="muted">{{ 'me.avatar' | translate }}</span>
              <app-image-uploader
                [images]="form.controls.avatarUrl.value ? [form.controls.avatarUrl.value] : []"
                (imagesChange)="setAvatar($event)"
                [max]="1"
                [allowLinks]="true"
                folder="avatars"
              />
            </div>
          }
          <div class="actions">
            <button mat-flat-button type="submit" [disabled]="saving() || form.pristine">
              {{ 'common.save' | translate }}
            </button>
          </div>
        </form>

        <div class="pf-side">
          <form
            class="pf-card kit-glass"
            [formGroup]="passwordForm"
            (ngSubmit)="changePassword()"
            novalidate
            aria-labelledby="profile-password-title"
          >
            <h2 id="profile-password-title">
              <mat-icon aria-hidden="true">lock</mat-icon>{{ 'me.changePassword' | translate }}
            </h2>
            <mat-form-field appearance="outline">
              <mat-label>{{ 'me.currentPassword' | translate }}</mat-label>
              <input
                matInput
                type="password"
                formControlName="current"
                autocomplete="current-password"
              />
              <mat-error>{{ 'validation.required' | translate }}</mat-error>
            </mat-form-field>
            <mat-form-field appearance="outline">
              <mat-label>{{ 'me.newPassword' | translate }}</mat-label>
              <input matInput type="password" formControlName="next" autocomplete="new-password" />
              <mat-error>{{ 'validation.minLength' | translate: { n: 6 } }}</mat-error>
            </mat-form-field>
            <div class="actions">
              <button mat-stroked-button type="submit" [disabled]="changingPassword()">
                {{ 'me.changePassword' | translate }}
              </button>
            </div>
          </form>

          <section class="pf-card kit-glass" aria-labelledby="profile-face-title">
            <h2 id="profile-face-title">
              <mat-icon aria-hidden="true">face</mat-icon>{{ 'authDesign.faceMethod' | translate }}
            </h2>
            @if (showFaceForm()) {
              <p class="muted">{{ 'auth.confirmFacePassword' | translate }}</p>
              <mat-form-field appearance="outline">
                <mat-label>{{ 'auth.password' | translate }}</mat-label>
                <input
                  matInput
                  type="password"
                  autocomplete="current-password"
                  [formControl]="facePassword"
                />
              </mat-form-field>
              @if (facePassword.valid && !faceBusy()) {
                <app-camera-capture (captured)="saveFace($event)" />
              }
            }
            @if (faceBusy()) {
              <p role="status">{{ 'auth.checking' | translate }}</p>
            }
            <div class="actions">
              <button
                mat-stroked-button
                type="button"
                [disabled]="faceBusy()"
                (click)="showFaceForm.set(!showFaceForm()); facePassword.reset()"
              >
                {{ (showFaceForm() ? 'common.cancel' : 'auth.manageFace') | translate }}
              </button>
            </div>
          </section>
        </div>
      </div>
    </section>
  `,
  styleUrl: './account.scss',
})
export class ProfilePage implements OnInit, HasUnsavedChanges {
  protected readonly auth = inject(AuthService);
  private readonly account = inject(AccountService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly isCustomer = computed(() => this.auth.role() === 'Customer');
  protected readonly backLink = computed(() =>
    this.isCustomer() ? '/me' : homeRouteFor(this.auth.role()),
  );
  protected readonly uploader = inject(UploadService);
  protected readonly avatarBusy = signal(false);
  protected readonly saving = signal(false);
  protected readonly faceBusy = signal(false);
  protected readonly showFaceForm = signal(false);
  protected readonly facePassword = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required],
  });
  protected readonly form = new FormGroup({
    fullName: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern(/\S/), Validators.maxLength(80)],
    }),
    phone: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern(PHONE_PATTERN)],
    }),
    avatarUrl: new FormControl('', { nonNullable: true }),
  });

  protected readonly changingPassword = signal(false);
  protected readonly passwordForm = new FormGroup({
    current: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    next: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(6)],
    }),
  });

  protected changePassword(): void {
    if (this.changingPassword()) return;
    if (this.passwordForm.invalid) {
      this.passwordForm.markAllAsTouched();
      return;
    }
    const { current, next } = this.passwordForm.getRawValue();
    this.changingPassword.set(true);
    this.auth
      .changePassword(current, next)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.changingPassword.set(false);
          this.passwordForm.reset();
          this.toast.success('me.passwordChanged');
        },
        error: (error: unknown) => {
          this.changingPassword.set(false);
          this.toast.error(authErrorKey(error));
        },
      });
  }

  ngOnInit(): void {
    const u = this.auth.currentUser();
    if (u) this.form.reset({ fullName: u.fullName, phone: u.phone, avatarUrl: u.avatarUrl ?? '' });
  }

  hasUnsavedChanges(): boolean {
    return this.form.dirty && !this.saving();
  }

  /** اختيار صورة من الدائرة: ترفع فوراً وتصير الصورة الحالية (تُحفظ بزر الحفظ). */
  protected onAvatarFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || this.avatarBusy()) return;
    this.avatarBusy.set(true);
    this.uploader
      .upload(file, 'avatars')
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (url) => this.setAvatar([url]),
        error: (err: Error) => {
          this.avatarBusy.set(false);
          this.toast.error(err.message === 'FILE_TOO_LARGE' ? 'upload.tooLarge' : 'upload.failed');
        },
        complete: () => this.avatarBusy.set(false),
      });
  }

  protected setAvatar(list: string[]): void {
    this.form.controls.avatarUrl.setValue(list[0] ?? '');
    this.form.markAsDirty();
  }

  protected saveFace(image: string): void {
    if (this.faceBusy() || this.facePassword.invalid) return;
    const password = this.facePassword.value;
    this.facePassword.reset();
    this.faceBusy.set(true);
    this.auth
      .enrollCurrentFace(image, password)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.faceBusy.set(false);
          this.showFaceForm.set(false);
          this.toast.success('auth.faceSaved');
        },
        error: (error: unknown) => {
          this.faceBusy.set(false);
          this.toast.error(authErrorKey(error));
        },
      });
  }

  protected save(): void {
    const user = this.auth.currentUser();
    if (!user) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.toast.error('validation.fixErrors');
      scrollToFirstInvalid();
      return;
    }
    const v = this.form.getRawValue();
    this.saving.set(true);
    this.account
      .updateProfile(user, {
        fullName: v.fullName.trim(),
        phone: v.phone.trim(),
        avatarUrl: v.avatarUrl || undefined,
      })
      .subscribe({
        next: (u) => {
          this.saving.set(false);
          this.form.reset({ fullName: u.fullName, phone: u.phone, avatarUrl: u.avatarUrl ?? '' });
          this.toast.success('me.saved');
        },
        error: () => {
          this.saving.set(false);
          this.toast.error('errors.generic');
        },
      });
  }
}
