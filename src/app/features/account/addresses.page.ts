import { CityNamePipe } from '../../shared/pipes/city-name.pipe';
import {
  LatLng,
  LocationPickerComponent,
} from '../../shared/components/location-picker/location-picker.component';
import { Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { filter, switchMap } from 'rxjs';
import { Address } from '../../core/models';
import { AccountService } from '../../core/services/account.service';
import { AuthService } from '../../core/services/auth.service';
import { ToastService } from '../../core/services/toast.service';
import { openConfirmDialog } from '../../shared/components/confirm-dialog/confirm-dialog.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';

const required = () => [Validators.required, Validators.pattern(/\S/), Validators.maxLength(100)];

/** عناوين التوصيل: إضافة وتعديل وحذف. [الدليل: /me/addresses] */
import { JORDAN_CITIES } from '../../core/utils/delivery.utils';

@Component({
  selector: 'app-addresses-page',
  imports: [
    CityNamePipe,
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    TranslatePipe,
    LocationPickerComponent,
    EmptyStateComponent,
  ],
  template: `
    <section class="container page narrow">
      <a class="back" routerLink="/me"
        ><mat-icon class="flip">arrow_forward</mat-icon> {{ 'nav.myAccount' | translate }}</a
      >
      <div class="head">
        <h1>{{ 'me.addresses' | translate }}</h1>
        @if (!editingId()) {
          <button mat-stroked-button (click)="startNew()">
            <mat-icon>add_location_alt</mat-icon>{{ 'checkout.newAddress' | translate }}
          </button>
        }
      </div>

      @if (editingId()) {
        <form [formGroup]="form" (ngSubmit)="save()" novalidate>
          <div class="row">
            <mat-form-field appearance="outline">
              <mat-label>{{ 'checkout.addressLabel' | translate }}</mat-label>
              <input matInput formControlName="label" />
            </mat-form-field>
            <mat-form-field appearance="outline">
              <mat-label>{{ 'me.city' | translate }}</mat-label>
              <mat-select formControlName="city">
                @for (c of cities; track c) {
                  <mat-option [value]="c">{{ c | cityName | translate }}</mat-option>
                }
              </mat-select>
            </mat-form-field>
          </div>
          <mat-form-field appearance="outline">
            <mat-label>{{ 'checkout.street' | translate }}</mat-label>
            <input matInput formControlName="street" />
          </mat-form-field>
          <app-location-picker [value]="location()" (picked)="location.set($event)" />
          <mat-form-field appearance="outline">
            <mat-label>{{ 'checkout.details' | translate }}</mat-label>
            <input matInput formControlName="details" maxlength="200" />
          </mat-form-field>
          <div class="actions">
            <button mat-flat-button type="submit" [disabled]="form.invalid || busy()">
              {{ 'common.save' | translate }}
            </button>
            <button mat-button type="button" (click)="editingId.set(null)">
              {{ 'common.cancel' | translate }}
            </button>
          </div>
        </form>
      }

      <div class="list">
        @for (a of auth.currentUser()?.addresses ?? []; track a.id) {
          <div class="card">
            <mat-icon>home_pin</mat-icon>
            <div class="grow">
              <strong>{{ a.label }}</strong>
              <span>{{ a.city | cityName | translate }} — {{ a.street }}</span>
              @if (a.details) {
                <span class="muted">{{ a.details }}</span>
              }
            </div>
            <button mat-icon-button (click)="edit(a)" [attr.aria-label]="'common.edit' | translate">
              <mat-icon>edit</mat-icon>
            </button>
            <button
              mat-icon-button
              (click)="remove(a)"
              [disabled]="busy()"
              [attr.aria-label]="'common.remove' | translate"
            >
              <mat-icon>delete</mat-icon>
            </button>
          </div>
        } @empty {
          @if (!editingId()) {
            <app-empty-state icon="home_pin" message="me.noAddresses" />
          }
        }
      </div>
    </section>
  `,
  styleUrl: './account.scss',
})
export class AddressesPage {
  protected readonly location = signal<LatLng | null>(null);
  protected readonly cities = JORDAN_CITIES;
  protected readonly auth = inject(AuthService);
  private readonly account = inject(AccountService);
  private readonly toast = inject(ToastService);
  private readonly dialog = inject(MatDialog);

  /** معرّف العنوان الجاري تعديله، أو 'new'. */
  protected readonly editingId = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly form = new FormGroup({
    label: new FormControl('', { nonNullable: true, validators: required() }),
    city: new FormControl('', { nonNullable: true, validators: required() }),
    street: new FormControl('', { nonNullable: true, validators: required() }),
    details: new FormControl('', { nonNullable: true }),
  });

  protected startNew(): void {
    this.form.reset();
    this.location.set(null);
    this.editingId.set('new');
  }

  protected edit(a: Address): void {
    this.form.reset({ label: a.label, city: a.city, street: a.street, details: a.details ?? '' });
    this.location.set(a.lat != null && a.lng != null ? { lat: a.lat, lng: a.lng } : null);
    this.editingId.set(a.id);
  }

  protected save(): void {
    const user = this.auth.currentUser();
    const id = this.editingId();
    if (!user || !id || this.form.invalid) return;
    const v = this.form.getRawValue();
    const address: Address = {
      id: id === 'new' ? crypto.randomUUID() : id,
      label: v.label.trim(),
      city: v.city.trim(),
      street: v.street.trim(),
      ...(this.location() ?? {}),
      details: v.details.trim() || undefined,
    };
    this.busy.set(true);
    this.account.saveAddress(user, address).subscribe({
      next: () => {
        this.busy.set(false);
        this.editingId.set(null);
        this.toast.success('me.saved');
      },
      error: () => {
        this.busy.set(false);
        this.toast.error('errors.generic');
      },
    });
  }

  protected remove(a: Address): void {
    const user = this.auth.currentUser();
    if (!user) return;
    openConfirmDialog(this.dialog, {
      title: 'me.deleteAddress',
      message: 'me.deleteAddressMsg',
      params: { label: a.label },
      confirmText: 'common.remove',
      danger: true,
    })
      .pipe(
        filter(Boolean),
        switchMap(() => {
          this.busy.set(true);
          return this.account.deleteAddress(user, a.id);
        }),
      )
      .subscribe({
        next: () => this.busy.set(false),
        error: () => {
          this.busy.set(false);
          this.toast.error('errors.generic');
        },
      });
  }
}
