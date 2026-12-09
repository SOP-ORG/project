import { DOCUMENT } from '@angular/common';
import { Component, computed, inject, OnInit, signal, ViewEncapsulation } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { Router } from '@angular/router';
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
  imports: [FullCalendarModule, MatIconModule, TranslatePipe, EmptyStateComponent],
  encapsulation: ViewEncapsulation.None,
  template: `
    <header class="cal-head">
      <h2>{{ 'calendar.title' | translate }}</h2>
      <div class="legend">
        <span><i class="dot confirmed"></i>{{ 'calendar.confirmed' | translate }}</span>
        <span><i class="dot tentative"></i>{{ 'calendar.tentative' | translate }}</span>
      </div>
    </header>
    @if (failed()) {
      <app-empty-state icon="cloud_off" message="errors.generic" />
    } @else {
      <div class="cal-wrap">
        <full-calendar [options]="options()" />
      </div>
      <p class="cal-hint">{{ 'calendar.hint' | translate }}</p>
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

  protected readonly options = computed<CalendarOptions>(() => {
    const ar = this.language.lang() === 'ar';
    return {
      plugins: [classicTheme, dayGridPlugin, timeGridPlugin, listPlugin],
      initialView: 'dayGridMonth',
      locale: ar ? arLocale : 'en',
      direction: this.language.dir(),
      headerToolbar: {
        start: 'prev,next today',
        center: 'title',
        end: 'dayGridMonth,timeGridWeek,listMonth',
      },
      height: 'auto',
      events: this.events().map((e) => ({
        id: e.id,
        title: e.title,
        start: e.start,
        end: e.end,
        allDay: e.allDay,
        classNames: [`ev-${e.kind}`],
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
          this.events.set(rentalEvents(rentals, new Map(products.map((p) => [p.id, p.name])))),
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
