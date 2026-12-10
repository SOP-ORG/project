import { DOCUMENT } from '@angular/common';
import { Component, computed, inject, OnInit, signal, ViewEncapsulation } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { Router, RouterLink } from '@angular/router';
import { CalendarOptions, EventClickInfo, FullCalendarModule } from '@fullcalendar/angular';
import dayGridPlugin from '@fullcalendar/angular/daygrid';
import listPlugin from '@fullcalendar/angular/list';
import classicTheme from '@fullcalendar/angular/themes/classic';
import timeGridPlugin from '@fullcalendar/angular/timegrid';
import { TranslatePipe } from '@ngx-translate/core';
import arLocale from 'fullcalendar/locales/ar';
import { catchError, forkJoin, of } from 'rxjs';
import { silentContext } from '../../core/http/http-context';
import {
  BookingsApiService,
  ProductsApiService,
  RentalsApiService,
  ServicesApiService,
} from '../../core/services/api';
import { AuthService } from '../../core/services/auth.service';
import { LanguageService } from '../../core/services/language.service';
import { bookingEvents, CalendarItem, rentalEvents } from '../../core/utils/calendar.utils';
import { addDays, eachDate, parseLocalDate, todayLocal, toLocalDateString } from '../../core/utils/date.utils';
import { companyPreviewRentals } from '../company/company-preview-rentals';
import { productDisplayName } from '../company/products/sample-product-display';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';

const SILENT = { context: silentContext() };

/**
 * تقويم التوفّر للشركة (التأجيرات) أو المزوّد (الحجوزات). قراءة فقط.
 * الأحداث المؤكدة تحجز السعة، وبانتظار الرد تظهر بإطار متقطع. الضغط على حدث يفتح صفحة الطلبات.
 * أنماط FullCalendar تُحمَّل مع هذه الصفحة فقط (لا في angular.json) حتى لا تكبر الحزمة الأولى.
 * [الدليل: AvailabilityCalendarPage]
 */
/**
 * أنماط FullCalendar في bundle مستقل (angular.json: inject false) تُحمَّل مع هذه الصفحة فقط،
 * فلا تدخل الحزمة الأولية ولا حدّ حجم أنماط المكوّن.
 */
function loadCalendarStyles(doc: Document): void {
  if (doc.getElementById('fullcalendar-css')) return;
  const link = doc.createElement('link');
  link.id = 'fullcalendar-css';
  link.rel = 'stylesheet';
  link.href = 'fullcalendar.css';
  // قبل أنماط التطبيق حتى تغلب ألوان الثيم
  doc.head.prepend(link);
}

@Component({
  selector: 'app-availability-calendar-page',
  imports: [RouterLink, FullCalendarModule, MatButtonModule, MatIconModule, TranslatePipe, EmptyStateComponent],
  encapsulation: ViewEncapsulation.None,
  template: `
    <header class="cal-head">
      <h2>{{ 'calendar.title' | translate }}</h2>
      @if (isCompany() && !showOtherViews()) {
        <div class="legend heat-legend">
          <span>{{ 'calendar.fewerRentals' | translate }}</span>
          @for (level of heatLevels; track level) {
            <i class="heat-swatch" [style.--rental-heat]="level + '%'" aria-hidden="true"></i>
          }
          <span>{{ 'calendar.moreRentals' | translate }}</span>
        </div>
      } @else {
        <div class="legend">
          <span><i class="dot confirmed"></i>{{ 'calendar.confirmed' | translate }}</span>
          <span><i class="dot tentative"></i>{{ 'calendar.tentative' | translate }}</span>
        </div>
      }
    </header>
    @if (failed()) {
      <app-empty-state icon="cloud_off" message="errors.generic" />
    } @else {
      @if (isCompany() && !showOtherViews()) {
        <div class="calendar-board">
          <section class="month-card" [attr.aria-label]="'calendar.title' | translate">
            <div class="month-heading">
              <h3 aria-live="polite">{{ monthLabel() }}</h3>
              <div class="month-controls">
                <button type="button" (click)="moveMonth(-1)" [attr.aria-label]="'calendar.previousMonth' | translate">
                  <mat-icon>chevron_left</mat-icon>
                </button>
                <button type="button" class="month-today" (click)="goToToday()">{{ 'calendar.today' | translate }}</button>
                <button type="button" (click)="moveMonth(1)" [attr.aria-label]="'calendar.nextMonth' | translate">
                  <mat-icon>chevron_right</mat-icon>
                </button>
              </div>
            </div>
            <div class="month-grid">
              @for (weekday of weekdays(); track weekday) {
                <span class="month-weekday">{{ weekday }}</span>
              }
              @for (day of monthDays(); track day.date) {
                @if (day.inMonth) {
                  <button type="button" class="month-day"
                    [style.--rental-heat]="day.heat + '%'" [class.has-rentals]="day.heat > 0" [class.is-today]="day.date === today"
                    [attr.aria-current]="day.date === today ? 'date' : null"
                    [attr.aria-label]="day.label" [attr.aria-pressed]="day.date === selectedDate()"
                    (click)="selectedDate.set(day.date)">
                    <span>{{ day.number }}</span>

                  </button>
                } @else {
                  <span aria-hidden="true"></span>
                }
              }
            </div>
          </section>
          <section class="day-panel" [class.has-selection]="selectedDate()" aria-live="polite">
            @if (selectedDate()) {
              <h3>{{ selectedLabel() }}</h3>
              <div class="day-events">
                @for (event of selectedEvents(); track event.id) {
                  <div class="day-event" [class.is-tentative]="event.kind === 'tentative'" [class.is-preview]="!event.url">
                    @if (event.url) {
                      <a [routerLink]="event.url">{{ event.title }}</a>
                    } @else {
                      <strong>{{ event.title }}</strong>
                    }
                    <span>{{ ('calendar.' + (event.url ? event.kind : 'sample')) | translate }}</span>
                  </div>
                } @empty {
                  <p>{{ 'calendar.emptyDay' | translate }}</p>
                }
              </div>
            } @else {
              <mat-icon aria-hidden="true">calendar_month</mat-icon>
              <h3>{{ 'calendar.pickDay' | translate }}</h3>
              <p>{{ 'calendar.pickDayHint' | translate }}</p>
            }
          </section>
        </div>
      } @else {
      <div class="cal-wrap">
        <full-calendar [options]="options()" />
      </div>
      }
      <div class="calendar-footer">
        @if (isCompany()) {
          <button mat-button type="button" (click)="showOtherViews.set(!showOtherViews())">
            {{ (showOtherViews() ? 'calendar.monthView' : 'calendar.moreViews') | translate }}
          </button>
        } @else {
          <p class="cal-hint">{{ 'calendar.hint' | translate }}</p>
        }
        @if (isCompany()) {
          <div class="calendar-preview">
            <span class="cal-hint">{{ 'companyPreview.calendar' | translate }}</span>
            <button mat-stroked-button type="button" (click)="showPreview.set(!showPreview())"
              [attr.aria-pressed]="showPreview()">
              {{ (showPreview() ? 'companyPreview.hide' : 'companyPreview.show') | translate }}
            </button>
          </div>
        }
      </div>
    }
  `,
  styleUrl: './availability-calendar.scss',
})
export class AvailabilityCalendarPage implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly document = inject(DOCUMENT);
  private readonly language = inject(LanguageService);
  private readonly router = inject(Router);
  private readonly rentalsApi = inject(RentalsApiService);
  private readonly bookingsApi = inject(BookingsApiService);
  private readonly productsApi = inject(ProductsApiService);
  private readonly servicesApi = inject(ServicesApiService);

  private readonly events = signal<CalendarItem[]>([]);
  protected readonly failed = signal(false);
  protected readonly isCompany = computed(() => this.auth.currentUser()?.role === 'Company');
  protected readonly showPreview = signal(true);
  protected readonly today = todayLocal();
  protected readonly selectedDate = signal<string | null>(null);
  protected readonly showOtherViews = signal(false);
  private readonly monthStart = signal(this.today.slice(0, 7) + '-01');
  private readonly locale = computed(() => this.language.lang() === 'ar' ? 'ar-JO' : 'en');
  private readonly fullDate = computed(() => new Intl.DateTimeFormat(this.locale(), { dateStyle: 'full' }));
  private readonly firstWeekday = computed(() => this.language.lang() === 'ar' ? 6 : 1);
  protected readonly monthLabel = computed(() =>
    new Intl.DateTimeFormat(this.locale(), { month: 'long', year: 'numeric' })
      .format(parseLocalDate(this.monthStart())));
  protected readonly weekdays = computed(() => {
    const format = new Intl.DateTimeFormat(this.locale(), { weekday: 'short' });
    return Array.from({ length: 7 }, (_, index) => format.format(new Date(2026, 0, 4 + this.firstWeekday() + index)));
  });

  private readonly previews = companyPreviewRentals().map((r): CalendarItem => ({
    id: r.id,
    title: `${r.title} × ${r.quantity}`,
    start: r.start,
    end: addDays(r.end, 1),
    allDay: true,
    kind: r.status === 'Pending' ? 'tentative' : 'confirmed',
    url: '',
  }));

  protected readonly heatLevels = [18, 36, 55, 75];
  private readonly heatSamples = [
    { title: 'Wireless Microphone Set', day: 5, days: 2 },
    { title: 'Portable Stage Deck', day: 6, days: 1 },
    { title: 'Outdoor Canopy', day: 6, days: 1 },
    { title: 'Cocktail Tables', day: 12, days: 2 },
    { title: 'Projector and Screen', day: 13, days: 1 },
    { title: 'Power Distribution Kit', day: 19, days: 2 },
    { title: 'DJ Booth', day: 19, days: 1 },
  ].map(({ title, day, days }): CalendarItem => {
    const start = addDays(this.today.slice(0, 7) + '-01', day - 1);
    return { id: 'heat-preview-' + title, title, start, end: addDays(start, days), allDay: true, kind: 'confirmed', url: '' };
  });

  private readonly visibleEvents = computed(() => this.isCompany() && this.showPreview()
    ? [...this.events(), ...this.previews, ...this.heatSamples]
    : this.events());

  protected readonly monthDays = computed(() => {
    const start = this.monthStart();
    const month = parseLocalDate(start);
    const end = toLocalDateString(new Date(month.getFullYear(), month.getMonth() + 1, 0));
    const leading = (month.getDay() - this.firstWeekday() + 7) % 7;
    const numberFormat = new Intl.NumberFormat(this.locale());
    return eachDate(addDays(start, -leading), end).map((date) => {
      const events = this.eventsOn(date);
      return {
        date,
        inMonth: date >= start,
        number: numberFormat.format(Number(date.slice(-2))),
        label: this.fullDate().format(parseLocalDate(date)),
        heat: this.heatLevels[Math.min(events.length, this.heatLevels.length) - 1] ?? 0,
      };
    });
  });

  protected readonly selectedEvents = computed(() => this.eventsOn(this.selectedDate() ?? ''));
  protected readonly selectedLabel = computed(() => {
    const date = this.selectedDate();
    return date ? this.fullDate().format(parseLocalDate(date)) : '';
  });

  private eventsOn(date: string): CalendarItem[] {
    return this.visibleEvents().filter((event) => event.start <= date && date < event.end);
  }

  protected moveMonth(offset: number): void {
    const month = parseLocalDate(this.monthStart());
    this.monthStart.set(toLocalDateString(new Date(month.getFullYear(), month.getMonth() + offset, 1)));
    this.selectedDate.set(null);
  }

  protected goToToday(): void {
    this.monthStart.set(this.today.slice(0, 7) + '-01');
    this.selectedDate.set(this.today);
  }

  protected readonly options = computed<CalendarOptions>(() => {
    const ar = this.language.lang() === 'ar';
    return {
      plugins: [classicTheme, dayGridPlugin, timeGridPlugin, listPlugin],
      initialView: this.isCompany() ? 'timeGridWeek' : 'dayGridMonth',
      initialDate: this.selectedDate() ?? this.monthStart(),
      locale: ar ? arLocale : 'en',
      direction: this.language.dir(),
      headerToolbar: { start: '', center: 'title', end: '' },
      footerToolbar: { start: 'prev,next today', end: 'dayGridMonth,timeGridWeek,listMonth' },
      height: '100%',
      views: {
        dayGridMonth: {
          expandRows: true,
          dayMaxEvents: true,
          eventDisplay: 'block',
          dayHeaderClass: 'calendar-weekday',
          dayCellClass: (day) => day.isOther ? 'calendar-other-month' : '',
          dayCellTopInnerClass: (day) => day.isToday ? 'calendar-today-number' : '',
          blockEventClass: 'calendar-month-event',
        },
      },
      headerToolbarClass: 'calendar-month-heading',
      footerToolbarClass: 'calendar-navigation',
      eventTitleClass: 'calendar-event-title',
      eventDidMount: ({ el, event }) => el.setAttribute('title', event.title),
      events: this.visibleEvents().map((e) => ({
        id: e.id,
        title: e.title,
        start: e.start,
        end: e.end,
        allDay: e.allDay,
        classNames: [`ev-${e.kind}`, ...(e.url ? [] : ['ev-preview'])],
        extendedProps: { url: e.url },
      })),
      eventClick: (arg: EventClickInfo) => {
        const url = arg.event.extendedProps['url'] as string | undefined;
        if (url) void this.router.navigateByUrl(url);
      },
    };
  });

  ngOnInit(): void {
    loadCalendarStyles(this.document);
    const user = this.auth.currentUser();
    if (!user) return;
    if (user.role === 'Company') {
      forkJoin({
        rentals: this.rentalsApi.getAll({ companyId: user.id }, SILENT),
        products: this.productsApi
          .getAll({ companyId: user.id }, SILENT)
          .pipe(catchError(() => of([]))),
      }).subscribe({
        next: ({ rentals, products }) =>
          this.events.set(rentalEvents(rentals, new Map(products.map((p) => [p.id, productDisplayName(p.name)])))),
        error: () => this.failed.set(true),
      });
    } else {
      forkJoin({
        bookings: this.bookingsApi.getAll({ providerId: user.id }, SILENT),
        services: this.servicesApi
          .getAll({ providerId: user.id }, SILENT)
          .pipe(catchError(() => of([]))),
      }).subscribe({
        next: ({ bookings, services }) =>
          this.events.set(bookingEvents(bookings, new Map(services.map((s) => [s.id, s.name])))),
        error: () => this.failed.set(true),
      });
    }
  }
}
