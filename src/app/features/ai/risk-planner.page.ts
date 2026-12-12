import { AiToolWorkspaceComponent } from './ai-tool-workspace.component';
import { daysInclusive, todayLocal } from '../../core/utils/date.utils';
import { Component, computed, DestroyRef, inject, input, OnInit, signal } from '@angular/core';
import { VoiceFillDirective } from '../../shared/components/voice-fill/voice-fill.directive';
import { VoiceFillComponent } from '../../shared/components/voice-fill/voice-fill.component';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ReportDoc } from '../../core/utils/report.utils';
import {
  ReportDownloadComponent,
  reportMeta,
} from '../../shared/components/report-download/report-download.component';
import { catchError, forkJoin, of, Subscription } from 'rxjs';
import { Booking, EventPlan, Order, Product, Rental, ServiceItem } from '../../core/models';
import { aiErrorKey } from '../../core/services/ai.service';
import { AiToolsService, RiskPlans } from '../../core/services/ai-tools.service';
import { ProductsApiService, ServicesApiService } from '../../core/services/api';
import { AuthService } from '../../core/services/auth.service';
import { CatalogService } from '../../core/services/catalog.service';
import {
  canDo,
  eventBudget,
  EventPlanningService,
  EventRequest,
  eventRole,
  newLocalId,
} from '../../core/services/event-planning.service';
import { ToastService } from '../../core/services/toast.service';
import { hasDeliveryCompanies } from '../../core/utils/delivery.utils';
import { flowErrorKey } from '../../core/utils/request.utils';
import {
  backupOptions,
  BackupOption,
  detectRisks,
  EventRisk,
  riskFact,
  RiskLevel,
} from '../../core/utils/risk-planner.utils';
import { MoneyPipe } from '../../shared/pipes/money.pipe';

const REQUEST_PATH = { order: '/me/orders', rental: '/me/rentals', booking: '/me/bookings' };

/**
 * مخطط المخاطر والطوارئ (الميزة 20): الكود يكتشف المخاطر من بيانات الفعالية وطلباتها
 * (مورّد لم يؤكد، طلب أُلغي، احتياج بلا مورّد، توصيل يوم الفعالية، الميزانية، الطقس الموسمي ...)،
 * ويقترح مورّدين بدلاء حقيقيين. النموذج يكتب خطة بديلة لكل خطر. بدون النموذج تبقى المخاطر
 * والنصائح الجاهزة والبدائل ظاهرة. [الدليل: /ai/risk]
 */
@Component({
  selector: 'app-risk-planner-page',
  imports: [
    AiToolWorkspaceComponent,
    VoiceFillDirective,
    VoiceFillComponent,
    FormsModule,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatProgressSpinnerModule,
    MatSelectModule,
    TranslatePipe,
    ReportDownloadComponent,
  ],
  templateUrl: './risk-planner.page.html',
  styleUrls: ['./ai-tool.scss', './risk-planner.page.scss', './ai-workspace-fields.scss'],
})
export class RiskPlannerPage implements OnInit {
  private readonly ai = inject(AiToolsService);
  private readonly auth = inject(AuthService);
  private readonly planning = inject(EventPlanningService);
  private readonly catalog = inject(CatalogService);
  private readonly productsApi = inject(ProductsApiService);
  private readonly servicesApi = inject(ServicesApiService);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(TranslateService);
  private readonly money = new MoneyPipe();

  /** ?event= لفتح فعالية محددة. */
  readonly event = input<string>();

  protected readonly levels: RiskLevel[] = ['high', 'medium', 'low'];
  protected readonly events = signal<EventPlan[]>([]);
  protected readonly loaded = signal(false);
  protected readonly eventId = signal<string | null>(null);
  protected readonly analyzing = signal(false);
  protected readonly risks = signal<EventRisk[] | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly plans = signal<RiskPlans | null>(null);
  protected readonly saving = signal(false);
  protected readonly added = signal(new Set<string>());
  private readonly products = signal<Product[]>([]);
  private readonly services = signal<ServiceItem[]>([]);
  private readonly approved = signal(new Set<string>());
  private readonly titles = signal(new Map<string, string>());
  private running?: Subscription;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.running?.unsubscribe());
  }

  protected readonly selected = computed(
    () => this.events().find((e) => e.id === this.eventId()) ?? null,
  );
  protected readonly canEdit = computed(() => {
    const e = this.selected();
    const user = this.auth.currentUser();
    return !!e && !!user && canDo(eventRole(e, user), 'edit');
  });
  /** روابط الطلبات لصاحب الفعالية فقط (أعضاء الفريق لا يرون طلباته). */
  protected readonly isOwner = computed(
    () => this.selected()?.customerId === this.auth.currentUser()?.id,
  );
  protected readonly counts = computed(() => {
    const c: Record<RiskLevel, number> = { high: 0, medium: 0, low: 0 };
    for (const r of this.risks() ?? []) c[r.level]++;
    return c;
  });
  /** البدائل لكل خطر، محسوبة مرة لكل تحليل. */
  protected readonly backups = computed(() => {
    const map = new Map<string, BackupOption[]>();
    for (const r of this.risks() ?? []) {
      map.set(r.id, backupOptions(r, this.products(), this.services(), this.approved()));
    }
    return map;
  });

  ngOnInit(): void {
    const user = this.auth.currentUser();
    if (!user) return;
    forkJoin({
      products: this.productsApi.getAll().pipe(catchError(() => of([] as Product[]))),
      services: this.servicesApi.getAll().pipe(catchError(() => of([] as ServiceItem[]))),
      owners: this.catalog.approvedOwners().pipe(catchError(() => of(new Map()))),
    }).subscribe(({ products, services, owners }) => {
      // البدائل تُعرض كما في التصفّح: منتج بلا شركات توصيل لا يُعرض.
      this.products.set(products.filter(hasDeliveryCompanies));
      this.services.set(services);
      this.approved.set(new Set(owners.keys()));
      this.titles.set(
        new Map([
          ...products.map((p) => [`p:${p.id}`, p.name] as [string, string]),
          ...services.map((s) => [`s:${s.id}`, s.name] as [string, string]),
        ]),
      );
      // التحليل يحتاج الأسماء والتصنيفات، فيبدأ بعد وصولها.
      this.planning.visibleTo(user).subscribe((list) => {
        const events = list.map((x) => x.event).sort((a, b) => a.date.localeCompare(b.date));
        this.events.set(events);
        this.loaded.set(true);
        const wanted = this.event();
        const first = events.find((e) => e.date >= new Date().toISOString().slice(0, 10));
        const pick = wanted && events.some((e) => e.id === wanted) ? wanted : first?.id;
        if (pick) this.select(pick);
      });
    });
  }

  protected select(id: string): void {
    if (id === this.eventId()) return;
    this.cancel();
    this.eventId.set(id);
    this.plans.set(null);
    this.error.set(null);
    this.added.set(new Set());
    this.analyze();
  }

  /** المخاطر من الكود: فورية ولا تحتاج النموذج. */
  private analyze(): void {
    const e = this.selected();
    if (!e) return;
    this.risks.set(null);
    this.analyzing.set(true);
    this.planning.requestsOf(e).subscribe({
      next: (requests) => {
        if (this.eventId() !== e.id) return;
        this.risks.set(
          detectRisks({
            event: e,
            requests,
            budget: eventBudget(e.budget, requests),
            titleOf: (x) => this.titleOf(x),
            categoryOf: (x) => this.categoryOf(x),
          }),
        );
        this.analyzing.set(false);
      },
      error: () => {
        this.analyzing.set(false);
        this.risks.set([]);
      },
    });
  }

  private titleOf(x: EventRequest): string {
    const t = this.titles();
    if (x.kind === 'order') return (x.r as Order).items.map((i) => i.name).join('، ') || '—';
    if (x.kind === 'rental') return t.get(`p:${(x.r as Rental).productId}`) ?? '—';
    return t.get(`s:${(x.r as Booking).serviceId}`) ?? '—';
  }

  private categoryOf(x: EventRequest): string | undefined {
    if (x.kind === 'booking') {
      const id = (x.r as Booking).serviceId;
      return this.services().find((s) => s.id === id)?.categoryId;
    }
    const id = x.kind === 'order' ? (x.r as Order).items[0]?.productId : (x.r as Rental).productId;
    return this.products().find((p) => p.id === id)?.categoryId;
  }

  /** خطط بديلة من النموذج لكل خطر. */
  protected plan(): void {
    const e = this.selected();
    const risks = this.risks();
    if (!e || !risks || this.busy()) return;
    const context = [
      `Event type: ${e.type}. Date: ${e.date}. Guests: ${e.attendees}. Location: ${e.location}.`,
      e.description ? `Description: ${e.description.slice(0, 400)}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    this.busy.set(true);
    this.error.set(null);
    this.running = this.ai
      .riskPlans(
        context,
        risks.map(riskFact),
        risks.map((r) => r.id),
        // تاريخ الحدث والأيام المتبقية صريحة: النموذج كان يكتب «اليوم التالي» لحدث بعد يومين.
        {
          eventDate: e.date,
          daysLeft: e.date >= todayLocal() ? daysInclusive(todayLocal(), e.date) - 1 : null,
        },
      )
      .subscribe({
        next: (p) => this.plans.set(p),
        error: (err: unknown) => {
          this.busy.set(false);
          this.error.set(aiErrorKey(err));
        },
        complete: () => this.busy.set(false),
      });
  }

  protected cancel(): void {
    this.running?.unsubscribe();
    this.busy.set(false);
  }

  /** قيم نص الخطر: الحالة مترجمة والمبلغ بالعملة المختارة. */
  /** تقرير PDF: المخاطر بمستوياتها وخطة كل خطر والبدائل المقترحة. */
  protected readonly buildReport = (): ReportDoc | null => {
    const list = this.risks();
    const e = this.selected();
    if (!list?.length || !e) return null;
    const t = (k: string, p?: Record<string, unknown>) => this.i18n.instant(k, p) as string;
    const blocks: ReportDoc['blocks'] = [
      {
        type: 'stats',
        items: this.levels.map((lv) => ({
          label: t('ai.risk.level.' + lv),
          value: String(this.counts()[lv]),
          tone:
            lv === 'high'
              ? ('bad' as const)
              : lv === 'medium'
                ? ('warn' as const)
                : ('info' as const),
        })),
      },
    ];
    for (const r of list) {
      const steps = this.stepsOf(r);
      const backups = (this.backups().get(r.id) ?? []).map((o) => o.name);
      blocks.push({
        type: 'list',
        title: `${t('ai.risk.level.' + r.level)}: ${t('ai.risk.kind.' + r.kind, this.params(r))}`,
        tone: r.level === 'high' ? 'bad' : r.level === 'medium' ? 'warn' : 'info',
        items: [
          ...(steps.length ? steps : [t('ai.risk.advice.' + r.kind)]),
          ...(backups.length ? [`${t('ai.risk.backups')}: ${backups.join('، ')}`] : []),
        ],
        ordered: steps.length > 0,
      });
    }
    const extra = this.plans()?.extra ?? [];
    if (extra.length)
      blocks.push({
        type: 'list',
        title: t('ai.risk.extra'),
        items: extra.map((x) => `${x.risk}: ${x.plan}`),
      });
    return {
      fileName: `${t('ai.tools.risk.title')}-${e.name}`,
      title: t('ai.tools.risk.title'),
      subtitle: `${e.name} · ${e.date}`,
      ...reportMeta(this.i18n),
      blocks,
    };
  };

  protected params(r: EventRisk): Record<string, string | number> {
    const p = { ...r.params };
    if (typeof p['status'] === 'string') p['status'] = this.i18n.instant('status.' + p['status']);
    if (typeof p['amount'] === 'number') p['amount'] = this.money.transform(p['amount']);
    return p;
  }

  protected stepsOf(r: EventRisk): string[] {
    return this.plans()?.plans.get(r.id) ?? [];
  }

  protected requestLink(r: EventRisk): unknown[] | null {
    return r.request && this.isOwner() ? [REQUEST_PATH[r.request.kind], r.request.id] : null;
  }

  /** نص المهمة: عنوان الخطر ثم الخطوة (أو النصيحة الجاهزة إن لم تُكتب خطة). */
  protected tasksFor(r: EventRisk): string[] {
    const title = this.i18n.instant('ai.risk.kind.' + r.kind, this.params(r)) as string;
    const steps = this.stepsOf(r);
    const lines = steps.length ? steps : [this.i18n.instant('ai.risk.advice.' + r.kind) as string];
    return lines.map((s) => `${title} — ${s}`.slice(0, 200));
  }

  protected isAdded(r: EventRisk): boolean {
    return this.added().has(r.id);
  }

  /** يضيف خطة الخطر كمهام في الفعالية (بلا تكرار للعناوين). */
  protected addTasks(r: EventRisk): void {
    const e = this.selected();
    const user = this.auth.currentUser();
    if (!e || !user || this.saving()) return;
    const titles = this.tasksFor(r);
    this.saving.set(true);
    this.planning
      .mutate(e.id, user, 'edit', (current) => {
        const existing = new Set((current.tasks ?? []).map((t) => t.title.trim()));
        const fresh = titles
          .filter((t) => !existing.has(t.trim()))
          .map((title) => ({ id: newLocalId('t'), title, done: false }));
        return { tasks: [...(current.tasks ?? []), ...fresh] };
      })
      .subscribe({
        next: (updated) => {
          this.events.update((list) => list.map((x) => (x.id === updated.id ? updated : x)));
          this.added.update((s) => new Set([...s, r.id]));
          this.saving.set(false);
          this.toast.success('ai.analyzer.tasksSaved');
        },
        error: (err: unknown) => {
          this.saving.set(false);
          this.toast.error(flowErrorKey(err));
        },
      });
  }
}
