import { AiToolWorkspaceComponent } from './ai-tool-workspace.component';
import { Component, computed, DestroyRef, inject, input, OnInit, signal } from '@angular/core';
import { VoiceFillDirective } from '../../shared/components/voice-fill/voice-fill.directive';
import { VoiceFillComponent } from '../../shared/components/voice-fill/voice-fill.component';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ReportDoc } from '../../core/utils/report.utils';
import {
  ReportDownloadComponent,
  reportMeta,
} from '../../shared/components/report-download/report-download.component';
import { forkJoin, map, Observable, of, Subscription, switchMap, tap } from 'rxjs';
import { Category, EventPlan, Product, ServiceItem } from '../../core/models';
import { aiErrorKey } from '../../core/services/ai.service';
import { AiToolsService } from '../../core/services/ai-tools.service';
import { AuthService } from '../../core/services/auth.service';
import { DemandAlertService } from '../../core/services/demand-alert.service';
import { canDo, EventPlanningService } from '../../core/services/event-planning.service';
import { LanguageService } from '../../core/services/language.service';
import { ToastService } from '../../core/services/toast.service';
import { CatalogService } from '../../core/services/catalog.service';
import { BudgetLine, planBudgetDetailed } from '../../core/utils/ai-budget.utils';
import { roundMoney, sumMoney } from '../../core/utils/money.utils';
import { flowErrorKey } from '../../core/utils/request.utils';
import {
  ChartCardComponent,
  ChartSeries,
} from '../../shared/components/chart-card/chart-card.component';
import { MoneyPipe } from '../../shared/pipes/money.pipe';

/**
 * مخطط الميزانية (الميزة 19). [الدليل: /ai/budget + تبويب الميزانية]
 * النموذج يقترح البنود وأوزانها فقط. الكود يوزّع الميزانية بدقة ويجد بدائل حقيقية أرخص.
 * يقبل budget و guests و type من الرابط (زر «خطّط بالذكاء الاصطناعي» في تبويب ميزانية الفعالية).
 */
@Component({
  selector: 'app-budget-planner-page',
  imports: [
    AiToolWorkspaceComponent,
    VoiceFillDirective,
    VoiceFillComponent,
    FormsModule,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
    MatSelectModule,
    TranslatePipe,
    ReportDownloadComponent,
    MoneyPipe,
    ChartCardComponent,
  ],
  template: `
    <section class="container page workspace-page numeric-workspace budget-workspace" appVoiceFill>
      <app-ai-tool-workspace tool="budget">
        <app-voice-fill />

        <form class="fields-grid" (ngSubmit)="plan()">
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>{{ 'ai.budget.total' | translate }}</mat-label>
            <input matInput type="number" min="1" [(ngModel)]="total" name="total" required />
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="small">
            <mat-label>{{ 'booking.guests' | translate }}</mat-label>
            <input matInput type="number" min="1" [(ngModel)]="guests" name="guests" required />
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="wide">
            <mat-label>{{ 'ai.room.eventType' | translate }}</mat-label>
            <input matInput [(ngModel)]="eventType" name="eventType" maxlength="60" />
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="wide">
            <mat-label>{{ 'ai.budget.notes' | translate }}</mat-label>
            <input matInput [(ngModel)]="notes" name="notes" maxlength="300" />
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="small"
            ><mat-label>{{ 'ai.budget.rentalDays' | translate }}</mat-label
            ><input
              matInput
              type="number"
              min="1"
              max="365"
              step="1"
              [(ngModel)]="rentalDays"
              name="rentalDays"
          /></mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="small"
            ><mat-label>{{ 'ai.budget.serviceHours' | translate }}</mat-label
            ><input
              matInput
              type="number"
              min="0.5"
              max="24"
              step="0.5"
              [(ngModel)]="serviceHours"
              name="serviceHours"
          /></mat-form-field>
          @if (busy()) {
            <span class="busy">
              <mat-spinner diameter="20" />
              {{ 'ai.thinking' | translate }}
              <button mat-button type="button" (click)="cancel()">
                {{ 'ai.cancel' | translate }}
              </button>
            </span>
          } @else {
            <button mat-flat-button type="submit" [disabled]="!valid()">
              <mat-icon>auto_awesome</mat-icon>
              {{ 'ai.budget.plan' | translate }}
            </button>
          }
        </form>
      </app-ai-tool-workspace>

      @if (error()) {
        <p class="error">{{ error()! | translate }}</p>
      }

      @if (lines().length) {
        @if (advice()) {
          <p class="advice">
            <mat-icon>tips_and_updates</mat-icon> <span dir="auto">{{ advice() }}</span>
          </p>
        }
        <div class="totals">
          @if (suggestedTotal() > plannedTotal()) {
            <p class="raise" role="status">
              {{
                'ai.budget.raise'
                  | translate
                    : {
                        cost: suggestedTotal() | money,
                        gap: suggestedTotal() - plannedTotal() | money,
                      }
              }}
            </p>
          }
          <span
            >{{ 'ai.budget.total' | translate }}:
            <strong>{{ plannedTotal() | money }}</strong></span
          >
          <span
            >{{ 'ai.budget.cheapest' | translate }}:
            <strong>{{ suggestedTotal() | money }}</strong></span
          >
        </div>

        <div class="layout">
          <app-chart-card
            [title]="'ai.budget.split' | translate"
            type="doughnut"
            [colors]="chartColors"
            [labels]="chartLabels()"
            [series]="chartSeries()"
          />
          <ol class="lines">
            @for (l of lines(); track $index) {
              <li>
                <div class="line-head">
                  <strong dir="auto">{{ title(l) }}</strong>
                  <span class="muted">× {{ l.quantity }}</span>
                  <span class="muted">{{
                    (l.itemType && l.itemType !== 'product'
                      ? 'listing.type.' + l.itemType
                      : l.rent
                        ? 'ai.budget.rent'
                        : 'ai.budget.buy'
                    ) | translate
                  }}</span>
                  <span class="amount">{{ l.amount | money }}</span>
                </div>
                @if (l.note) {
                  <p class="muted note" dir="auto">{{ l.note }}</p>
                }
                @if (!l.fits) {
                  <p class="stretch small">
                    {{ 'ai.budget.stretch' | translate: { gap: l.gap | money } }}
                  </p>
                }
                <ul>
                  @for (a of l.fits ? l.alternatives : l.stretch; track a.product.id) {
                    <li>
                      <a [routerLink]="a.route">{{ a.product.name }}</a>
                      <span class="muted"
                        >{{ 'ai.budget.estimatedCost' | translate }}: {{ a.total | money }}</span
                      >
                    </li>
                  }
                </ul>
              </li>
            }
          </ol>
        </div>
        <app-report-download [build]="buildReport" />
        @if (events().length) {
          <div class="panel save-plan">
            <mat-icon>event_available</mat-icon>
            <div class="grow">
              <strong>{{ 'ai.budget.saveTitle' | translate }}</strong>
              <p class="muted small">{{ 'ai.budget.saveHint' | translate }}</p>
            </div>
            <mat-form-field appearance="outline" subscriptSizing="dynamic">
              <mat-label>{{ 'ai.analyzer.event' | translate }}</mat-label>
              <mat-select [(ngModel)]="targetEvent" name="targetEvent">
                @for (e of events(); track e.id) {
                  <mat-option [value]="e.id">{{ e.name }}</mat-option>
                }
              </mat-select>
            </mat-form-field>
            @if (savedTo(); as id) {
              <a mat-stroked-button [routerLink]="['/events', id, 'budget']">
                <mat-icon>check</mat-icon>{{ 'ai.budget.openEvent' | translate }}
              </a>
            } @else {
              <button mat-flat-button [disabled]="!targetEvent || saving()" (click)="savePlan()">
                <mat-icon>save</mat-icon>{{ 'ai.budget.save' | translate }}
              </button>
            }
          </div>
        }
        <p class="muted small">{{ 'ai.budget.disclaimer' | translate }}</p>
      } @else if (done()) {
        <p class="muted">{{ 'ai.budget.empty' | translate }}</p>
      }
    </section>
  `,
  styleUrls: ['./ai-tool.scss', './ai-workspace-fields.scss'],
  styles: `
    .save-plan {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-3);
    }
    .save-plan .grow {
      flex: 1 1 220px;
    }
    .save-plan p {
      margin: 0;
    }
    .back {
      display: inline-flex;
      align-items: center;
      gap: var(--space-1);
      color: var(--primary);
      text-decoration: none;
    }
    .muted {
      color: var(--muted);
    }
    .small {
      font-size: var(--fs-sm);
    }
    .controls {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-3);
      margin: var(--space-4) 0;
    }
    .controls .small {
      width: 120px;
    }
    .controls .wide {
      flex: 1;
      min-width: 220px;
    }
    .busy {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2);
      color: var(--muted);
    }
    .error {
      color: var(--danger);
    }
    .advice {
      display: flex;
      gap: var(--space-2);
      padding: var(--space-3);
      border-radius: var(--radius-sm);
      background: var(--primary-soft);
    }
    .totals {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-5);
      margin: var(--space-3) 0;
    }
    .raise {
      margin: 0;
      color: var(--primary);
      font-weight: 600;
    }
    .stretch {
      margin: 2px 0;
      color: var(--primary);
    }
    .layout {
      display: grid;
      grid-template-columns: minmax(min(100%, 260px), 1fr) minmax(0, 2fr);
      gap: var(--space-4);
      align-items: start;
    }
    @media (max-width: 800px) {
      .layout {
        grid-template-columns: 1fr;
      }
    }
    .lines {
      margin: 0;
      padding-inline-start: var(--space-5);
      display: grid;
      gap: var(--space-3);
    }
    .line-head {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: var(--space-2);
    }
    .amount {
      margin-inline-start: auto;
      font-weight: 700;
      color: var(--primary);
    }
    .note {
      margin: 2px 0;
    }
    .lines ul {
      list-style: none;
      padding: 0;
      margin: var(--space-1) 0 0;
      display: grid;
      gap: 2px;
    }
    .lines ul li {
      display: flex;
      justify-content: space-between;
      gap: var(--space-2);
    }
    .lines a {
      color: var(--primary);
      text-decoration: none;
    }
  `,
})
export class BudgetPlannerPage implements OnInit {
  private readonly ai = inject(AiToolsService);
  private readonly catalogService = inject(CatalogService);
  private readonly auth = inject(AuthService);
  private readonly planning = inject(EventPlanningService);
  private readonly toast = inject(ToastService);
  private readonly demand = inject(DemandAlertService);
  private readonly language = inject(LanguageService);
  private readonly translate = inject(TranslateService);

  /** ?event= من تبويب الميزانية: الفعالية المختارة للحفظ. */
  readonly event = input<string>();
  /** الفعاليات التي يحق للمستخدم تعديل ميزانيتها (مالك أو محرر بصلاحية manage). */
  protected readonly events = signal<EventPlan[]>([]);
  protected targetEvent: string | null = null;
  protected readonly saving = signal(false);
  protected readonly savedTo = signal<string | null>(null);

  /** من الرابط (?budget=&guests=&type=). */
  readonly budget = input<string>();
  readonly guestsParam = input<string>(undefined, { alias: 'guests' });
  readonly type = input<string>();

  protected total: number | null = null;
  protected guests: number | null = null;
  protected eventType = '';
  protected notes = '';
  protected rentalDays = 1;
  protected serviceHours = 4;

  protected readonly busy = signal(false);
  protected readonly done = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly advice = signal('');
  protected readonly lines = signal<BudgetLine[]>([]);

  protected readonly plannedTotal = computed(() => sumMoney(this.lines().map((l) => l.amount)));
  /** إجمالي ما نقترحه: الأرخص الداخل في الحصة، وإلا أقرب خيار أعلى منها. */
  protected readonly suggestedTotal = computed(() =>
    sumMoney(this.lines().map((l) => l.alternatives[0]?.total ?? l.cheapestOption?.total ?? 0)),
  );
  // ألوان متمايزة في الوضعين؛ --primary قريب من الأبيض في الداكن فيبدو شريحة فارغة.
  protected readonly chartColors = ['--accent', '--info', '--success', '--warning', '--danger'];
  /** تقرير PDF: الميزانية والتوزيع، وكل بند مع حصته وخياراته الحقيقية، وتنبيه رفع الميزانية. */
  protected readonly buildReport = (): ReportDoc | null => {
    const ls = this.lines();
    if (!ls.length) return null;
    const t = (k: string, o?: Record<string, unknown>) => this.translate.instant(k, o) as string;
    const fmt = (n: number) => new MoneyPipe().transform(n) as string;
    const blocks: ReportDoc['blocks'] = [
      {
        type: 'stats',
        items: [
          { label: t('ai.budget.total'), value: fmt(this.plannedTotal()) },
          {
            label: t('ai.budget.cheapest'),
            value: fmt(this.suggestedTotal()),
            tone: this.suggestedTotal() > this.plannedTotal() ? 'warn' : 'good',
          },
          { label: t('booking.guests'), value: String(this.guests ?? '—') },
        ],
      },
    ];
    if (this.advice()) blocks.push({ type: 'text', text: this.advice(), tone: 'info' });
    if (this.suggestedTotal() > this.plannedTotal())
      blocks.push({
        type: 'text',
        tone: 'warn',
        text: t('ai.budget.raise', {
          cost: fmt(this.suggestedTotal()),
          gap: fmt(this.suggestedTotal() - this.plannedTotal()),
        }),
      });
    blocks.push({
      type: 'bars',
      title: t('ai.budget.split'),
      items: ls.map((l) => ({ label: this.title(l), value: l.amount, text: fmt(l.amount) })),
    });
    blocks.push({
      type: 'table',
      head: [
        t('ai.room.col.item'),
        t('ai.room.col.qty'),
        t('ai.contract.col.amount'),
        t('ai.room.col.products'),
      ],
      rows: ls.map((l) => {
        const opts = l.fits ? l.alternatives : l.stretch;
        return [
          l.note ? `${this.title(l)} (${l.note})` : this.title(l),
          String(l.quantity),
          fmt(l.amount),
          [
            ...(l.fits ? [] : [t('ai.budget.stretch', { gap: fmt(l.gap) })]),
            ...opts.map((a) => `${a.product.name} · ${fmt(a.total)}`),
          ].join('\n') || '—',
        ];
      }),
    });
    blocks.push({ type: 'text', text: t('ai.budget.disclaimer') });
    return {
      fileName: t('ai.tools.budget.title'),
      title: t('ai.tools.budget.title'),
      subtitle:
        [this.eventType.trim(), this.guests ? `${this.guests}` : ''].filter(Boolean).join(' · ') ||
        undefined,
      ...reportMeta(this.translate),
      blocks,
    };
  };

  protected readonly chartLabels = computed(() => this.lines().map((l) => this.title(l)));
  protected readonly chartSeries = computed<ChartSeries[]>(() => [
    { label: '', data: this.lines().map((l) => l.amount) },
  ]);

  private catalog: { products: Product[]; services: ServiceItem[]; categories: Category[] } | null =
    null;
  private running?: Subscription;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.running?.unsubscribe());
  }

  ngOnInit(): void {
    const b = Number(this.budget());
    const g = Number(this.guestsParam());
    if (b > 0) this.total = roundMoney(b);
    if (g > 0) this.guests = Math.round(g);
    if (this.type()) this.eventType = this.type()!;
    const user = this.auth.currentUser();
    if (user) {
      this.planning.visibleTo(user).subscribe((list) => {
        this.events.set(list.filter((x) => canDo(x.role, 'manage')).map((x) => x.event));
        const id = this.event();
        if (id && this.events().some((e) => e.id === id)) this.targetEvent = id;
      });
    }
  }

  /** يحفظ التوزيع في الفعالية (يستبدل أي توزيع سابق). */
  protected savePlan(): void {
    const user = this.auth.currentUser();
    const id = this.targetEvent;
    if (!user || !id || this.saving()) return;
    const plan = this.lines().map((l) => ({
      item: l.item,
      quantity: l.quantity,
      amount: l.amount,
      rent: l.rent,
      itemType: l.itemType ?? 'product',
      ...(l.note ? { note: l.note } : {}),
    }));
    this.saving.set(true);
    this.planning
      .mutate(id, user, 'manage', () => ({ budgetPlan: plan }))
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.savedTo.set(id);
          this.toast.success('ai.budget.saved');
        },
        error: (err: unknown) => {
          this.saving.set(false);
          this.toast.error(flowErrorKey(err));
        },
      });
  }

  protected valid(): boolean {
    return (
      Number.isFinite(Number(this.total)) &&
      Number(this.total) > 0 &&
      Number(this.total) <= 10000000 &&
      Number.isInteger(Number(this.guests)) &&
      Number(this.guests) > 0 &&
      Number.isInteger(this.rentalDays) &&
      this.rentalDays >= 1 &&
      this.rentalDays <= 365 &&
      this.serviceHours >= 0.5 &&
      this.serviceHours <= 24
    );
  }

  protected plan(): void {
    if (!this.valid() || this.busy()) return;
    const total = roundMoney(Number(this.total));
    const guests = Math.round(Number(this.guests));
    const hours = this.serviceHours;
    const days = this.rentalDays;
    this.busy.set(true);
    this.error.set(null);
    this.running = this.loadCatalog()
      .pipe(
        switchMap((catalog) =>
          this.ai
            .budgetLines(this.eventType.trim(), guests, this.notes.trim(), catalog.categories)
            .pipe(
              tap((res) => {
                this.advice.set(res.advice);
                const result = planBudgetDetailed(
                  total,
                  res.lines,
                  catalog.products,
                  catalog.categories,
                  catalog.services,
                  { guests, hours, days },
                );
                this.lines.set(result.lines);
                // ما لا نملكه لا يُعرض للعميل: يُبلَّغ به الأدمن بصمت.
                if (result.unmatched.length)
                  this.demand.report({
                    query: [this.eventType.trim(), this.notes.trim()].filter(Boolean).join(' - '),
                    missing: result.unmatched.map((l) => l.item),
                    kind: 'missing',
                    quantity: guests,
                  });
                this.savedTo.set(null);
                this.done.set(true);
              }),
            ),
        ),
      )
      .subscribe({
        error: (err: unknown) => {
          this.busy.set(false);
          this.error.set(aiErrorKey(err));
        },
        complete: () => this.busy.set(false),
      });
  }

  /**
   * عنوان البند. النموذج المحلي قد يردّ بالإنجليزية رغم تعليمات اللغة،
   * فإن كانت الواجهة عربية والاسم بلا حروف عربية نعرض نوع البند بالعربية (قاعة/خدمة/تموين).
   */
  protected title(l: BudgetLine): string {
    if (this.language.lang() !== 'ar' || /[\u0600-\u06FF]/.test(l.item)) return l.item;
    return l.itemType && l.itemType !== 'product'
      ? this.translate.instant('listing.type.' + l.itemType)
      : l.item;
  }

  protected cancel(): void {
    this.running?.unsubscribe();
    this.busy.set(false);
  }

  private loadCatalog(): Observable<{
    products: Product[];
    services: ServiceItem[];
    categories: Category[];
  }> {
    if (this.catalog) return of(this.catalog);
    return forkJoin({
      products: this.catalogService.products(),
      service: this.catalogService.services('service'),
      venue: this.catalogService.services('venue'),
      catering: this.catalogService.services('catering'),
    }).pipe(
      map((c) => ({
        products: c.products.items,
        services: [...c.service.items, ...c.venue.items, ...c.catering.items],
        categories: [
          ...c.products.categories,
          ...c.service.categories,
          ...c.venue.categories,
          ...c.catering.categories,
        ],
      })),
      tap((c) => (this.catalog = c)),
    );
  }
}
