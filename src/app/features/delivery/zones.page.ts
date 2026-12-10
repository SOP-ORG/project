import { CityNamePipe } from '../../shared/pipes/city-name.pipe';
import { Component, inject, signal } from '@angular/core';
import {
  AbstractControl,
  FormArray,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { TranslatePipe } from '@ngx-translate/core';
import { HasUnsavedChanges } from '../../core/guards/unsaved-changes.guard';
import { DeliveryZone } from '../../core/models';
import { AccountService } from '../../core/services/account.service';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { JORDAN_CITIES, normalizeCity } from '../../core/utils/delivery.utils';
import { scrollToFirstInvalid } from '../../core/utils/form-focus.utils';
import { positivePriceValidator } from '../../shared/validators';

type ZoneGroup = FormGroup<{ city: FormControl<string>; fee: FormControl<number | null> }>;

/** مدينة واحدة لا تتكرر في المناطق. */
function uniqueCities(array: AbstractControl): ValidationErrors | null {
  const seen = new Set<string>();
  for (const g of (array as FormArray<ZoneGroup>).controls) {
    const key = normalizeCity(g.controls.city.value);
    if (!key) continue;
    if (seen.has(key)) return { duplicateCity: true };
    seen.add(key);
  }
  return null;
}

/**
 * مناطق الخدمة ورسومها: لكل مدينة تخدمها الشركة رسم توصيل واحد.
 * العميل يرى الشركة فقط إن كانت تخدم مدينة عنوانه، والرسم هو رسم تلك المدينة.
 */
@Component({
  selector: 'app-zones-page',
  imports: [
    CityNamePipe,
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    TranslatePipe,
  ],
  template: `
    <header class="head">
      <h2>{{ 'delivery.zonesTitle' | translate }}</h2>
      <button mat-stroked-button type="button" (click)="add()">
        <mat-icon>add_location_alt</mat-icon>{{ 'delivery.addZone' | translate }}
      </button>
    </header>
    <p class="muted">{{ 'delivery.zonesHint' | translate }}</p>

    <form [formGroup]="form" (ngSubmit)="save()">
      @for (g of zones.controls; track g; let i = $index) {
        <div class="grid" [formGroup]="g">
          <mat-form-field appearance="outline">
            <mat-label>{{ 'me.city' | translate }}</mat-label>
            <mat-select formControlName="city">
              @for (c of cities; track c) {
                <mat-option [value]="c">{{ c | cityName | translate }}</mat-option>
              }
            </mat-select>
            @if (g.controls.city.invalid) {
              <mat-error>{{ 'validation.required' | translate }}</mat-error>
            }
          </mat-form-field>
          <mat-form-field appearance="outline">
            <mat-label>{{ 'delivery.zoneFee' | translate }}</mat-label>
            <input matInput type="number" min="0" step="0.5" formControlName="fee" />
            <span matTextSuffix>JOD</span>
            @if (g.controls.fee.invalid) {
              <mat-error>{{ 'validation.positivePrice' | translate }}</mat-error>
            }
          </mat-form-field>
          <div class="actions">
            <button
              mat-icon-button
              type="button"
              (click)="remove(i)"
              [attr.aria-label]="'common.remove' | translate"
            >
              <mat-icon>delete</mat-icon>
            </button>
          </div>
        </div>
      }
      @if (zones.hasError('duplicateCity')) {
        <p class="error" role="alert">{{ 'delivery.duplicateCity' | translate }}</p>
      }
      <button mat-flat-button type="submit" [disabled]="saving()">
        {{ 'common.save' | translate }}
      </button>
    </form>
  `,
  styleUrl: './delivery.scss',
})
export class ZonesPage implements HasUnsavedChanges {
  private readonly auth = inject(AuthService);
  private readonly account = inject(AccountService);
  private readonly toast = inject(ToastService);

  protected readonly cities = JORDAN_CITIES;
  protected readonly saving = signal(false);

  protected readonly zones = new FormArray<ZoneGroup>([], uniqueCities);
  protected readonly form = new FormGroup({ zones: this.zones });

  constructor() {
    const current = this.auth.currentUser()?.business?.deliveryZones ?? [];
    current.forEach((z) => this.zones.push(this.group(z)));
    if (!current.length) this.add();
    this.form.markAsPristine();
  }

  hasUnsavedChanges(): boolean {
    return this.form.dirty && !this.saving();
  }

  protected add(): void {
    this.zones.push(this.group());
    this.form.markAsDirty();
  }

  protected remove(i: number): void {
    this.zones.removeAt(i);
    this.form.markAsDirty();
  }

  protected save(): void {
    const user = this.auth.currentUser();
    if (!user?.business) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.toast.error('validation.fixErrors');
      scrollToFirstInvalid();
      return;
    }
    const deliveryZones: DeliveryZone[] = this.zones.controls.map((g) => ({
      city: g.controls.city.value,
      fee: Number(g.controls.fee.value),
    }));
    this.saving.set(true);
    this.account.updateBusiness(user, { ...user.business, deliveryZones }).subscribe({
      next: () => {
        this.saving.set(false);
        this.form.markAsPristine();
        this.toast.success('me.saved');
      },
      error: () => {
        this.saving.set(false);
        this.toast.error('errors.generic');
      },
    });
  }

  private group(z?: DeliveryZone): ZoneGroup {
    return new FormGroup({
      city: new FormControl(z?.city ?? '', { nonNullable: true, validators: Validators.required }),
      fee: new FormControl<number | null>(z?.fee ?? null, [
        Validators.required,
        positivePriceValidator,
        Validators.max(1000),
      ]),
    });
  }
}
