import { CityNamePipe } from '../../shared/pipes/city-name.pipe';
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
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
import { MatCheckboxModule } from '@angular/material/checkbox';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { TranslatePipe } from '@ngx-translate/core';
import { catchError, map, Observable, of, startWith } from 'rxjs';
import { silentContext } from '../../core/http/http-context';
import { Address, PackageItem, Product, Quote, Rfq, ServiceItem, User } from '../../core/models';
import { UsersApiService } from '../../core/services/api';
import { ListingService } from '../../core/services/listing.service';
import { RfqConversion } from '../../core/services/rfq.service';
import { DeliveryService } from '../../core/services/delivery.service';
import { commonCompanyIds, DeliveryQuote } from '../../core/utils/delivery.utils';
import { DeliveryPickerComponent } from '../../shared/components/delivery-picker/delivery-picker.component';
import { todayLocal } from '../../core/utils/date.utils';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { timeRangeValidator } from '../../shared/validators';

export interface ConvertDialogData {
  rfq: Rfq;
  quote: Quote;
  user: User;
}

function uniqueItems(arr: AbstractControl): ValidationErrors | null {
  const ids = (arr as FormArray).controls.map((c) => c.get('itemId')?.value).filter(Boolean);
  return new Set(ids).size === ids.length ? null : { duplicateItem: true };
}

function rentRange(group: AbstractControl): ValidationErrors | null {
  const start = group.get('startDate')?.value as string;
  const end = group.get('endDate')?.value as string;
  return start && end && end < start ? { endBeforeStart: true } : null;
}

/**
 * «تحويل إلى طلب»: المورّد الفائز يحدد البنود والتواريخ، معبّأة مسبقاً من الـ RFQ. [ملحق §10]
 * السعر هو سعر العرض ويوزَّع على البنود في الخدمة؛ هنا نجمع البيانات فقط.
 */
@Component({
  selector: 'app-rfq-convert-dialog',
  imports: [
    CityNamePipe,
    MatCheckboxModule,
    DeliveryPickerComponent,
    ReactiveFormsModule,
    MatDialogModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    TranslatePipe,
    MoneyPipe,
  ],
  template: `
    <h2 mat-dialog-title>{{ 'rfq.convertTitle' | translate }}</h2>
    <mat-dialog-content>
      <p class="muted small">
        {{ 'rfq.convertHint' | translate: { price: (data.quote.price | money) } }}
      </p>
      <form [formGroup]="form" novalidate>
        @if (isCompany) {
          <mat-form-field appearance="outline" class="full">
            <mat-label>{{ 'rfq.offerType' | translate }}</mat-label>
            <mat-select formControlName="offerType">
              <mat-option value="sale">{{ 'rfq.offer.sale' | translate }}</mat-option>
              <mat-option value="rent">{{ 'rfq.offer.rent' | translate }}</mat-option>
            </mat-select>
          </mat-form-field>
        }

        <h3>{{ 'rfq.items' | translate }}</h3>
        <div formArrayName="items" class="rows">
          @for (row of items.controls; track row; let i = $index) {
            <div class="row" [formGroupName]="i">
              <mat-form-field appearance="outline" subscriptSizing="dynamic">
                <mat-label>{{ 'rfq.item' | translate }}</mat-label>
                <mat-select formControlName="itemId">
                  @for (o of options(); track o.id) {
                    <mat-option [value]="o.id">{{ o.name }}</mat-option>
                  }
                </mat-select>
              </mat-form-field>
              <mat-form-field appearance="outline" subscriptSizing="dynamic" class="qty">
                <mat-label>{{ 'catalog.quantity' | translate }}</mat-label>
                <input matInput type="number" min="1" step="1" formControlName="quantity" />
              </mat-form-field>
              <button
                mat-icon-button
                type="button"
                (click)="removeRow(i)"
                [disabled]="items.length === 1"
                [attr.aria-label]="'listing.delete' | translate"
              >
                <mat-icon>close</mat-icon>
              </button>
            </div>
          }
        </div>
        @if (items.hasError('duplicateItem')) {
          <p class="warn">{{ 'packages.duplicateItem' | translate }}</p>
        }
        @if (!options().length) {
          <p class="warn">{{ 'rfq.noItems' | translate }}</p>
        }
        <button mat-button type="button" (click)="addRow()">
          <mat-icon>add</mat-icon>{{ 'rfq.addItem' | translate }}
        </button>

        @if (isCompany) {
          @if (offerType() === 'rent') {
            <div class="pair">
              <mat-form-field appearance="outline">
                <mat-label>{{ 'rfq.startDate' | translate }}</mat-label>
                <input matInput type="date" [min]="today" formControlName="startDate" />
              </mat-form-field>
              <mat-form-field appearance="outline">
                <mat-label>{{ 'rfq.endDate' | translate }}</mat-label>
                <input
                  matInput
                  type="date"
                  [min]="form.controls.startDate.value || today"
                  formControlName="endDate"
                />
              </mat-form-field>
            </div>
            @if (form.hasError('endBeforeStart')) {
              <p class="warn">{{ 'validation.dateRange' | translate }}</p>
            }
          }
          <mat-form-field appearance="outline" class="full">
            <mat-label>{{ 'rfq.address' | translate }}</mat-label>
            <mat-select formControlName="addressId">
              @for (a of addresses(); track a.id) {
                <mat-option [value]="a.id"
                  >{{ a.label }} — {{ a.city | cityName | translate }}، {{ a.street }}</mat-option
                >
              }
            </mat-select>
          </mat-form-field>
          @if (!addresses().length) {
            <p class="warn">{{ 'rfq.noAddress' | translate }}</p>
          }
          <h3>{{ 'delivery.chooseTitle' | translate }}</h3>
          <app-delivery-picker
            [companies]="companies()"
            [allowedIds]="allowedIds()"
            [city]="city()"
            (chosen)="offer.set($event)"
          />
          @if (offerType() === 'sale' && hasSetupItems()) {
            <mat-checkbox [checked]="setup()" (change)="setup.set($event.checked)">
              {{ 'delivery.setupOptionalShort' | translate }}
            </mat-checkbox>
          }
        } @else {
          <div class="pair">
            <mat-form-field appearance="outline">
              <mat-label>{{ 'rfq.date' | translate }}</mat-label>
              <input matInput type="date" [min]="today" formControlName="date" />
            </mat-form-field>
            <mat-form-field appearance="outline">
              <mat-label>{{ 'rfq.guests' | translate }}</mat-label>
              <input matInput type="number" min="1" step="1" formControlName="guests" />
            </mat-form-field>
            <mat-form-field appearance="outline">
              <mat-label>{{ 'events.from' | translate }}</mat-label>
              <input matInput type="time" formControlName="startTime" />
            </mat-form-field>
            <mat-form-field appearance="outline">
              <mat-label>{{ 'events.to' | translate }}</mat-label>
              <input matInput type="time" formControlName="endTime" />
            </mat-form-field>
          </div>
          @if (form.hasError('timeRange')) {
            <p class="warn">{{ 'validation.timeRange' | translate }}</p>
          }
          <mat-form-field appearance="outline" class="full">
            <mat-label>{{ 'rfq.location' | translate }}</mat-label>
            <input matInput formControlName="location" maxlength="200" />
          </mat-form-field>
        }

        <mat-form-field appearance="outline" class="full">
          <mat-label>{{ 'approve.hours' | translate }}</mat-label>
          <input matInput type="number" min="1" max="72" step="1" formControlName="hours" />
          @if (form.controls.hours.invalid) {
            <mat-error>{{ 'validation.hoursRange' | translate }}</mat-error>
          }
        </mat-form-field>
        <p class="muted small">{{ 'rfq.convertExtras' | translate }}</p>
      </form>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>{{ 'common.cancel' | translate }}</button>
      <button mat-flat-button (click)="submit()" [disabled]="!valid()">
        {{ 'rfq.convert' | translate }}
      </button>
    </mat-dialog-actions>
  `,
  styles: `
    form {
      display: grid;
      gap: var(--space-2);
      min-width: min(520px, 80vw);
    }
    h3 {
      margin: var(--space-2) 0 0;
      font-size: var(--fs-base);
    }
    .full {
      width: 100%;
    }
    .rows {
      display: grid;
      gap: var(--space-2);
    }
    .row {
      display: grid;
      grid-template-columns: 1fr 110px auto;
      gap: var(--space-2);
      align-items: center;
    }
    .pair {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 180px), 1fr));
      gap: var(--space-2);
    }
    .warn {
      margin: 0;
      color: var(--danger);
      font-size: var(--fs-sm);
    }
    .small {
      font-size: var(--fs-sm);
    }
  `,
})
export class RfqConvertDialogComponent implements OnInit {
  protected readonly data = inject<ConvertDialogData>(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<RfqConvertDialogComponent, RfqConversion>);
  private readonly listings = inject(ListingService);
  private readonly usersApi = inject(UsersApiService);
  private readonly delivery = inject(DeliveryService);

  protected readonly today = todayLocal();
  protected readonly isCompany = this.data.user.role === 'Company';
  protected readonly products = signal<Product[]>([]);
  protected readonly services = signal<ServiceItem[]>([]);
  protected readonly addresses = signal<Address[]>([]);
  protected readonly companies = signal<User[]>([]);
  protected readonly offer = signal<DeliveryQuote | null>(null);
  protected readonly setup = signal(false);

  private readonly eventDate = this.data.rfq.eventDate >= this.today ? this.data.rfq.eventDate : '';

  protected readonly items = new FormArray<
    FormGroup<{ itemId: FormControl<string>; quantity: FormControl<number> }>
  >([], { validators: [Validators.required, uniqueItems] });

  protected readonly form = new FormGroup(
    {
      offerType: new FormControl<'sale' | 'rent'>('rent', { nonNullable: true }),
      items: this.items,
      startDate: new FormControl(this.eventDate, { nonNullable: true }),
      endDate: new FormControl(this.eventDate, { nonNullable: true }),
      addressId: new FormControl('', { nonNullable: true }),
      date: new FormControl(this.eventDate, { nonNullable: true }),
      startTime: new FormControl('', { nonNullable: true }),
      endTime: new FormControl('', { nonNullable: true }),
      guests: new FormControl(1, { nonNullable: true }),
      location: new FormControl('', { nonNullable: true }),
      hours: new FormControl(24, {
        nonNullable: true,
        validators: [Validators.required, Validators.min(1), Validators.max(72)],
      }),
    },
    { validators: [rentRange, timeRangeValidator('startTime', 'endTime')] },
  );

  protected readonly offerType = toSignal(
    this.form.controls.offerType.valueChanges.pipe(startWith('rent' as const)),
    {
      initialValue: 'rent' as const,
    },
  );

  private readonly formValue = toSignal(
    this.form.valueChanges.pipe(map(() => this.form.getRawValue())),
    {
      initialValue: this.form.getRawValue(),
    },
  );

  /** رحلة واحدة للطلب: الشركات المسموحة لكل المنتجات المختارة معاً. */
  protected readonly allowedIds = computed(() => {
    const picked = new Set(this.formValue().items.map((i) => i.itemId));
    const chosen = this.products().filter((p) => picked.has(p.id));
    return chosen.length ? commonCompanyIds(chosen.map((p) => p.deliveryCompanyIds ?? [])) : [];
  });
  protected readonly hasSetupItems = computed(() => {
    const picked = new Set(this.formValue().items.map((i) => i.itemId));
    return this.products().some((p) => picked.has(p.id) && (p.setupFee ?? 0) > 0);
  });
  protected readonly city = computed(
    () => this.addresses().find((a) => a.id === this.formValue().addressId)?.city ?? '',
  );

  /** عناصر المورّد المناسبة لنوع العرض. */
  protected readonly options = computed(() => {
    if (!this.isCompany) return this.services().map((s) => ({ id: s.id, name: s.name }));
    const type = this.offerType();
    return this.products()
      .filter((p) => p.offerType === 'both' || p.offerType === type)
      .map((p) => ({ id: p.id, name: p.name }));
  });

  protected readonly valid = computed(() => {
    const v = this.formValue();
    if (
      this.form.invalid ||
      !v.items.length ||
      v.items.some((i) => !i.itemId || !(Number(i.quantity) >= 1))
    )
      return false;
    if (this.isCompany) {
      if (!v.addressId || !this.offer()) return false;
      return v.offerType === 'sale' || (!!v.startDate && !!v.endDate);
    }
    return !!v.date && !!v.startTime && !!v.endTime && Number(v.guests) >= 1;
  });

  ngOnInit(): void {
    const { user, rfq } = this.data;
    if (this.isCompany) {
      this.listings.myProducts(user.id).subscribe((list) => this.products.set(list));
      this.delivery.companies().subscribe((list) => this.companies.set(list));
      this.usersApi
        .getById(rfq.customerId, { context: silentContext() })
        .pipe(catchError(() => of(null)))
        .subscribe((c) => {
          const list = c?.addresses ?? [];
          this.addresses.set(list);
          if (list.length === 1) this.form.controls.addressId.setValue(list[0].id);
        });
    } else {
      this.listings.myServices(user.id).subscribe((list) => this.services.set(list));
    }
    this.addRow();
    // تغيير نوع العرض يفرّغ البنود غير المناسبة.
    this.form.controls.offerType.valueChanges.subscribe(() => {
      const ok = new Set(this.options().map((o) => o.id));
      this.items.controls.forEach((c) => {
        if (!ok.has(c.controls.itemId.value)) c.controls.itemId.setValue('');
      });
    });
  }

  protected addRow(): void {
    this.items.push(
      new FormGroup({
        itemId: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
        quantity: new FormControl(1, {
          nonNullable: true,
          validators: [Validators.required, Validators.min(1), Validators.pattern(/^\d+$/)],
        }),
      }),
    );
  }

  protected removeRow(i: number): void {
    if (this.items.length > 1) this.items.removeAt(i);
  }

  protected submit(): void {
    if (!this.valid()) return;
    const v = this.form.getRawValue();
    const names = new Map(this.options().map((o) => [o.id, o.name]));
    const items: PackageItem[] = v.items.map((i) => ({
      itemType: this.isCompany ? 'product' : 'service',
      itemId: i.itemId,
      name: names.get(i.itemId) ?? '',
      quantity: Number(i.quantity),
    }));
    const result: RfqConversion = this.isCompany
      ? {
          offerType: v.offerType,
          items,
          input: {
            addressId: v.addressId,
            deliveryCandidateIds: this.offer()!.candidateIds,
            deliveryCity: this.city(),
            deliveryFee: this.offer()!.fee,
            setup: this.setup(),
            ...(v.offerType === 'rent' ? { startDate: v.startDate, endDate: v.endDate } : {}),
          },
          deadlineHours: Number(v.hours),
        }
      : {
          items,
          input: {
            date: v.date,
            startTime: v.startTime,
            endTime: v.endTime,
            guests: Number(v.guests),
            location: v.location,
          },
          deadlineHours: Number(v.hours),
        };
    this.ref.close(result);
  }
}

export function openConvertDialog(
  dialog: MatDialog,
  data: ConvertDialogData,
): Observable<RfqConversion | undefined> {
  return dialog
    .open(RfqConvertDialogComponent, { data, width: '600px', maxWidth: '95vw' })
    .afterClosed();
}
