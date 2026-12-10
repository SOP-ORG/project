import { Component, inject, OnInit, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { switchMap } from 'rxjs';
import { BusinessProfile } from '../../core/models';
import { HasUnsavedChanges } from '../../core/guards/unsaved-changes.guard';
import { AccountService } from '../../core/services/account.service';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { PHONE_PATTERN } from '../../core/utils/account.utils';
import { GOVERNORATES, governoratesOf } from '../../core/utils/governorates';
import { ImageUploaderComponent } from '../../shared/components/image-uploader/image-uploader.component';
import { scrollToFirstInvalid } from '../../core/utils/form-focus.utils';

const text = (max: number, required = true) =>
  new FormControl('', {
    nonNullable: true,
    validators: [
      ...(required ? [Validators.required, Validators.pattern(/\S/)] : []),
      Validators.maxLength(max),
    ],
  });

/** يحوّل نصاً مفصولاً بفواصل (عربية أو إنجليزية) إلى قائمة نظيفة بلا تكرار. */
export function splitList(value: string): string[] {
  return [
    ...new Set(
      value
        .split(/[,،]/)
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  ];
}

/**
 * الملف التجاري للشركة أو المزوّد: الاسم والوصف والمدينة والمناطق والشعار والغلاف والمعرض،
 * مع اسم المسؤول وهاتفه. يظهر للعامة في /businesses/:id. [الدليل: BusinessProfileFormPage]
 */
@Component({
  selector: 'app-business-profile-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    TranslatePipe,
    ImageUploaderComponent,
  ],
  template: `
    <form [formGroup]="form" (ngSubmit)="save()" novalidate>
      <header class="head">
        <h2>{{ 'bizProfile.title' | translate }}</h2>
        @if (userId()) {
          <a mat-button [routerLink]="['/businesses', userId()]" target="_blank">
            <mat-icon>open_in_new</mat-icon>{{ 'bizProfile.viewPublic' | translate }}
          </a>
        }
      </header>

      <fieldset>
        <legend>{{ 'bizProfile.business' | translate }}</legend>
        <mat-form-field appearance="outline">
          <mat-label>{{ 'bizProfile.name' | translate }}</mat-label>
          <input matInput formControlName="name" maxlength="100" />
          @if (form.controls.name.invalid) {
            <mat-error>{{ 'validation.required' | translate }}</mat-error>
          }
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label>{{ 'me.city' | translate }}</mat-label>
          <input matInput formControlName="city" maxlength="60" />
          @if (form.controls.city.invalid) {
            <mat-error>{{ 'validation.required' | translate }}</mat-error>
          }
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label>{{ 'bizProfile.location' | translate }}</mat-label>
          <input matInput formControlName="location" maxlength="150" />
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label>{{ 'bizProfile.website' | translate }}</mat-label>
          <input matInput formControlName="website" type="url" dir="ltr" maxlength="200" />
          @if (form.controls.website.invalid) {
            <mat-error>{{ 'bizProfile.websiteInvalid' | translate }}</mat-error>
          }
        </mat-form-field>
        <mat-form-field appearance="outline" class="wide">
          <mat-label>{{ 'bizProfile.description' | translate }}</mat-label>
          <textarea matInput rows="4" formControlName="description" maxlength="2000"></textarea>
          @if (form.controls.description.hasError('minlength')) {
            <mat-error>{{ 'validation.minLength' | translate: { n: 20 } }}</mat-error>
          } @else if (form.controls.description.invalid) {
            <mat-error>{{ 'validation.required' | translate }}</mat-error>
          }
        </mat-form-field>
        <mat-form-field appearance="outline" class="wide">
          <mat-label>{{ 'biz.coveredAreas' | translate }}</mat-label>
          <mat-select formControlName="coveredAreas" multiple>
            @for (g of governorates; track g) {
              <mat-option [value]="g">{{ 'governorates.' + g | translate }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
      </fieldset>

      <fieldset>
        <legend>{{ 'bizProfile.images' | translate }}</legend>
        <div class="wide images">
          <div class="media-group">
            <span>{{ 'bizProfile.logo' | translate }}</span>
            <app-image-uploader
              [images]="one('logoUrl')"
              (imagesChange)="setOne('logoUrl', $event)"
              [max]="1"
              [allowLinks]="true"
              folder="logos"
            />
          </div>
          <div class="media-group">
            <span>{{ 'bizProfile.cover' | translate }}</span>
            <app-image-uploader
              [images]="one('coverUrl')"
              (imagesChange)="setOne('coverUrl', $event)"
              [max]="1"
              [allowLinks]="true"
              folder="covers"
            />
          </div>
          <div class="media-group portfolio">
            <span>{{ 'biz.gallery' | translate }}</span>
            <app-image-uploader
              [images]="form.controls.gallery.value"
              (imagesChange)="setGallery($event)"
              [max]="12"
              [allowLinks]="true"
              folder="gallery"
            />
          </div>
        </div>
      </fieldset>

      <fieldset>
        <legend>{{ 'bizProfile.contact' | translate }}</legend>
        <mat-form-field appearance="outline">
          <mat-label>{{ 'me.fullName' | translate }}</mat-label>
          <input matInput formControlName="fullName" maxlength="80" />
          @if (form.controls.fullName.invalid) {
            <mat-error>{{ 'validation.required' | translate }}</mat-error>
          }
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label>{{ 'me.phone' | translate }}</mat-label>
          <input matInput formControlName="phone" type="tel" dir="ltr" maxlength="20" />
          @if (form.controls.phone.invalid) {
            <mat-error>{{ 'me.phoneInvalid' | translate }}</mat-error>
          }
        </mat-form-field>
      </fieldset>

      <div class="submit">
        <button mat-flat-button type="submit" [disabled]="saving() || form.pristine">
          {{ 'common.save' | translate }}
        </button>
      </div>
    </form>
  `,
  styleUrl: './listing-form.scss',
  styles: `
    .images {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr));
      gap: 16px;
    }
    .media-group {
      display: grid;
      align-content: start;
      gap: 8px;
      min-inline-size: 0;
      padding: 12px;
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      background: color-mix(in srgb, var(--surface) 60%, transparent);
    }
    .media-group > span {
      font-weight: 650;
    }
    .portfolio {
      grid-column: 1 / -1;
    }
    .submit {
      padding: 10px 14px;
      border: 1px solid var(--glass-edge, var(--border));
      border-radius: var(--radius);
      background: var(--glass-frost, var(--surface));
      backdrop-filter: var(--glass-blur, blur(20px));
    }
    .muted {
      color: var(--muted);
    }
  `,
})
export class BusinessProfilePage implements OnInit, HasUnsavedChanges {
  protected readonly governorates = GOVERNORATES;
  private readonly auth = inject(AuthService);
  private readonly account = inject(AccountService);
  private readonly toast = inject(ToastService);

  protected readonly saving = signal(false);
  protected readonly userId = signal<string | null>(null);

  protected readonly form = new FormGroup({
    name: text(100),
    city: text(60),
    location: text(150, false),
    website: new FormControl('', {
      nonNullable: true,
      validators: [
        Validators.pattern(/^(https?:\/\/)?[^\s.]+\.[^\s]{2,}$/),
        Validators.maxLength(200),
      ],
    }),
    description: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(20), Validators.maxLength(2000)],
    }),
    coveredAreas: new FormControl<string[]>([], { nonNullable: true }),
    logoUrl: new FormControl('', { nonNullable: true }),
    coverUrl: new FormControl('', { nonNullable: true }),
    gallery: new FormControl<string[]>([], { nonNullable: true }),
    fullName: text(80),
    phone: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern(PHONE_PATTERN)],
    }),
  });

  ngOnInit(): void {
    const u = this.auth.currentUser();
    if (!u) return;
    this.userId.set(u.id);
    this.fill(u.business, u.fullName, u.phone);
  }

  hasUnsavedChanges(): boolean {
    return this.form.dirty && !this.saving();
  }

  protected one(key: 'logoUrl' | 'coverUrl'): string[] {
    const v = this.form.controls[key].value;
    return v ? [v] : [];
  }

  protected setOne(key: 'logoUrl' | 'coverUrl', list: string[]): void {
    this.form.controls[key].setValue(list[0] ?? '');
    this.form.markAsDirty();
  }

  protected setGallery(list: string[]): void {
    this.form.controls.gallery.setValue(list);
    this.form.markAsDirty();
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
    const website = v.website.trim();
    const business: BusinessProfile = {
      ...(user.business ?? { gallery: [], coveredAreas: [] }),
      name: v.name.trim(),
      city: v.city.trim(),
      location: v.location.trim(),
      website: website
        ? /^https?:\/\//.test(website)
          ? website
          : `https://${website}`
        : undefined,
      description: v.description.trim(),
      coveredAreas: governoratesOf(v.coveredAreas),
      logoUrl: v.logoUrl || undefined,
      coverUrl: v.coverUrl || undefined,
      gallery: v.gallery,
    };
    this.saving.set(true);
    this.account
      .updateBusiness(user, business)
      .pipe(
        switchMap((u) =>
          this.account.updateProfile(u, { fullName: v.fullName.trim(), phone: v.phone.trim() }),
        ),
      )
      .subscribe({
        next: (u) => {
          this.saving.set(false);
          this.fill(u.business, u.fullName, u.phone);
          this.toast.success('me.saved');
        },
        error: () => {
          this.saving.set(false);
          this.toast.error('errors.generic');
        },
      });
  }

  private fill(b: BusinessProfile | undefined, fullName: string, phone: string): void {
    this.form.reset({
      name: b?.name ?? '',
      city: b?.city ?? '',
      location: b?.location ?? '',
      website: b?.website ?? '',
      description: b?.description ?? '',
      coveredAreas: governoratesOf(b?.coveredAreas),
      logoUrl: b?.logoUrl ?? '',
      coverUrl: b?.coverUrl ?? '',
      gallery: b?.gallery ?? [],
      fullName,
      phone,
    });
  }
}
