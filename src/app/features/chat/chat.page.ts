import { Component, computed, DestroyRef, inject, input, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { catchError, map, Observable, of, Subscription, switchMap } from 'rxjs';
import { Booking, ChatIntent, Message, Order, Rental, ServiceItem, User } from '../../core/models';
import {
  BookingsApiService,
  OrdersApiService,
  ProductsApiService,
  RentalsApiService,
  RfqsApiService,
  ServicesApiService,
  UsersApiService,
} from '../../core/services/api';
import { aiErrorKey } from '../../core/services/ai.service';
import { AiFeaturesService } from '../../core/services/ai-features.service';
import { AuthService } from '../../core/services/auth.service';
import {
  BookingChangeService,
  normalizeSuggestion,
  pendingChange,
} from '../../core/services/booking-change.service';
import { ChangeSuggestion, ChatService, ThreadType } from '../../core/services/chat.service';
import { NotificationFeedService } from '../../core/services/notification-feed.service';
import { rfqBusinessLink } from '../../core/services/rfq.service';
import { ToastService } from '../../core/services/toast.service';
import { bookingStartMoment, todayLocal } from '../../core/utils/date.utils';
import { customerLink, flowErrorKey, ownerLink } from '../../core/utils/request.utils';
import { isPaymentOverdue } from '../../core/utils/status.utils';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { StatusBadgeComponent } from '../../shared/components/status-badge/status-badge.component';
import { LocalDatePipe } from '../../shared/pipes/local-date.pipe';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { TimeAgoPipe } from '../../shared/pipes/time-ago.pipe';

/** سياق المحادثة: الطرفان والعنوان والطلب (إن وُجد). */
interface ThreadContext {
  customerId: string;
  ownerId: string;
  title: string;
  status?: Booking['status'];
  booking?: Booking;
  service?: ServiceItem;
}

type ChangeIntent = Exclude<ChatIntent, 'None'>;

/**
 * محادثة مرتبطة بطلب أو تأجير أو حجز أو RFQ. الرسائل تُجلب كل 5 ثوانٍ ما دامت الصفحة مفتوحة.
 * في الحجز: العميل يطلب تعديلاً منظّماً، والمالك يطبّقه بضغطة بعد معاينة الفرق. [الدليل + ملحق §8]
 * زر «حلّل رسالتي» يستخرج طلب التعديل من النص بـ Ollama ويملأ النموذج، ولا يرسل شيئاً بنفسه.
 */
@Component({
  selector: 'app-chat-page',
  imports: [
    FormsModule,
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    MatProgressSpinnerModule,
    MatTooltipModule,
    TranslatePipe,
    LocalDatePipe,
    MoneyPipe,
    TimeAgoPipe,
    EmptyStateComponent,
    StatusBadgeComponent,
  ],
  templateUrl: './chat.page.html',
  styleUrl: './chat.page.scss',
})
export class ChatPage implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly chat = inject(ChatService);
  private readonly changes = inject(BookingChangeService);
  private readonly feed = inject(NotificationFeedService);
  private readonly toast = inject(ToastService);
  private readonly ai = inject(AiFeaturesService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly ordersApi = inject(OrdersApiService);
  private readonly rentalsApi = inject(RentalsApiService);
  private readonly bookingsApi = inject(BookingsApiService);
  private readonly productsApi = inject(ProductsApiService);
  private readonly servicesApi = inject(ServicesApiService);
  private readonly rfqsApi = inject(RfqsApiService);
  private readonly usersApi = inject(UsersApiService);

  readonly type = input.required<ThreadType>();
  readonly id = input.required<string>();

  protected readonly ctx = signal<ThreadContext | null>(null);
  protected readonly other = signal<User | null>(null);
  protected readonly messages = signal<Message[]>([]);
  protected readonly problem = signal<string | null>(null);
  protected readonly sending = signal(false);
  protected readonly busyId = signal<string | null>(null);

  protected readonly me = computed(() => this.auth.currentUser());
  protected readonly isOwner = computed(() => this.ctx()?.ownerId === this.me()?.id);
  protected readonly backLink = computed(() => {
    const t = this.type();
    if (t === 'rfq') {
      // المورّد إلى صفحة طلبات العروض، والعميل إلى تفاصيل طلبه. [ملحق §10]
      const rfqId = this.id().split('_')[0];
      return this.isOwner()
        ? `${rfqBusinessLink(this.me()?.role)}?rfq=${rfqId}`
        : `/me/rfqs/${rfqId}`;
    }
    return this.isOwner() ? ownerLink(t) : customerLink(t);
  });

  protected readonly text = new FormControl('', {
    nonNullable: true,
    validators: [Validators.maxLength(1000)],
  });

  // ===== طلب التعديل (العميل، الحجز فقط) =====
  protected readonly intents: ChangeIntent[] = [
    'ExtendDuration',
    'ChangeGuests',
    'ChangeDate',
    'Cancel',
  ];
  protected readonly intent = signal<ChangeIntent | null>(null);
  protected hours = 1;
  protected guests = 1;
  protected date = '';
  protected readonly minDate = todayLocal();

  // ===== تحليل الرسالة بالذكاء الاصطناعي (الميزة 2) =====
  protected readonly analyzing = signal(false);
  /** النموذج ملأ طلب التعديل: يراجعه العميل ثم يرسله بنفسه. */
  protected readonly aiFilled = signal(false);
  private analyzeSub?: Subscription;

  protected analyze(): void {
    const b = this.ctx()?.booking;
    const message = this.text.value.trim();
    if (!b || !message) return;
    this.analyzing.set(true);
    this.analyzeSub = this.ai.chatIntent(message, b).subscribe({
      next: (s) => {
        this.analyzing.set(false);
        if (s.intent === 'None') {
          this.toast.info('ai.chat.noIntent');
          return;
        }
        if (s.params.hours != null) this.hours = s.params.hours;
        if (s.params.guests != null) this.guests = s.params.guests;
        if (s.params.date) this.date = s.params.date;
        this.intent.set(s.intent);
        this.aiFilled.set(true);
      },
      error: (err: unknown) => {
        this.analyzing.set(false);
        this.toast.error(aiErrorKey(err));
      },
    });
  }

  protected cancelAnalyze(): void {
    this.analyzeSub?.unsubscribe();
    this.analyzing.set(false);
  }

  /** العميل يستطيع طلب تعديل: حجز بانتظار الدفع، أو مؤكد قبل بدايته وبلا تعديل غير مدفوع. [ملحق §8] */
  protected readonly canRequestChange = computed(() => {
    const b = this.ctx()?.booking;
    if (!b || this.isOwner()) return false;
    if (b.status === 'AwaitingPayment') return !isPaymentOverdue(b);
    return b.status === 'Confirmed' && bookingStartMoment(b) > new Date() && !pendingChange(b);
  });

  /** فرق تعديل موجب لم يُدفع بعد (للعميل). */
  protected readonly unpaid = computed(() => {
    const b = this.ctx()?.booking;
    const c = b && pendingChange(b);
    return c && c.extraCost > 0 ? c : null;
  });

  ngOnInit(): void {
    const me = this.me();
    if (!me) return;
    this.loadContext()
      .pipe(
        switchMap((ctx) => {
          if (!ctx || (ctx.customerId !== me.id && ctx.ownerId !== me.id)) {
            this.problem.set('chat.notFound');
            return of(null);
          }
          this.ctx.set(ctx);
          const otherId = ctx.customerId === me.id ? ctx.ownerId : ctx.customerId;
          this.usersApi
            .getById(otherId)
            .pipe(catchError(() => of(null)))
            .subscribe((u) => this.other.set(u));
          return this.chat.watch(this.type(), this.id());
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (list) => {
          if (!list) return; // فشل مؤقت: نحتفظ بالقائمة
          const grew = list.length !== this.messages().length;
          this.messages.set(list);
          if (grew) this.chat.markRead(list, me.id).subscribe(() => this.feed.refresh());
        },
        error: () => this.problem.set('chat.notFound'),
      });
  }

  protected mine(m: Message): boolean {
    return m.senderId === this.me()?.id;
  }

  /** معاينة الفرق تحت اقتراح التعديل (للمالك). */
  protected previewOf(m: Message): { extra: number } | null {
    const ctx = this.ctx();
    if (!ctx?.booking || !ctx.service || !m.aiSuggestion) return null;
    return this.changes.preview(ctx.service, ctx.booking, this.suggestionOf(m));
  }

  protected suggestionOf(m: Message): ChangeSuggestion {
    return normalizeSuggestion({
      intent: m.aiSuggestion!.intent,
      params: m.aiSuggestion!.params as ChangeSuggestion['params'],
    });
  }

  protected send(): void {
    const ctx = this.ctx();
    const me = this.me();
    if (!ctx || !me) return;
    const suggestion = this.buildSuggestion();
    if (this.intent() && !suggestion) {
      this.toast.error('chat.invalidChange');
      return;
    }
    const text = this.text.value.trim();
    if (!text && !suggestion) return;
    this.sending.set(true);
    this.chat
      .send(me.id, {
        threadType: this.type(),
        threadId: this.id(),
        receiverId: ctx.customerId === me.id ? ctx.ownerId : ctx.customerId,
        text,
        suggestion: suggestion ?? undefined,
      })
      .subscribe({
        next: (m) => {
          this.messages.update((list) => [...list, m]);
          this.text.reset();
          this.intent.set(null);
          this.aiFilled.set(false);
          this.sending.set(false);
        },
        error: () => {
          this.sending.set(false);
          this.toast.error('chat.sendFailed');
        },
      });
  }

  /** المالك يطبّق التعديل: فحص التوفر ← تحديث الحجز ← applied ← إشعار العميل. */
  protected apply(m: Message): void {
    this.busyId.set(m.id);
    this.changes.apply(m).subscribe({
      next: (b) => {
        this.ctx.update((c) => (c ? { ...c, booking: b, status: b.status } : c));
        this.messages.update((list) =>
          list.map((x) =>
            x.id === m.id ? { ...x, aiSuggestion: { ...x.aiSuggestion!, applied: true } } : x,
          ),
        );
        this.busyId.set(null);
        this.toast.success('chat.changeApplied');
      },
      error: (err: unknown) => {
        this.busyId.set(null);
        this.toast.error(flowErrorKey(err));
      },
    });
  }

  protected payDifference(): void {
    const b = this.ctx()?.booking;
    if (!b) return;
    this.busyId.set('pay');
    this.changes.payDifference(b.id).subscribe({
      next: (saved) => {
        this.ctx.update((c) => (c ? { ...c, booking: saved } : c));
        this.busyId.set(null);
        this.toast.success('chat.differencePaid');
      },
      error: (err: unknown) => {
        this.busyId.set(null);
        this.toast.error(flowErrorKey(err));
      },
    });
  }

  private buildSuggestion(): ChangeSuggestion | null {
    const intent = this.intent();
    if (!intent) return null;
    const raw: ChangeSuggestion = {
      intent,
      params:
        intent === 'ExtendDuration'
          ? { hours: Number(this.hours) }
          : intent === 'ChangeGuests'
            ? { guests: Number(this.guests) }
            : intent === 'ChangeDate'
              ? { date: this.date }
              : {},
    };
    const s = normalizeSuggestion(raw);
    return s.intent === 'None' ? null : s;
  }

  private loadContext(): Observable<ThreadContext | null> {
    const id = this.id();
    const none = catchError<ThreadContext, Observable<null>>(() => of(null));
    switch (this.type()) {
      case 'order':
        return this.ordersApi.getById(id).pipe(
          map((o: Order) => ({
            customerId: o.customerId,
            ownerId: o.companyId,
            title: o.items.map((i) => i.name).join('، '),
            status: o.status,
          })),
          none,
        );
      case 'rental':
        return this.rentalsApi.getById(id).pipe(
          switchMap((r: Rental) =>
            this.productsApi.getById(r.productId).pipe(
              map((p) => p.name),
              catchError(() => of('—')),
              map((title) => ({
                customerId: r.customerId,
                ownerId: r.companyId,
                title,
                status: r.status,
              })),
            ),
          ),
          none,
        );
      case 'booking':
        return this.bookingsApi.getById(id).pipe(
          switchMap((b: Booking) =>
            this.servicesApi.getById(b.serviceId).pipe(
              map((service) => ({
                customerId: b.customerId,
                ownerId: b.providerId,
                title: service.name,
                status: b.status,
                booking: b,
                service,
              })),
            ),
          ),
          none,
        );
      case 'rfq': {
        // threadId = `${rfqId}_${businessId}` [ملحق §10]
        const [rfqId, businessId] = id.split('_');
        if (!rfqId || !businessId) return of(null);
        return this.rfqsApi.getById(rfqId).pipe(
          map((rfq) => ({ customerId: rfq.customerId, ownerId: businessId, title: rfq.title })),
          none,
        );
      }
      default:
        return of(null);
    }
  }
}
