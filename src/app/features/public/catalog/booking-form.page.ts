import { LocalDatePipe } from '../../../shared/pipes/local-date.pipe';
import { ImageFallbackDirective } from '../../../shared/directives/image-fallback.directive';
import { DetailIconComponent } from '../../../shared/components/detail-icon/detail-icon.component';
import { Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { catchError, forkJoin, map, of, startWith, switchMap } from 'rxjs';
import { Booking, ServiceItem, ServiceType, User } from '../../../core/models';
import {
  BookingsApiService,
  ServicesApiService,
  UsersApiService,
} from '../../../core/services/api';
import { AuthService } from '../../../core/services/auth.service';
import { isSlotAvailable, isWithinWorkingHours } from '../../../core/services/availability.service';
import { calculateBookingCost } from '../../../core/services/pricing.service';
import { RequestFlowService } from '../../../core/services/request-flow.service';
import { ToastService } from '../../../core/services/toast.service';
import {
  bookingStartMoment,
  hoursUntil,
  timeToMinutes,
  todayLocal,
} from '../../../core/utils/date.utils';
import { flowErrorKey } from '../../../core/utils/request.utils';
import {
  CostBreakdownComponent,
  CostRow,
} from '../../../shared/components/cost-breakdown/cost-breakdown.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';
import {
  futureDateValidator,
  guestsValidator,
  timeRangeValidator,
} from '../../../shared/validators';
import { SERVICE_BASE } from './service-list.page';

/** الحجز يبدأ بعد ساعتين على الأقل من وقت الطلب. [ملحق §6.2] */
export const MIN_BOOKING_LEAD_HOURS = 2;

/** فواصل 30 دقيقة، وساعة واحدة على الأقل للحجز بالساعة. [ملحق §4.2] */
function halfHourSteps(start: string, end: string, perHour: boolean): string | null {
  const s = timeToMinutes(start);
  const e = timeToMinutes(end);
  if (s % 30 !== 0 || e % 30 !== 0) return 'halfHour';
  if (perHour && e - s < 60) return 'minOneHour';
  return null;
}

/** حجز خدمة أو قاعة أو تموين بنموذج مباشر. [الدليل: 18، 22، 25] */
@Component({
  selector: 'app-booking-form-page',
  imports: [
    LocalDatePipe,
    ImageFallbackDirective,
    DetailIconComponent,
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    TranslatePipe,
    MoneyPipe,
    CostBreakdownComponent,
    EmptyStateComponent,
  ],
  templateUrl: './booking-form.page.html',
  styleUrls: ['../detail-page.scss', '../detail-fields.scss', '../request-form.scss'],
})
export class BookingFormPage implements OnInit {
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly servicesApi = inject(ServicesApiService);
  private readonly bookingsApi = inject(BookingsApiService);
  private readonly usersApi = inject(UsersApiService);
  private readonly flow = inject(RequestFlowService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);

  readonly id = input.required<string>();
  readonly type = input<ServiceType>('service');

  protected readonly service = signal<ServiceItem | null>(null);
  protected readonly bookings = signal<Booking[]>([]);
  protected readonly notFound = signal(false);
  protected readonly saving = signal(false);
  protected readonly base = computed(() => SERVICE_BASE[this.type()]);
  protected readonly today = todayLocal();

  protected readonly form = this.fb.group(
    {
      date: [this.today, [Validators.required, futureDateValidator(0)]],
      startTime: ['18:00', Validators.required],
      endTime: ['21:00', Validators.required],
      guests: [
        1,
        [
          Validators.required,
          guestsValidator(() => ({
            min: this.service()?.minOrder,
            max: this.service()?.maxGuests,
          })),
        ],
      ],
      tierName: [''],
      menuName: [''],
      location: [''],
      notes: [''],
    },
    {
      validators: timeRangeValidator('startTime', 'endTime', () => {
        const s = this.service();
        return s ? { open: s.openTime, close: s.closeTime } : null;
      }),
    },
  );

  private readonly value = toSignal(
    this.form.valueChanges.pipe(
      startWith(null),
      map(() => this.form.getRawValue()),
    ),
    { initialValue: this.form.getRawValue() },
  );

  /** مشكلة في الموعد تمنع الإرسال (مفتاح ترجمة)، أو null. */
  protected readonly slotProblem = computed<string | null>(() => {
    const s = this.service();
    const v = this.value();
    if (!s || !v.date || !v.startTime || !v.endTime) return null;
    const steps = halfHourSteps(v.startTime, v.endTime, s.pricingModel === 'perHour');
    if (steps) return `booking.${steps}`;
    if (!isWithinWorkingHours(s, v.date, v.startTime, v.endTime))
      return 'booking.outsideWorkingTime';
    if (
      hoursUntil(bookingStartMoment({ date: v.date, startTime: v.startTime })) <
      MIN_BOOKING_LEAD_HOURS
    ) {
      return 'booking.tooSoon';
    }
    if (!isSlotAvailable(s, this.bookings(), v.date, v.startTime, v.endTime))
      return 'booking.slotFull';
    return null;
  });

  protected readonly cost = computed(() => {
    const s = this.service();
    const v = this.value();
    if (!s || !v.startTime || !v.endTime) return null;
    return calculateBookingCost(s, {
      startTime: v.startTime,
      endTime: v.endTime,
      guests: v.guests,
      tierName: v.tierName || undefined,
      menuName: v.menuName || undefined,
    });
  });

  protected readonly costRows = computed<CostRow[]>(() => {
    const c = this.cost();
    const s = this.service();
    if (!c || !s) return [];
    return [
      {
        label: `booking.units_${s.pricingModel}`,
        amount: c.total,
        params: { n: c.units, price: c.unitPrice },
      },
    ];
  });

  ngOnInit(): void {
    forkJoin({
      service: this.servicesApi.getById(this.id()),
      bookings: this.bookingsApi.getAll({ serviceId: this.id() }),
    })
      .pipe(
        switchMap((d) =>
          this.usersApi.getById(d.service.providerId).pipe(
            map((owner): User | null => owner),
            catchError(() => of(null)),
            map((owner) => ({ ...d, owner })),
          ),
        ),
      )
      .subscribe({
        next: ({ service, bookings, owner }) => {
          // خدمة مزوّد غير معتمد (معلّق أو موقوف) لا تُحجز حتى من رابط مباشر. [ملحق §3.1]
          if (service.type !== this.type() || owner?.status !== 'Approved') {
            this.notFound.set(true);
            return;
          }
          this.service.set(service);
          this.bookings.set(bookings);
          if (service.minOrder) this.form.controls.guests.setValue(service.minOrder);
          this.form.patchValue({
            startTime: service.openTime,
            endTime: addMinutes(service.openTime, 120),
          });
          this.form.controls.guests.updateValueAndValidity();
        },
        error: () => this.notFound.set(true),
      });
  }

  protected submit(): void {
    const s = this.service();
    const user = this.auth.currentUser();
    const c = this.cost();
    if (!s || !user || !c || this.form.invalid || this.slotProblem()) {
      this.form.markAllAsTouched();
      return;
    }
    const v = this.form.getRawValue();
    this.saving.set(true);
    this.flow
      .createBooking({
        customerId: user.id,
        providerId: s.providerId,
        serviceId: s.id,
        serviceType: s.type,
        date: v.date,
        startTime: v.startTime,
        endTime: v.endTime,
        guests: v.guests,
        tierName: v.tierName || undefined,
        menuName: v.menuName || undefined,
        unitPrice: c.unitPrice,
        location: v.location.trim() || undefined,
        notes: v.notes.trim() || undefined,
        totalCost: c.total,
      })
      .subscribe({
        next: () => {
          this.toast.success('booking.sent');
          void this.router.navigateByUrl('/me/bookings');
        },
        error: (err: unknown) => {
          this.saving.set(false);
          this.toast.error(flowErrorKey(err));
        },
      });
  }
}

function addMinutes(time: string, minutes: number): string {
  const total = timeToMinutes(time) + minutes;
  const h = Math.min(23, Math.floor(total / 60));
  const m = total >= 24 * 60 ? 59 : total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}
