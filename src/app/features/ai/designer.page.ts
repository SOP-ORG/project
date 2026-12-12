import { Component, computed, DestroyRef, inject, input, signal } from '@angular/core';
import { VoiceFillDirective } from '../../shared/components/voice-fill/voice-fill.directive';
import { VoiceFillComponent } from '../../shared/components/voice-fill/voice-fill.component';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ReportDoc } from '../../core/utils/report.utils';
import { ReportDownloadComponent, reportMeta } from '../../shared/components/report-download/report-download.component';
import { forkJoin, map, Observable, of, Subscription, switchMap, tap } from 'rxjs';
import { Category, Product, ServiceItem } from '../../core/models';
import { aiErrorKey, stripDataUrl } from '../../core/services/ai.service';
import { AiToolsService, EventDesign } from '../../core/services/ai-tools.service';
import { OrdersApiService, RentalsApiService } from '../../core/services/api';
import { availableForPeriod, availableForSale } from '../../core/services/availability.service';
import { CartService } from '../../core/services/cart.service';
import { CatalogService } from '../../core/services/catalog.service';
import { DemandAlertService } from '../../core/services/demand-alert.service';
import { pricingSnapshotOf } from '../../core/services/pricing.service';
import { ToastService } from '../../core/services/toast.service';
import { BudgetLineRaw, CatalogMatch, matchCatalogLines } from '../../core/utils/ai-budget.utils';
import { layoutRoom, RoomLayout } from '../../core/utils/ai-layout.utils';
import { addDays, todayLocal } from '../../core/utils/date.utils';
import { explicitPeriod, isEvening, rentOnly } from '../../core/utils/ai-facts.utils';
import { RefinedLine, refineDesignLines, refineTips } from '../../core/utils/designer.utils';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { RequirementsDraftComponent } from '../../shared/components/requirements-draft/requirements-draft.component';
import { FloorPlanComponent } from './floor-plan.component';
import { loadAndDownscale } from './image-load';
import { canRent, rentDisplay } from '../../core/utils/rent-price.utils';

type DesignLine = RefinedLine & {
  /** خدمات أو قاعات أو تموين حقيقية من الموقع. */
  services: ServiceItem[];
  /** أول خيار حقيقي: هو ما يُربط بالفعالية كاقتراح. */
  first: CatalogMatch['options'][number];
};

/**
 * مصمم الفعالية (الميزة 1). وصف حر وصورة اختيارية للمكان ← فكرة وألوان ومناطق توزيع
 * وقائمة احتياجات بالكميات، ولكل بند منتجات حقيقية تُضاف للسلة مباشرة. [الدليل: /ai/designer]
 * محسّن التوزيع: أبعاد القاعة + مناطق النموذج ← مخطط SVG يحسبه الكود (ai-layout.utils).
 */
@Component({
  selector: 'app-designer-page',
  imports: [
    VoiceFillDirective,
    VoiceFillComponent,
    FormsModule,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
    TranslatePipe,
    ReportDownloadComponent,
    MoneyPipe,
    RequirementsDraftComponent,
    FloorPlanComponent,
  ],
  template: `
    <section class="container page designer-studio" appVoiceFill>
      <a class="back" routerLink="/ai"
        ><mat-icon class="flip">arrow_forward</mat-icon> {{ 'ai.hub.title' | translate }}</a
      >
      <header class="studio-heading"><div class="studio-symbol" aria-hidden="true"><mat-icon>auto_awesome</mat-icon></div><div><h1>{{ 'ai.tools.designer.title' | translate }}</h1>
      <p class="muted">{{ 'ai.designer.intro' | translate }}</p>
      </div></header>
      <div class="brief">

      <form class="fields-grid" (submit)="$event.preventDefault(); design()">
        <mat-form-field appearance="outline" subscriptSizing="dynamic" class="grow">
          <mat-label>{{ 'ai.designer.describe' | translate }}</mat-label>
          <textarea
            matInput
            rows="3"
            [(ngModel)]="description"
            name="description"
            maxlength="600"
            [placeholder]="'ai.designer.placeholder' | translate"
          ></textarea>
        </mat-form-field>
        <mat-form-field appearance="outline" subscriptSizing="dynamic" class="narrow">
          <mat-label>{{ 'booking.guests' | translate }}</mat-label>
          <input matInput type="number" min="1" [(ngModel)]="guests" name="guests" />
        </mat-form-field>
        <mat-form-field appearance="outline" subscriptSizing="dynamic"
          ><mat-label>{{ 'ai.room.eventType' | translate }}</mat-label
          ><input matInput [(ngModel)]="eventType" name="eventType" maxlength="60"
        /></mat-form-field>
        <mat-form-field appearance="outline" subscriptSizing="dynamic"
          ><mat-label>{{ 'ai.designer.preferredStyle' | translate }}</mat-label
          ><input matInput [(ngModel)]="preferredStyle" name="preferredStyle" maxlength="100"
        /></mat-form-field>
        <mat-form-field appearance="outline" subscriptSizing="dynamic"
          ><mat-label>{{ 'ai.designer.designBudget' | translate }}</mat-label
          ><input
            matInput
            type="number"
            min="1"
            max="10000000"
            [(ngModel)]="designBudget"
            name="designBudget"
        /></mat-form-field>
        <div class="brief-tools"><app-voice-fill /><label class="upload">
          <input type="file" accept="image/*" (change)="pick($event)" class="file-input" />
          <mat-icon>add_a_photo</mat-icon>
          {{ (image() ? 'ai.room.change' : 'ai.designer.photo') | translate }}
        </label>
        @if (image(); as src) {
          <span class="thumb">
            <img [src]="src" [alt]="'ai.room.photoAlt' | translate" />
            <button
              mat-icon-button
              type="button"
              [attr.aria-label]="'listing.delete' | translate"
              (click)="image.set(null)"
            >
              <mat-icon>close</mat-icon>
            </button>
          </span>
        }
        </div>
        @if (busy()) {
          <span class="busy">
            <mat-spinner diameter="20" />{{ 'ai.thinking' | translate }}
            <button mat-button type="button" (click)="cancel()">
              {{ 'ai.cancel' | translate }}
            </button>
          </span>
        } @else {
          <button mat-flat-button type="submit" [disabled]="!validDesign()">
            <mat-icon>auto_awesome</mat-icon>{{ 'ai.designer.go' | translate }}
          </button>
        }
      </form></div>

      @if (error()) {
        <p class="error">{{ error()! | translate }}</p>
      }

      @if (result(); as r) {
        <section class="result-workspace">
        <header class="result-heading"><div><span class="result-kicker"><mat-icon>auto_awesome</mat-icon> {{ 'ai.tools.designer.title' | translate }}</span><h2>{{ r.theme }}</h2></div><span class="guest-summary">{{ guestCount() }} {{ 'booking.guests' | translate }}</span></header>
        <nav class="result-tabs" [attr.aria-label]="'ai.tools.designer.title' | translate">
          <button type="button" [class.active]="resultTab() === 'theme'" [attr.aria-pressed]="resultTab() === 'theme'" (click)="resultTab.set('theme')"><mat-icon>palette</mat-icon>{{ 'ai.designer.theme' | translate }}</button>
          <button type="button" [class.active]="resultTab() === 'floor'" [attr.aria-pressed]="resultTab() === 'floor'" (click)="resultTab.set('floor')"><mat-icon>grid_on</mat-icon>{{ 'ai.designer.floorPlan' | translate }}</button>
          <button type="button" [class.active]="resultTab() === 'needs'" [attr.aria-pressed]="resultTab() === 'needs'" (click)="resultTab.set('needs')"><mat-icon>checklist</mat-icon>{{ 'ai.designer.needs' | translate }} <span class="tab-count">{{ lines().length }}</span></button>
        </nav>
        <div class="grid2 design-results" [hidden]="resultTab() !== 'theme'">
          <div class="panel moodboard">
            <h2>{{ 'ai.designer.theme' | translate }}</h2>
            <p class="highlight">{{ r.theme }}</p>
            @if (r.colors.length) {
              <div class="chips">
                @for (c of r.colors; track c) {
                  <span class="chip color">
                    @if (hexOf(c); as hex) {
                      <span class="swatch" [style.background]="hex" aria-hidden="true"></span>
                    }
                    {{ colorName(c) }}
                  </span>
                }
              </div>
            }
          </div>
          <div class="panel">
            <h2>{{ 'ai.designer.layout' | translate }}</h2>
            <p>{{ r.layout }}</p>
            @if (r.tips.length) {
              <ul>
                @for (t of r.tips; track t) {
                  <li>{{ t }}</li>
                }
              </ul>
            }
          </div>
        </div>

        <!-- محسّن توزيع القاعة: الأبعاد من المستخدم، والمخطط يحسبه الكود -->
        <div class="panel floor-panel" [hidden]="resultTab() !== 'floor'">
          <h2>{{ 'ai.designer.floorPlan' | translate }}</h2>
          <p class="muted small">{{ 'ai.designer.floorHint' | translate }}</p>
          <div class="floor-workspace"><div class="fields-grid compact">
            <mat-form-field appearance="outline" subscriptSizing="dynamic" class="narrow">
              <mat-label>{{ 'ai.designer.width' | translate }}</mat-label>
              <input
                matInput
                type="number"
                min="4"
                max="200"
                [ngModel]="widthM()"
                (ngModelChange)="widthM.set($event)"
                name="w"
              />
            </mat-form-field>
            <mat-form-field appearance="outline" subscriptSizing="dynamic" class="narrow">
              <mat-label>{{ 'ai.designer.length' | translate }}</mat-label>
              <input
                matInput
                type="number"
                min="4"
                max="200"
                [ngModel]="lengthM()"
                (ngModelChange)="lengthM.set($event)"
                name="l"
              />
            </mat-form-field>
            <mat-form-field appearance="outline" subscriptSizing="dynamic" class="narrow">
              <mat-label>{{ 'ai.designer.aisleWidth' | translate }}</mat-label>
              <input
                matInput
                type="number"
                min="1.2"
                max="3"
                step="0.1"
                [ngModel]="aisleWidth()"
                (ngModelChange)="aisleWidth.set($event)"
                name="aisle"
              />
            </mat-form-field>
            <mat-form-field appearance="outline" subscriptSizing="dynamic" class="narrow">
              <mat-label>{{ 'ai.designer.accessiblePlaces' | translate }}</mat-label>
              <input
                matInput
                type="number"
                min="0"
                max="20"
                step="1"
                [ngModel]="accessiblePlaces()"
                (ngModelChange)="accessiblePlaces.set($event)"
                name="accessible"
              />
            </mat-form-field>
          </div>
          <div class="floor-preview"><app-floor-plan [zones]="r.zones" [plan]="plan()" [guests]="guestCount()" /></div></div>
        </div>

        @if (lines().length) {
        <div class="panel needs-panel" [hidden]="resultTab() !== 'needs'">
          <h2>{{ 'ai.designer.needs' | translate }}</h2>
          <div class="controls">
            <mat-form-field appearance="outline" subscriptSizing="dynamic" class="narrow">
              <mat-label>{{ 'ai.designer.eventDate' | translate }}</mat-label>
              <input
                matInput
                type="date"
                [min]="minRentDate"
                [(ngModel)]="eventDate"
                name="eventDate"
              />
            </mat-form-field>
            <span class="muted small">{{ 'ai.designer.dateHint' | translate }}</span>
          </div>
          <ol>
            @for (l of lines(); track $index; let i = $index) {
              <li><details [open]="i === 0"><summary>
                <strong>{{ l.item }}</strong> × {{ l.quantity }}
                <!-- تأجير/شراء يخص المعدات فقط، لا الخدمات والقاعات والضيافة -->
                @if (!l.itemType || l.itemType === 'product') {
                  <span class="muted"
                    >· {{ (l.rent ? 'ai.budget.rent' : 'ai.budget.buy') | translate }}</span
                  >
                }
                <mat-icon class="need-chevron">expand_more</mat-icon></summary><div class="need-body">
                @if (l.assumption; as a) {
                  <div class="muted small">{{ a.key | translate: a.params }}</div>
                }
                @if (l.note) {
                  <div class="muted small">{{ l.note }}</div>
                }
                @if (l.products.length) {
                  <ul class="products">
                    @for (p of l.products; track p.id) {
                      <li>
                        <a [routerLink]="['/products', p.id]">{{ p.name }}</a>
                        <span class="buy">
                          <span class="muted">
                            @if (l.rent && rentOf(p); as rp) {
                              {{ rp.amount | money }} {{ rp.unit | translate }}
                            } @else if (p.salePrice) {
                              {{ p.salePrice | money }}
                            }
                          </span>
                          @if (added().has(i + ':' + p.id)) {
                            <span class="added"
                              ><mat-icon>check</mat-icon
                              >{{ 'ai.designer.inCart' | translate }}</span
                            >
                          } @else {
                            <button
                              mat-stroked-button
                              type="button"
                              [disabled]="adding() === p.id"
                              (click)="addToCart(l, p, i)"
                            >
                              <mat-icon>add_shopping_cart</mat-icon
                              >{{ 'ai.designer.addToCart' | translate }}
                            </button>
                          }
                        </span>
                      </li>
                    }
                  </ul>
                }
                @if (l.services.length) {
                  <ul class="products">
                    @for (sv of l.services; track sv.id) {
                      <li>
                        <a [routerLink]="[serviceRoot(sv), sv.id]">{{ sv.name }}</a>
                        <span class="muted">{{ sv.basePrice | money }}</span>
                      </li>
                    }
                  </ul>
                }
              </div></details></li>
            }
          </ol>
          @if (added().size) {
            <a mat-flat-button routerLink="/cart">
              <mat-icon>shopping_cart</mat-icon>{{ 'ai.designer.toCart' | translate }}
            </a>
          }
        </div>
        }
        </section><div class="studio-actions"><div class="action-bar"><app-report-download [build]="buildReport" />
        <a mat-stroked-button routerLink="/ai/budget" [queryParams]="{ guests, event: event() }">
          <mat-icon>savings</mat-icon>{{ 'ai.designer.toBudget' | translate }}
        </a></div><app-requirements-draft [draft]="requirementDraft()" [eventId]="event()" /></div>
      }
    </section>
  `,
  styleUrls: ['./ai-tool.scss', './designer.page.scss'],
})
export class DesignerPage {
  protected readonly rentOf = rentDisplay;
  readonly event = input<string>();
  private readonly ai = inject(AiToolsService);
  private readonly catalogService = inject(CatalogService);
  private readonly cart = inject(CartService);
  private readonly toast = inject(ToastService);
  private readonly rentalsApi = inject(RentalsApiService);
  private readonly ordersApi = inject(OrdersApiService);
  private readonly i18n = inject(TranslateService);
  private readonly demand = inject(DemandAlertService);

  /** تقرير PDF: الفكرة والألوان وتوزيع القاعة (مع صورة المخطط) وقائمة الاحتياجات بمنتجاتها. */
  protected readonly buildReport = async (): Promise<ReportDoc | null> => {
    const r = this.result();
    if (!r) return null;
    const t = (k: string) => this.i18n.instant(k) as string;
    const blocks: ReportDoc['blocks'] = [
      { type: 'text', title: t('ai.designer.theme'), text: r.theme, tone: 'info' },
    ];
    if (r.colors.length) blocks.push({ type: 'list', title: t('ai.designer.colors'), items: r.colors.map((c) => this.colorName(c)) });
    blocks.push({ type: 'text', title: t('ai.designer.layout'), text: r.layout });
    if (r.tips.length) blocks.push({ type: 'list', title: t('ai.layout.tips'), items: r.tips });
    const el = document.querySelector('app-floor-plan') as HTMLElement | null;
    if (el && this.plan()) {
      const previousTab = this.resultTab();
      const panel = el.closest<HTMLElement>('.floor-panel');
      const wasHidden = panel?.hidden ?? false;
      if (panel) panel.hidden = false;
      try {
        const html2canvas = (await import('html2canvas')).default;
        const canvas = await html2canvas(el, { scale: 2, backgroundColor: '#ffffff', logging: false });
        blocks.push({ type: 'image', title: t('ai.designer.floorPlan'), src: canvas.toDataURL('image/png') });
      } catch {
        // التقرير يبقى مفيداً بدون صورة المخطط.
      } finally {
        if (panel) panel.hidden = this.resultTab() === previousTab ? wasHidden : this.resultTab() !== 'floor';
      }
    }
    blocks.push({
      type: 'table',
      title: t('ai.designer.needs'),
      head: [t('ai.room.col.item'), t('ai.room.col.qty'), t('ai.room.col.products')],
      rows: this.lines().map((l) => [
        l.note ? `${l.item} (${l.note})` : l.item,
        String(l.quantity),
        [
          ...l.products.map((p) => {
            const rp = l.rent ? rentDisplay(p) : null;
            return `${p.name} (${rp ? `${rp.amount} ${this.i18n.instant(rp.unit)}` : (p.salePrice ?? '—')})`;
          }),
          ...l.services.map((sv) => `${sv.name} (${sv.basePrice})`),
        ].join('، '),
      ]),
    });
    return {
      fileName: t('ai.tools.designer.title'),
      title: t('ai.tools.designer.title'),
      subtitle: [this.eventType, this.guests ? `${this.guests}` : ''].filter(Boolean).join(' · ') || undefined,
      ...reportMeta(this.i18n),
      blocks,
    };
  };

  protected description = '';
  protected guests = 50;
  protected eventType = '';
  protected preferredStyle = '';
  protected designBudget: number | null = null;
  protected validDesign(): boolean {
    return (
      this.description.trim().length >= 10 &&
      Number.isInteger(this.guests) &&
      this.guests > 0 &&
      this.guests <= 5000 &&
      (this.designBudget === null ||
        (Number.isFinite(this.designBudget) &&
          this.designBudget > 0 &&
          this.designBudget <= 10000000))
    );
  }
  protected readonly image = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly resultTab = signal<'theme' | 'floor' | 'needs'>('theme');
  protected readonly result = signal<EventDesign | null>(null);
  protected readonly lines = signal<DesignLine[]>([]);
  protected readonly requirementDraft = computed(() =>
    this.lines().map((l) => {
      const f = l.first.product;
      const isService = 'basePrice' in f;
      return {
        title: l.item,
        quantity: l.quantity,
        categoryId: f.categoryId,
        item: {
          type: isService ? (f as ServiceItem).type : ('product' as const),
          id: f.id,
          name: f.name,
          ...(f.images?.[0] ? { image: f.images[0] } : {}),
        },
      };
    }),
  );

  // ===== محسّن التوزيع: الأبعاد بالمتر، والمخطط يُعاد حسابه فور تغييرها =====
  protected readonly widthM = signal<number | null>(null);
  protected readonly lengthM = signal<number | null>(null);
  protected readonly aisleWidth = signal(1.5);
  protected readonly accessiblePlaces = signal(2);
  /** عدد الضيوف الذي صُمّم عليه الاقتراح (لا يتغير بتعديل الحقل بعده). */
  protected readonly guestCount = signal(50);
  protected readonly plan = computed<RoomLayout | null>(() => {
    const r = this.result();
    const w = Number(this.widthM());
    const l = Number(this.lengthM());
    if (
      !r ||
      !(w >= 4 && w <= 200) ||
      !(l >= 4 && l <= 200) ||
      !(this.aisleWidth() >= 1.2 && this.aisleWidth() <= 3) ||
      !Number.isInteger(this.accessiblePlaces()) ||
      this.accessiblePlaces() < 0 ||
      this.accessiblePlaces() > 20
    )
      return null;
    return layoutRoom(w, l, r.zones, this.guestCount(), {
      aisleWidth: this.aisleWidth(),
      accessiblePlaces: this.accessiblePlaces(),
    });
  });

  // ===== السلة: التأجير ليوم الفعالية (من الغد على الأقل، مثل صفحة المنتج) =====
  protected readonly minRentDate = addDays(todayLocal(), 1);
  protected eventDate = '';
  protected readonly added = signal(new Set<string>());
  protected readonly adding = signal<string | null>(null);

  /** لون النموذج «الاسم #rrggbb»: الرمز للعيّنة، والاسم للنص (أو الرمز إن لم يكن اسم). */
  protected hexOf(color: string): string | null {
    return color.match(/#(?:[0-9a-f]{6}|[0-9a-f]{3})\b/i)?.[0] ?? null;
  }
  protected colorName(color: string): string {
    const name = color.replace(/#(?:[0-9a-f]{6}|[0-9a-f]{3})\b/i, '').trim();
    return name || color.trim();
  }

  /** سطر خدمة أو قاعة أو ضيافة: رابط قائمتها (المصمم يطابق المنتجات فقط). */
  protected serviceRoot(s: ServiceItem): string {
    return { service: '/services', venue: '/venues', catering: '/catering' }[s.type];
  }

  private catalog: { products: Product[]; services: ServiceItem[]; categories: Category[] } | null =
    null;
  private running?: Subscription;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.running?.unsubscribe());
  }

  protected async pick(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      this.error.set('ai.room.notImage');
      return;
    }
    try {
      this.image.set(await loadAndDownscale(file));
      this.error.set(null);
    } catch {
      this.error.set('ai.room.notImage');
    }
  }

  protected design(): void {
    if (this.busy() || !this.validDesign()) return;
    const guests = Math.max(1, Math.round(Number(this.guests)));
    const image = this.image();
    // وقائع صريحة في الوصف يستخرجها الكود: التاريخ يملأ حقله، والمساء والتأجير فقط قيود.
    const text = `${this.description} ${this.eventType}`;
    const facts = {
      date: explicitPeriod(text, todayLocal())?.start ?? null,
      evening: isEvening(text),
      rentOnly: rentOnly(text),
    };
    if (facts.date && facts.date >= this.minRentDate && !this.eventDate) this.eventDate = facts.date;
    this.busy.set(true);
    this.error.set(null);
    this.running = this.loadCatalog()
      .pipe(
        switchMap((catalog) =>
          this.ai
            .eventDesign(
              this.description.trim(),
              guests,
              catalog.categories,
              image ? stripDataUrl(image) : undefined,
              {
                eventType: this.eventType.trim(),
                style: this.preferredStyle.trim(),
                budget: this.designBudget,
                date: facts.date,
                evening: facts.evening,
                rentOnly: facts.rentOnly,
              },
            )
            .pipe(
              tap((r) => {
                this.guestCount.set(guests);
                this.added.set(new Set());
                this.resultTab.set('theme');
                this.result.set({ ...r, tips: refineTips(r.tips, facts) });
                // ما ليس في الموقع لا يُعرض للعميل: يُبلَّغ به الأدمن بصمت.
                const m = matchCatalogLines(
                  r.lines.map((l) =>
                    facts.rentOnly && (!l.itemType || l.itemType === 'product')
                      ? { ...l, rent: true }
                      : l,
                  ),
                  catalog.products,
                  catalog.categories,
                  catalog.services,
                  { guests },
                );
                this.lines.set(
                  refineDesignLines(
                    m.matched.map(({ line, rent, options }) => ({
                      ...line,
                      rent,
                      first: options[0],
                      products: options
                        .filter((o) => !('basePrice' in o.product))
                        .slice(0, 3)
                        .map((o) => o.product as Product),
                      services: options
                        .filter((o) => 'basePrice' in o.product)
                        .slice(0, 3)
                        .map((o) => o.product as ServiceItem),
                    })),
                    { guests, evening: facts.evening, rentOnly: facts.rentOnly },
                  ),
                );
                if (m.unmatched.length)
                  this.demand.report({
                    query: [this.eventType.trim(), this.description.trim()]
                      .filter(Boolean)
                      .join(' - '),
                    missing: m.unmatched.map((l) => l.item),
                    kind: 'missing',
                    quantity: guests,
                  });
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
   * يضيف المنتج للسلة بكمية البند (أو المتاح إن كان أقل). التأجير ليوم الفعالية،
   * والشراء إن كان المنتج لا يؤجَّر. نفس فحوص صفحة المنتج: المتاح ناقص ما في السلة.
   */
  protected addToCart(l: DesignLine, p: Product, index: number): void {
    const rent = l.rent && canRent(p);
    const buy = !rent && p.offerType !== 'rent' && !!p.salePrice;
    const date = this.eventDate;
    if (!rent && !buy) {
      this.toast.error('ai.designer.notAvailable');
      return;
    }
    if (rent && (!date || date < this.minRentDate)) {
      this.toast.error('ai.designer.needDate');
      return;
    }
    this.adding.set(p.id);
    forkJoin({
      rentals: this.rentalsApi.getAll({ productId: p.id }),
      orders: this.ordersApi.getAll({ companyId: p.companyId }),
    }).subscribe({
      next: ({ rentals, orders }) => {
        this.adding.set(null);
        const available = rent
          ? availableForPeriod(p, rentals, orders, date, date)
          : availableForSale(p, rentals, orders);
        const key = rent ? `rent:${p.id}:${date}:${date}` : `buy:${p.id}`;
        const inCart = this.cart.items().find((i) => i.key === key)?.quantity ?? 0;
        const quantity = Math.min(l.quantity, available - inCart);
        if (quantity < 1) {
          this.toast.error('validation.maxQuantity', { max: Math.max(0, available - inCart) });
          return;
        }
        const base = {
          productId: p.id,
          companyId: p.companyId,
          name: p.name,
          image: p.images[0],
          quantity,
          deliveryCompanyIds: p.deliveryCompanyIds,
          setupFee: p.setupFee ?? 0,
        };
        this.cart.add(
          rent
            ? {
                ...base,
                kind: 'rent',
                startDate: date,
                endDate: date,
                pricing: pricingSnapshotOf(p),
              }
            : { ...base, kind: 'buy', unitPrice: p.salePrice!, setup: false },
        );
        // لكل بند علامته: نفس المنتج قد يظهر تحت بندين (تأجير لأحدهما وشراء للآخر)
        this.added.update((s) => new Set([...s, index + ':' + p.id]));
        if (quantity < l.quantity) {
          this.toast.success('ai.designer.addedPartial', { n: quantity, want: l.quantity });
        } else {
          this.toast.success('cart.added');
        }
      },
      error: () => {
        this.adding.set(null);
        this.toast.error('ai.errors.failed');
      },
    });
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
