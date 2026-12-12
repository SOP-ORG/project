import { AiToolWorkspaceComponent } from './ai-tool-workspace.component';
import { Component, computed, DestroyRef, inject, input, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { LanguageService } from '../../core/services/language.service';
import { ReportDoc } from '../../core/utils/report.utils';
import {
  ReportDownloadComponent,
  reportMeta,
} from '../../shared/components/report-download/report-download.component';
import { Subscription, switchMap } from 'rxjs';
import { EventPlan, EventRequirement, Product } from '../../core/models';
import { aiErrorKey } from '../../core/services/ai.service';
import { AiToolsService, EventAnalysis } from '../../core/services/ai-tools.service';
import { AuthService } from '../../core/services/auth.service';
import { CatalogService } from '../../core/services/catalog.service';
import { productType, wordMatches } from '../../core/utils/ai-shopping.utils';
import { requestedTypes, typeFits } from '../../core/utils/item-types.utils';
import { ToastService } from '../../core/services/toast.service';
import { flowErrorKey } from '../../core/utils/request.utils';
import { CategoriesApiService } from '../../core/services/api';
import {
  canDo,
  EventBudget,
  eventBudget,
  EventPlanningService,
  eventRole,
  newLocalId,
} from '../../core/services/event-planning.service';
import { eventMetrics, EventMetrics } from '../../core/utils/ai-tools.utils';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { rentDisplay } from '../../core/utils/rent-price.utils';

/**
 * محلل الفعالية (الميزة 8): أرقام الفعالية (الأيام المتبقية، الميزانية، المهام، الاحتياجات)
 * يحسبها الكود، والنموذج يقيّم الجدوى ويقترح خطوات واستدامة. [الدليل: /ai/analyzer]
 * الموارد الناقصة تُربط بصفحات البحث، والمخاطر والاقتراحات تتحوّل لمهام، والاستدامة لمنتجات حقيقية.
 */
@Component({
  selector: 'app-event-analyzer-page',
  imports: [
    AiToolWorkspaceComponent,
    ReportDownloadComponent,
    FormsModule,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatProgressSpinnerModule,
    MatSelectModule,
    TranslatePipe,
    MoneyPipe,
  ],
  template: `
    <section class="container page workspace-page event-workspace">
      <app-ai-tool-workspace tool="analyzer">
        @if (loaded() && !events().length) {
          <div class="empty-block">
            <mat-icon aria-hidden="true">event_note</mat-icon>
            <p>{{ 'ai.analyzer.noEvents' | translate }}</p>
            <div class="empty-actions">
              <a mat-flat-button routerLink="/events/new">{{
                'footer.planCta.start' | translate
              }}</a>
              <a mat-button routerLink="/events">{{ 'ai.analyzer.toEvents' | translate }}</a>
            </div>
          </div>
        } @else {
          <div class="controls">
            <mat-form-field appearance="outline" subscriptSizing="dynamic" class="grow">
              <mat-label>{{ 'ai.analyzer.event' | translate }}</mat-label>
              <mat-select [ngModel]="eventId()" (ngModelChange)="select($event)">
                @for (e of events(); track e.id) {
                  <mat-option [value]="e.id">{{ e.name }} · {{ e.date }}</mat-option>
                }
              </mat-select>
            </mat-form-field>
            @if (busy()) {
              <span class="busy">
                <mat-spinner diameter="20" />{{ 'ai.thinking' | translate }}
                <button mat-button (click)="cancel()">{{ 'ai.cancel' | translate }}</button>
              </span>
            } @else {
              <button mat-flat-button [disabled]="!selected()" (click)="analyze()">
                <mat-icon>insights</mat-icon>{{ 'ai.analyzer.go' | translate }}
              </button>
            }
          </div>
        }
      </app-ai-tool-workspace>

      @if (error()) {
        <p class="error">{{ error()! | translate }}</p>
      }

      @if (metrics(); as m) {
        <!-- نظرة عامة: الجاهزية والملخص ثم الأرقام -->
        <div class="card overview" [class]="'lvl-' + (result()?.feasibility ?? 'none')">
          @if (result(); as r) {
            <div class="overview-head">
              <h2><mat-icon>insights</mat-icon>{{ 'ai.analyzer.feasibility' | translate }}</h2>
              <span class="level">{{ 'ai.analyzer.level.' + r.feasibility | translate }}</span>
            </div>
            <p class="summary" dir="auto">{{ r.summary }}</p>
          } @else {
            <p class="muted small">{{ 'ai.analyzer.hint' | translate }}</p>
          }
          <div class="tiles">
            <div class="tile">
              <span class="muted small">{{ 'ai.analyzer.tile.days' | translate }}</span>
              <strong>{{ m.daysLeft }}</strong>
            </div>
            <div class="tile">
              <span class="muted small">{{ 'ai.analyzer.perGuest' | translate }}</span>
              <strong>{{ m.budgetPerGuest | money }}</strong>
            </div>
            @if (budget(); as b) {
              <div class="tile">
                <span class="muted small">{{ 'events.remaining' | translate }}</span>
                <strong [class.neg]="b.remaining < 0">{{ b.remaining | money }}</strong>
              </div>
            }
          </div>
          <div class="progress-list">
            @if (budget(); as b) {
              <div class="progress">
                <div class="progress-label">
                  <span>{{ 'ai.analyzer.tile.budget' | translate }}</span>
                  <strong>{{ 'ai.analyzer.usedPercent' | translate: { n: b.usedPercent } }}</strong>
                </div>
                <div class="bar">
                  <span
                    [class.over]="b.usedPercent > 100"
                    [style.width.%]="min100(b.usedPercent)"
                  ></span>
                </div>
              </div>
            }
            <div class="progress">
              <div class="progress-label">
                <span>{{ 'ai.analyzer.tile.tasks' | translate }}</span>
                <strong>{{ m.tasksDone }} / {{ m.tasksTotal }}</strong>
              </div>
              <div class="bar"><span [style.width.%]="pct(m.tasksDone, m.tasksTotal)"></span></div>
            </div>
            <div class="progress">
              <div class="progress-label">
                <span>{{ 'ai.analyzer.tile.requirements' | translate }}</span>
                <strong>{{ m.requirementsMet }} / {{ m.requirementsTotal }}</strong>
              </div>
              <div class="bar">
                <span [style.width.%]="pct(m.requirementsMet, m.requirementsTotal)"></span>
              </div>
            </div>
          </div>
        </div>
      }
      @if (result(); as r) {
        <div class="sections">
          @if (missing().length) {
            <div class="card sec s-warning">
              <h3>
                <mat-icon>inventory_2</mat-icon>{{ 'ai.analyzer.missing' | translate }}
                <span class="count">{{ missing().length }}</span>
              </h3>
              <ul class="actions-list">
                @for (q of missing(); track q.id) {
                  <li>
                    <span dir="auto"
                      >{{ q.title }} <span class="muted">× {{ q.quantity }}</span></span
                    >
                    <a
                      mat-button
                      [routerLink]="browseLink(q)"
                      [queryParams]="{ category: q.categoryId }"
                    >
                      <mat-icon>search</mat-icon>{{ 'ai.analyzer.findProvider' | translate }}
                    </a>
                  </li>
                }
              </ul>
              <a mat-button [routerLink]="['/events', eventId(), 'requirements']">{{
                'ai.analyzer.openRequirements' | translate
              }}</a>
            </div>
          }
          @for (s of taskSections; track s) {
            @if (r[s].length) {
              <div class="card sec" [class]="s === 'risks' ? 's-danger' : 's-info'">
                <h3>
                  <mat-icon>{{ s === 'risks' ? 'warning' : 'checklist' }}</mat-icon>{{
                    'ai.analyzer.' + s | translate
                  }}
                  <span class="count">{{ r[s].length }}</span>
                </h3>
                <ul class="actions-list">
                  @for (x of r[s]; track $index) {
                    <li>
                      <span dir="auto">{{ x }}</span>
                      @if (canEdit()) {
                        @if (added().has(x)) {
                          <span class="added"
                            ><mat-icon>check</mat-icon
                            >{{ 'ai.analyzer.taskAdded' | translate }}</span
                          >
                        } @else {
                          <button mat-button [disabled]="saving()" (click)="addTasks([x])">
                            <mat-icon>add_task</mat-icon>{{ 'ai.analyzer.toTask' | translate }}
                          </button>
                        }
                      }
                    </li>
                  }
                </ul>
                @if (canEdit() && pending(r[s]).length > 1) {
                  <button
                    mat-stroked-button
                    [disabled]="saving()"
                    (click)="addTasks(pending(r[s]))"
                  >
                    <mat-icon>playlist_add</mat-icon>{{ 'ai.analyzer.allToTasks' | translate }}
                  </button>
                }
              </div>
            }
          }
          @if (r.sustainability.length) {
            <div class="card sec s-good">
              <h3>
                <mat-icon>eco</mat-icon>{{ 'ai.analyzer.sustainability' | translate }}
                <span class="count">{{ r.sustainability.length }}</span>
              </h3>
              <ul>
                @for (x of r.sustainability; track $index) {
                  <li dir="auto">{{ x }}</li>
                }
              </ul>
              @if (green().length) {
                <h4>{{ 'ai.analyzer.greenProducts' | translate }}</h4>
                <ul class="products">
                  @for (p of green(); track p.id) {
                    <li>
                      <a [routerLink]="['/products', p.id]">{{ p.name }}</a>
                      <span class="muted">
                        @if (rentOf(p); as rp) {
                          {{ rp.amount | money }} {{ rp.unit | translate }}
                        } @else if (p.salePrice) {
                          {{ p.salePrice | money }}
                        }
                      </span>
                    </li>
                  }
                </ul>
              }
            </div>
          }
        </div>
        <div class="footer-actions">
          <app-report-download [build]="buildReport" />
          <a mat-stroked-button [routerLink]="['/events', eventId()]">{{
            'ai.analyzer.openEvent' | translate
          }}</a>
        </div>
      }
    </section>
  `,
  styleUrls: ['./ai-tool.scss', './ai-workspace-fields.scss'],
  styles: `
    .card {
      padding: var(--space-4);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--surface);
      margin-bottom: var(--space-4);
    }
    .card h2,
    .card h3 {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      margin: 0 0 var(--space-3);
    }
    .card h4 {
      margin: var(--space-3) 0 var(--space-1);
    }
    .overview {
      border-inline-start: 6px solid var(--border);
    }
    .overview.lvl-good {
      border-inline-start-color: var(--success);
    }
    .overview.lvl-risky {
      border-inline-start-color: var(--warning);
    }
    .overview.lvl-critical {
      border-inline-start-color: var(--danger);
    }
    .overview-head {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: var(--space-2);
    }
    .level {
      padding: 4px 14px;
      border-radius: 99px;
      font-weight: 700;
      background: var(--primary-soft);
    }
    .lvl-good .level {
      color: var(--success);
    }
    .lvl-risky .level {
      color: var(--warning);
    }
    .lvl-critical .level {
      color: var(--danger);
    }
    .summary {
      margin: 0 0 var(--space-3);
      line-height: 1.8;
    }
    .tiles {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 150px), 1fr));
      gap: var(--space-3);
      margin-bottom: var(--space-3);
    }
    .tile {
      display: grid;
      gap: 2px;
      padding: var(--space-3);
      border-radius: var(--radius);
      background: var(--primary-soft);
    }
    .tile strong {
      font-size: 1.3rem;
    }
    .neg {
      color: var(--danger);
    }
    .progress-list {
      display: grid;
      gap: var(--space-3);
    }
    .progress-label {
      display: flex;
      justify-content: space-between;
      font-size: var(--fs-sm);
      margin-bottom: 4px;
    }
    .bar {
      block-size: 10px;
      border-radius: 99px;
      background: var(--border);
      overflow: hidden;
    }
    .bar span {
      display: block;
      block-size: 100%;
      border-radius: 99px;
      background: var(--primary);
    }
    .bar span.over {
      background: var(--danger);
    }
    .sections {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr));
      gap: var(--space-4);
      align-items: start;
    }
    .sec {
      margin-bottom: 0;
      border-inline-start: 5px solid var(--border);
    }
    .s-warning {
      border-inline-start-color: var(--warning);
    }
    .s-danger {
      border-inline-start-color: var(--danger);
    }
    .s-info {
      border-inline-start-color: var(--primary);
    }
    .s-good {
      border-inline-start-color: var(--success);
    }
    .s-warning h3 mat-icon {
      color: var(--warning);
    }
    .s-danger h3 mat-icon {
      color: var(--danger);
    }
    .s-info h3 mat-icon {
      color: var(--primary);
    }
    .s-good h3 mat-icon {
      color: var(--success);
    }
    .count {
      margin-inline-start: auto;
      min-inline-size: 24px;
      padding: 0 8px;
      border-radius: 99px;
      background: var(--primary-soft);
      text-align: center;
      font-size: var(--fs-sm);
    }
    .footer-actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-3);
      margin-top: var(--space-4);
    }
  `,
})
export class EventAnalyzerPage implements OnInit {
  protected readonly rentOf = rentDisplay;
  private readonly ai = inject(AiToolsService);
  private readonly auth = inject(AuthService);
  private readonly planning = inject(EventPlanningService);
  private readonly catalog = inject(CatalogService);
  private readonly toast = inject(ToastService);
  private readonly categoriesApi = inject(CategoriesApiService);
  private readonly translate = inject(TranslateService);
  private readonly language = inject(LanguageService);

  /** ?event= لفتح فعالية محددة. */
  readonly event = input<string>();

  /** المخاطر والاقتراحات قابلة للتحويل إلى مهام في الفعالية. */
  protected readonly taskSections = ['risks', 'suggestions'] as const;
  /** نصوص أُضيفت كمهام في هذه الجلسة (أو موجودة مسبقاً بنفس العنوان). */
  protected readonly added = signal(new Set<string>());
  protected readonly saving = signal(false);
  private readonly products = signal<Product[]>([]);
  private readonly categoryKinds = signal(new Map<string, string>());
  protected readonly events = signal<EventPlan[]>([]);
  protected readonly loaded = signal(false);
  protected readonly eventId = signal<string | null>(null);
  protected readonly budget = signal<EventBudget | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly result = signal<EventAnalysis | null>(null);
  private running?: Subscription;
  constructor() {
    inject(DestroyRef).onDestroy(() => this.running?.unsubscribe());
  }

  protected readonly selected = computed(
    () => this.events().find((e) => e.id === this.eventId()) ?? null,
  );
  /** متطلبات الفعالية غير المغطّاة: موارد ناقصة مع رابط للبحث عن مزوّد. */
  protected readonly missing = computed(() =>
    (this.selected()?.requirements ?? []).filter((q) => q.status === 'Needed'),
  );
  /** المالك والمحرر يضيفان مهام؛ المشاهد يقرأ فقط. */
  protected readonly canEdit = computed(() => {
    const e = this.selected();
    const user = this.auth.currentUser();
    return !!e && !!user && canDo(eventRole(e, user), 'edit');
  });
  /** منتجات حقيقية تطابق كلمات الاستدامة، والتأجير أولاً. */
  protected readonly green = computed(() => {
    const words = this.result()?.greenKeywords ?? [];
    if (!words.length) return [];
    // كلمات كاملة لا مقاطع، وحاجز النوع: لابتوب أو فأرة ليست «منتجاً مستداماً» للفعالية.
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
        .slice(0, 4)
    );
  });
  protected readonly metrics = computed<EventMetrics | null>(() => {
    const e = this.selected();
    return e ? eventMetrics(e) : null;
  });

  ngOnInit(): void {
    const user = this.auth.currentUser();
    if (!user) return;
    this.catalog.products().subscribe((c) => this.products.set(c.items));
    this.categoriesApi
      .getAll()
      .subscribe((list) => this.categoryKinds.set(new Map(list.map((x) => [x.id, x.appliesTo]))));
    this.planning.visibleTo(user).subscribe((list) => {
      const events = list.map((x) => x.event).sort((a, b) => a.date.localeCompare(b.date));
      this.events.set(events);
      this.loaded.set(true);
      const wanted = this.event();
      if (wanted && events.some((e) => e.id === wanted)) this.select(wanted);
    });
  }

  protected pct(done: number, total: number): number {
    return total > 0 ? Math.round((done / total) * 100) : 0;
  }

  protected min100(n: number): number {
    return Math.max(0, Math.min(100, n));
  }

  /** تقرير PDF من النتيجة الحالية، بلغة الواجهة. */
  protected readonly buildReport = (): ReportDoc | null => {
    const e = this.selected();
    const r = this.result();
    const m = this.metrics();
    if (!e || !r || !m) return null;
    const t = (k: string, p?: Record<string, unknown>) => this.translate.instant(k, p) as string;
    const lang = this.language.lang() === 'ar' ? 'ar' : 'en';
    const b = this.budget();
    const tone = r.feasibility === 'good' ? 'good' : r.feasibility === 'risky' ? 'warn' : 'bad';
    const money = (n: number) =>
      new Intl.NumberFormat(lang === 'ar' ? 'ar-JO' : 'en-US').format(Math.round(n));
    const blocks: ReportDoc['blocks'] = [
      {
        type: 'stats',
        items: [
          {
            label: t('ai.analyzer.feasibility'),
            value: t('ai.analyzer.level.' + r.feasibility),
            tone,
          },
          { label: t('ai.analyzer.tile.days'), value: String(m.daysLeft) },
          { label: t('ai.analyzer.perGuest'), value: money(m.budgetPerGuest) },
          ...(b
            ? [
                {
                  label: t('events.remaining'),
                  value: money(b.remaining),
                  tone: b.remaining < 0 ? ('bad' as const) : undefined,
                },
              ]
            : []),
        ],
      },
      { type: 'text', title: t('ai.analyzer.feasibility'), text: r.summary, tone },
      {
        type: 'bars',
        title: t('ai.analyzer.progress'),
        items: [
          ...(b
            ? [
                {
                  label: t('ai.analyzer.tile.budget'),
                  value: Math.min(100, b.usedPercent),
                  text: t('ai.analyzer.usedPercent', { n: b.usedPercent }),
                },
              ]
            : []),
          {
            label: t('ai.analyzer.tile.tasks'),
            value: this.pct(m.tasksDone, m.tasksTotal),
            text: `${m.tasksDone} / ${m.tasksTotal}`,
          },
          {
            label: t('ai.analyzer.tile.requirements'),
            value: this.pct(m.requirementsMet, m.requirementsTotal),
            text: `${m.requirementsMet} / ${m.requirementsTotal}`,
          },
        ],
      },
    ];
    const miss = this.missing();
    if (miss.length)
      blocks.push({
        type: 'list',
        title: t('ai.analyzer.missing'),
        tone: 'warn',
        items: miss.map((q) => `${q.title} × ${q.quantity}`),
      });
    if (r.risks.length)
      blocks.push({ type: 'list', title: t('ai.analyzer.risks'), tone: 'bad', items: r.risks });
    if (r.suggestions.length)
      blocks.push({
        type: 'list',
        title: t('ai.analyzer.suggestions'),
        tone: 'info',
        items: r.suggestions,
        ordered: true,
      });
    if (r.sustainability.length)
      blocks.push({
        type: 'list',
        title: t('ai.analyzer.sustainability'),
        tone: 'good',
        items: r.sustainability,
      });
    return {
      fileName: `${t('ai.tools.analyzer.title')}-${e.name}`,
      title: t('ai.tools.analyzer.title'),
      subtitle: `${e.name} · ${e.date}`,
      ...reportMeta(this.translate),
      blocks,
    };
  };

  protected pending(items: string[]): string[] {
    return items.filter((x) => !this.added().has(x));
  }

  protected browseLink(q: EventRequirement): string {
    const kind = this.categoryKinds().get(q.categoryId) ?? 'product';
    return { service: '/services', venue: '/venues', catering: '/catering' }[kind] ?? '/products';
  }

  /** يضيف النصوص كمهام في الفعالية (تعديل آمن عبر mutate، بلا تكرار للعناوين). */
  protected addTasks(titles: string[]): void {
    const e = this.selected();
    const user = this.auth.currentUser();
    if (!e || !user || !titles.length || this.saving()) return;
    this.saving.set(true);
    this.planning
      .mutate(e.id, user, 'edit', (current) => {
        const existing = new Set((current.tasks ?? []).map((t) => t.title.trim()));
        const fresh = titles
          .map((t) => t.trim().slice(0, 200))
          .filter((t) => t && !existing.has(t))
          .map((title) => ({ id: newLocalId('t'), title, done: false }));
        return { tasks: [...(current.tasks ?? []), ...fresh] };
      })
      .subscribe({
        next: (updated) => {
          this.events.update((list) => list.map((x) => (x.id === updated.id ? updated : x)));
          this.added.update((s) => new Set([...s, ...titles]));
          this.saving.set(false);
          this.toast.success('ai.analyzer.tasksSaved');
        },
        error: (err: unknown) => {
          this.saving.set(false);
          this.toast.error(flowErrorKey(err));
        },
      });
  }

  protected select(id: string): void {
    // تحديث الفعالية بعد إضافة مهمة يعيد بناء خيارات القائمة؛ لا نمسح التحليل لنفس الفعالية
    if (id === this.eventId()) return;
    this.cancel();
    this.eventId.set(id);
    this.added.set(new Set());
    this.result.set(null);
    this.error.set(null);
    this.budget.set(null);
  }

  protected analyze(): void {
    const e = this.selected();
    const m = this.metrics();
    if (!e || !m || this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    this.running = this.planning
      .requestsOf(e)
      .pipe(
        switchMap((requests) => {
          const b = eventBudget(e.budget, requests);
          this.budget.set(b);
          const facts = [
            `Event type: ${e.type}. Guests: ${e.attendees}. Location: ${e.location}.`,
            e.description ? `Description: ${e.description.slice(0, 500)}` : '',
            `Days left until the event: ${m.daysLeft}.`,
            `Budget: ${b.budget}. Committed: ${b.committed}. Pending: ${b.pending}. Remaining: ${b.remaining} (${b.usedPercent}% used).`,
            `Budget per guest: ${m.budgetPerGuest}.`,
            `Tasks done: ${m.tasksDone} of ${m.tasksTotal}.`,
            `Requirements covered: ${m.requirementsMet} of ${m.requirementsTotal}.`,
            `Uncovered requirements: ${
              e.requirements
                .filter((r) => r.status === 'Needed')
                .map((r) => r.title)
                .join(', ') || 'none'
            }.`,
            `Bookings/orders linked: ${requests.length}.`,
          ].join('\n');
          return this.ai.eventAnalysis(facts);
        }),
      )
      .subscribe({
        next: (r) => this.result.set(r),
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
