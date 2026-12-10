import { Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { HasUnsavedChanges } from '../../core/guards/unsaved-changes.guard';
import { AccountService } from '../../core/services/account.service';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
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
    TranslatePipe,
    ImageUploaderComponent,
    CameraCaptureComponent,
  ],
  template: `
    <section class="container page narrow">
      <a class="back" routerLink="/me"
        ><mat-icon class="flip">arrow_forward</mat-icon> {{ 'nav.myAccount' | translate }}</a
      >
      <div class="profile-head">
        <img
          class="avatar"
          [src]="form.controls.avatarUrl.value || 'images/placeholder.svg'"
          alt=""
        />
        <div>
          <h1>{{ 'me.profile' | translate }}</h1>
          <span class="muted">{{ auth.currentUser()?.email }}</span>
        </div>
      </div>

      <form [formGroup]="form" (ngSubmit)="save()" novalidate>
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
        <span class="muted">{{ 'me.avatar' | translate }}</span>
        <app-image-uploader
          [images]="form.controls.avatarUrl.value ? [form.controls.avatarUrl.value] : []"
          (imagesChange)="setAvatar($event)"
          [max]="1"
          [allowLinks]="true"
          folder="avatars"
        />
        <div class="actions">
          <button mat-flat-button type="submit" [disabled]="saving() || form.pristine">
            {{ 'common.save' | translate }}
          </button>
        </div>
      </form>

      <section class="panel" aria-labelledby="profile-face-title">
        <h2 id="profile-face-title">{{ 'authDesign.faceMethod' | translate }}</h2>
        <button
          mat-stroked-button
          type="button"
          [disabled]="faceBusy()"
          (click)="showFaceForm.set(!showFaceForm()); facePassword.reset()"
        >
          {{ (showFaceForm() ? 'common.cancel' : 'auth.manageFace') | translate }}
        </button>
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
      </section>
    </section>
  `,
  styleUrl: './account.scss',
})
export class ProfilePage implements OnInit, HasUnsavedChanges {
  protected readonly auth = inject(AuthService);
  private readonly account = inject(AccountService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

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

  ngOnInit(): void {
    const u = this.auth.currentUser();
    if (u) this.form.reset({ fullName: u.fullName, phone: u.phone, avatarUrl: u.avatarUrl ?? '' });
  }

  hasUnsavedChanges(): boolean {
    return this.form.dirty && !this.saving();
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
