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
import { TranslatePipe } from '@ngx-translate/core';
import { Subscription, switchMap } from 'rxjs';
import { EventPlan, EventRequirement, Product } from '../../core/models';
import { aiErrorKey } from '../../core/services/ai.service';
import { AiToolsService, EventAnalysis } from '../../core/services/ai-tools.service';
import { AuthService } from '../../core/services/auth.service';
import { CatalogService, matchesText } from '../../core/services/catalog.service';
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
    MoneyPipe,
  ],
  template: `
    <section class="container page" appVoiceFill>
      <a class="back" routerLink="/ai"
        ><mat-icon class="flip">arrow_forward</mat-icon> {{ 'ai.hub.title' | translate }}</a
      >
      <h1>{{ 'ai.tools.analyzer.title' | translate }}</h1>
      <p class="muted">{{ 'ai.analyzer.intro' | translate }}</p>
      <app-voice-fill />

      @if (loaded() && !events().length) {
        <div class="empty-block">
          <mat-icon aria-hidden="true">event_note</mat-icon>
          <p>{{ 'ai.analyzer.noEvents' | translate }}</p>
          <div class="empty-actions">
            <a mat-flat-button routerLink="/events/new">{{ 'footer.planCta.start' | translate }}</a>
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
      @if (error()) {
        <p class="error">{{ error()! | translate }}</p>
      }

      @if (metrics(); as m) {
        <div class="grid2">
          <div class="panel">
            <h3>{{ 'ai.analyzer.facts' | translate }}</h3>
            <ul>
              <li>{{ 'ai.analyzer.daysLeft' | translate: { n: m.daysLeft } }}</li>
              <li>{{ 'ai.analyzer.perGuest' | translate }}: {{ m.budgetPerGuest | money }}</li>
              <li>
                {{ 'ai.analyzer.tasks' | translate: { done: m.tasksDone, total: m.tasksTotal } }}
              </li>
              <li>
                {{
                  'ai.analyzer.requirements'
                    | translate: { done: m.requirementsMet, total: m.requirementsTotal }
                }}
              </li>
              @if (budget(); as b) {
                <li>
                  {{ 'events.remaining' | translate }}: {{ b.remaining | money }} ({{
                    'ai.analyzer.usedPercent' | translate: { n: b.usedPercent }
                  }})
                </li>
              }
            </ul>
          </div>
          @if (result(); as r) {
            <div class="panel">
              <h3>
                {{ 'ai.analyzer.feasibility' | translate }}
                <span class="badge" [class]="r.feasibility">{{
                  'ai.analyzer.level.' + r.feasibility | translate
                }}</span>
              </h3>
              <p>{{ r.summary }}</p>
            </div>
          }
        </div>
      }
      @if (result(); as r) {
        <div class="grid2">
          @if (missing().length) {
            <div class="panel">
              <h3>{{ 'ai.analyzer.missing' | translate }}</h3>
              <ul class="actions-list">
                @for (q of missing(); track q.id) {
                  <li>
                    <span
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
              <div class="panel">
                <h3>{{ 'ai.analyzer.' + s | translate }}</h3>
                <ul class="actions-list">
                  @for (x of r[s]; track $index) {
                    <li>
                      <span>{{ x }}</span>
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
            <div class="panel">
              <h3>{{ 'ai.analyzer.sustainability' | translate }}</h3>
              <ul>
                @for (x of r.sustainability; track $index) {
                  <li>{{ x }}</li>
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
        <a mat-stroked-button [routerLink]="['/events', eventId()]">{{
          'ai.analyzer.openEvent' | translate
        }}</a>
      }
    </section>
  `,
  styleUrl: './ai-tool.scss',
})
export class EventAnalyzerPage implements OnInit {
  protected readonly rentOf = rentDisplay;
  private readonly ai = inject(AiToolsService);
  private readonly auth = inject(AuthService);
  private readonly planning = inject(EventPlanningService);
  private readonly catalog = inject(CatalogService);
  private readonly toast = inject(ToastService);
  private readonly categoriesApi = inject(CategoriesApiService);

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
    return this.products()
      .filter((p) => words.some((w) => matchesText(w, p.name, p.keywords)))
      .sort((a, b) => Number(b.offerType !== 'sale') - Number(a.offerType !== 'sale'))
      .slice(0, 4);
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
