import { AiToolWorkspaceComponent } from './ai-tool-workspace.component';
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
import { EventPlan, Product, User } from '../../core/models';
import { aiErrorKey } from '../../core/services/ai.service';
import { AiToolsService, GreenAdvice } from '../../core/services/ai-tools.service';
import { AuthService } from '../../core/services/auth.service';
import { CatalogService } from '../../core/services/catalog.service';
import { productType, wordMatches } from '../../core/utils/ai-shopping.utils';
import { requestedTypes, typeFits } from '../../core/utils/item-types.utils';
import { EventPlanningService } from '../../core/services/event-planning.service';
import { rentDisplay } from '../../core/utils/rent-price.utils';
import {
  greenFacts,
  greenMetrics,
  GreenMetrics,
  hasGreenData,
} from '../../core/utils/sustainability.utils';
import { MoneyPipe } from '../../shared/pipes/money.pipe';

/**
 * مستشار الاستدامة (الميزة 18) كأداة مستقلة: مؤشرات خضراء يحسبها الكود من طلبات الفعالية
 * (نسبة الاستئجار، رحلات التوصيل، الموردون المحليون)، والنموذج يقترح أفكاراً وكلمات بحث
 * تتحول إلى منتجات حقيقية قابلة للاستئجار. [الدليل: /ai/sustainability]
 */
@Component({
  selector: 'app-sustainability-page',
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
    MoneyPipe,
  ],
  templateUrl: './sustainability.page.html',
  styleUrls: ['./ai-tool.scss', './sustainability.page.scss', './ai-workspace-fields.scss'],
})
export class SustainabilityPage implements OnInit {
  private readonly ai = inject(AiToolsService);
  private readonly auth = inject(AuthService);
  private readonly planning = inject(EventPlanningService);
  private readonly catalog = inject(CatalogService);
  private readonly i18n = inject(TranslateService);
  protected readonly rentOf = rentDisplay;

  /** ?event= لفتح فعالية محددة. */
  readonly event = input<string>();

  protected readonly events = signal<EventPlan[]>([]);
  protected readonly loaded = signal(false);
  protected readonly eventId = signal<string | null>(null);
  protected readonly metrics = signal<GreenMetrics | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly advice = signal<GreenAdvice | null>(null);
  private readonly products = signal<Product[]>([]);
  private readonly owners = signal(new Map<string, User>());
  private running?: Subscription;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.running?.unsubscribe());
  }

  protected readonly selected = computed(
    () => this.events().find((e) => e.id === this.eventId()) ?? null,
  );
  /** good ≥ 70، medium ≥ 40، وإلا low. */
  protected readonly buildReport = (): ReportDoc | null => {
    const m = this.metrics();
    const a = this.advice();
    const e = this.selected();
    if (!m || !a || !e) return null;
    const t = (k: string, p?: Record<string, unknown>) => this.i18n.instant(k, p) as string;
    const blocks: ReportDoc['blocks'] = [
      {
        type: 'stats',
        items: [
          ...(m.score !== null
            ? [
                {
                  label: t('ai.green.score'),
                  value: `${m.score}/100`,
                  tone:
                    m.score >= 70
                      ? ('good' as const)
                      : m.score >= 40
                        ? ('warn' as const)
                        : ('bad' as const),
                },
              ]
            : []),
          { label: t('ai.green.rentShare'), value: m.rentShare === null ? '—' : `${m.rentShare}%` },
          { label: t('ai.green.deliveries'), value: String(m.deliveries) },
          {
            label: t('ai.green.local'),
            value: m.knownSuppliers ? `${m.localSuppliers} / ${m.knownSuppliers}` : '—',
          },
          { label: t('ai.green.bookings'), value: String(m.bookings) },
        ],
      },
    ];
    if (m.score !== null)
      blocks.push({
        type: 'text',
        title: t('ai.green.score'),
        text: t('ai.green.band.' + this.band()),
        tone: 'info',
      });
    const summary = this.summaryText();
    if (summary) blocks.push({ type: 'text', text: summary });
    if (a.ideas.length)
      blocks.push({
        type: 'list',
        title: t('ai.green.ideas'),
        tone: 'good',
        ordered: true,
        items: a.ideas.map((i) => (i.detail ? `${i.title}: ${i.detail}` : i.title)),
      });
    const g = this.green();
    if (g.length)
      blocks.push({
        type: 'list',
        title: t('ai.analyzer.greenProducts'),
        items: g.map((p) => p.name),
      });
    blocks.push({ type: 'text', text: t('ai.green.howScored') });
    return {
      fileName: `${t('ai.tools.sustainability.title')}-${e.name}`,
      title: t('ai.tools.sustainability.title'),
      subtitle: `${e.name} · ${e.date}`,
      ...reportMeta(this.i18n),
      blocks,
    };
  };

  protected readonly band = computed(() => {
    const s = this.metrics()?.score;
    if (s == null) return null;
    return s >= 70 ? 'good' : s >= 40 ? 'medium' : 'low';
  });
  /**
   * الملخص: بلا طلبات ولا إيجارات ولا حجوزات لا يُعرض حكم النموذج على الخطة (قد يصفها سلباً
   * بلا دليل)، بل جملة ثابتة أن البيانات لا تكفي بعد، والأفكار تبقى اقتراحات للمستقبل.
   */
  protected readonly summaryText = computed(() => {
    const a = this.advice();
    const m = this.metrics();
    if (!a) return '';
    if (m && !hasGreenData(m)) return this.i18n.instant('ai.green.noDataSummary') as string;
    return a.summary;
  });

  /** منتجات حقيقية تطابق كلمات الاستدامة، والقابلة للاستئجار أولاً. */
  protected readonly green = computed(() => {
    const words = this.advice()?.greenKeywords ?? [];
    if (!words.length) return [];
    // كلمات كاملة لا مقاطع، وحاجز النوع: لابتوب أو فأرة ليست «منتجاً مستداماً».
    const wanted = requestedTypes(words);
    return (
      this.products()
        .filter((p) => wordMatches([p.name, ...(p.keywords ?? [])].join(' '), words) > 0)
        // نوع معروف من معدات الفعاليات فقط: اسم لا يدل على نوعه لا يُقترح كبديل مستدام.
        .filter((p) => {
          const type = productType(p);
          return !!type && typeFits(type, wanted) === true;
        })
        .sort((a, b) => Number(b.offerType !== 'sale') - Number(a.offerType !== 'sale'))
        .slice(0, 6)
    );
  });

  ngOnInit(): void {
    const user = this.auth.currentUser();
    if (!user) return;
    forkJoin({
      catalog: this.catalog.products().pipe(catchError(() => of(null))),
      owners: this.catalog.approvedOwners().pipe(catchError(() => of(new Map<string, User>()))),
    }).subscribe(({ catalog, owners }) => {
      this.products.set(catalog?.items ?? []);
      this.owners.set(owners);
      this.planning.visibleTo(user).subscribe((list) => {
        const events = list.map((x) => x.event).sort((a, b) => a.date.localeCompare(b.date));
        this.events.set(events);
        this.loaded.set(true);
        const wanted = this.event();
        const first = events.find((e) => e.date >= new Date().toISOString().slice(0, 10));
        const pick =
          wanted && events.some((e) => e.id === wanted) ? wanted : (first ?? events[0])?.id;
        if (pick) this.select(pick);
      });
    });
  }

  protected select(id: string): void {
    if (id === this.eventId()) return;
    this.cancel();
    this.eventId.set(id);
    this.advice.set(null);
    this.error.set(null);
    this.metrics.set(null);
    const e = this.selected();
    if (!e) return;
    this.planning.requestsOf(e).subscribe({
      next: (requests) => {
        if (this.eventId() !== e.id) return;
        this.metrics.set(greenMetrics(requests, (id) => this.owners().get(id)?.business?.city));
      },
      error: () => this.metrics.set(greenMetrics([], () => undefined)),
    });
  }

  protected advise(): void {
    const e = this.selected();
    const m = this.metrics();
    if (!e || !m || this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    const eventFacts = [
      `Event type: ${e.type}. Guests: ${e.attendees}. Location: ${e.location}. Date: ${e.date}.`,
      e.description ? `Description: ${e.description.slice(0, 500)}` : '',
      `Requirements: ${e.requirements.map((r) => r.title).join(', ') || 'none'}.`,
    ]
      .filter(Boolean)
      .join('\n');
    this.running = this.ai.sustainabilityAdvice(eventFacts, greenFacts(m)).subscribe({
      next: (a) => this.advice.set(a),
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
}
