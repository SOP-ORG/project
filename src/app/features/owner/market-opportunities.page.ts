import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ReportDoc } from '../../core/utils/report.utils';
import { ReportDownloadComponent, reportMeta } from '../../shared/components/report-download/report-download.component';
import { catchError, forkJoin, of } from 'rxjs';
import { AiFeaturesService } from '../../core/services/ai-features.service';
import { AuthService } from '../../core/services/auth.service';
import { CatalogService } from '../../core/services/catalog.service';
import { MarketSignalsService } from '../../core/services/market-signals.service';
import { buildOpportunities, CatalogEntry, Opportunity } from '../../core/utils/market-gaps.utils';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { LocalDatePipe } from '../../shared/pipes/local-date.pipe';

/**
 * فرص السوق: ما بحث عنه العملاء أو طلبوه ولم يجدوه (أو وجدوا منه القليل)، مجمّعاً ومرتّباً
 * حسب التكرار، مع فحص تغطية الكتالوج الحالي واقتراح عملي بالذكاء الاصطناعي.
 * يختلف عن مستشار التسعير: هنا «ماذا نضيف»، لا «بكم نبيع الموجود».
 */
@Component({
  selector: 'app-market-opportunities-page',
  imports: [
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule,
    RouterLink,
    TranslatePipe,
    EmptyStateComponent,
    LocalDatePipe,
    ReportDownloadComponent,
  ],
  template: `
    <section class="container page">
      <header class="head">
        <div>
          <h1>{{ 'market.title' | translate }}</h1>
          <p class="muted">{{ 'market.intro' | translate }}</p>
        </div>
        @if (list().length) {
          <div class="acts">
            <button mat-flat-button type="button" (click)="analyze()" [disabled]="thinking()">
              @if (thinking()) {
                <mat-spinner diameter="18" />
              } @else {
                <mat-icon>auto_awesome</mat-icon>
              }
              {{ 'market.analyze' | translate }}
            </button>
            <app-report-download [build]="buildReport" />
          </div>
        }
      </header>

      @if (loading()) {
        <p class="muted row"><mat-spinner diameter="20" /> {{ 'market.loading' | translate }}</p>
      } @else if (!list().length) {
        <app-empty-state icon="insights" message="market.empty" />
      } @else {
        <div class="stats">
          <div><strong>{{ list().length }}</strong><span>{{ 'market.statOpps' | translate }}</span></div>
          <div><strong>{{ totalRequests() }}</strong><span>{{ 'market.statRequests' | translate }}</span></div>
          <div><strong>{{ uncovered() }}</strong><span>{{ 'market.statNone' | translate }}</span></div>
        </div>
        <ol class="opps">
          @for (o of list(); track o.key; let i = $index) {
            <li [class.none]="o.coverage === 'none'">
              <div class="top">
                <span class="rank">#{{ i + 1 }}</span>
                <h2>{{ o.label }}</h2>
                <span class="badge" [class.none]="o.coverage === 'none'">
                  {{ 'market.coverage.' + o.coverage | translate: { n: o.matches } }}
                </span>
              </div>
              <p class="sentence">
                {{ 'market.sentence' | translate: { label: o.label, n: o.count, days: o.days } }}
                @if (o.coverage === 'none') {
                  {{ 'market.sentenceNone' | translate }}
                } @else {
                  {{ 'market.sentenceWeak' | translate }}
                }
              </p>
              @if (o.variants.length) {
                <p class="muted small">{{ 'market.variants' | translate }}: {{ o.variants.join('، ') }}</p>
              }
              <div class="meta">
                <span><mat-icon>schedule</mat-icon>{{ 'market.last' | translate }} {{ o.lastSeen | localDate }}</span>
                @if (o.recent) {
                  <span><mat-icon>trending_up</mat-icon>{{ 'market.recent' | translate: { n: o.recent } }}</span>
                }
                @if (o.maxQuantity) {
                  <span><mat-icon>inventory</mat-icon>{{ 'market.qty' | translate: { n: o.maxQuantity } }}</span>
                }
                @if (o.cities.length) {
                  <span><mat-icon>place</mat-icon>{{ o.cities.join('، ') }}</span>
                }
                @for (s of sourceList(o); track s.k) {
                  <span class="src">{{ 'market.source.' + s.k | translate }} × {{ s.n }}</span>
                }
              </div>
              @if (ideas().get(i); as idea) {
                <p class="idea"><mat-icon>lightbulb</mat-icon>{{ idea }}</p>
              }
              @if (addLink()) {
                <a mat-stroked-button [routerLink]="addLink()">
                  <mat-icon>add</mat-icon>{{ 'market.add' | translate }}
                </a>
              }
            </li>
          }
        </ol>
      }
    </section>
  `,
  styles: `
    /* المؤشر داخل الزر على نفس سطر النص لا فوقه */
    .head button mat-spinner {
      display: inline-block;
      vertical-align: middle;
      margin-inline-end: 8px;
    }
    .acts {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-2);
    }
    .head {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: flex-start;
      gap: var(--space-3);
    }
    h1 {
      margin: 0;
    }
    .muted {
      color: var(--muted);
      margin: 4px 0 0;
    }
    .small {
      font-size: var(--fs-sm, 0.875rem);
    }
    .row {
      display: flex;
      align-items: center;
      gap: var(--space-2);
    }
    .stats {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
      gap: var(--space-3);
      margin: var(--space-5) 0;
    }
    .stats div {
      display: grid;
      padding: var(--space-3);
      border: 1px solid var(--border);
      border-radius: var(--radius, 12px);
      background: var(--surface);
    }
    .stats strong {
      font-size: 1.6rem;
    }
    .stats span {
      color: var(--muted);
    }
    .opps {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      gap: var(--space-3);
    }
    .opps li {
      display: grid;
      gap: var(--space-2);
      padding: var(--space-4);
      border: 1px solid var(--border);
      border-inline-start: 4px solid var(--warning, #f5a524);
      border-radius: var(--radius, 12px);
      background: var(--surface);
    }
    .opps li.none {
      border-inline-start-color: var(--danger);
    }
    .top {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      flex-wrap: wrap;
    }
    .top h2 {
      margin: 0;
      font-size: 1.1rem;
      flex: 1;
    }
    .rank {
      font-weight: 700;
      color: var(--primary);
    }
    .badge {
      padding: 2px 10px;
      border-radius: 999px;
      font-size: var(--fs-xs, 0.8rem);
      background: var(--warning-soft, #fff4dc);
      color: var(--warning-strong, #8a5a00);
    }
    .badge.none {
      background: var(--danger-soft);
      color: var(--danger);
    }
    .sentence {
      margin: 0;
      line-height: 1.7;
    }
    .meta {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-3);
      color: var(--muted);
      font-size: var(--fs-sm, 0.875rem);
    }
    .meta span {
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }
    .meta mat-icon {
      font-size: 16px;
      width: 16px;
      height: 16px;
    }
    .idea {
      display: flex;
      gap: var(--space-2);
      margin: 0;
      padding: var(--space-2) var(--space-3);
      border-radius: 8px;
      background: var(--primary-soft);
    }
    .idea mat-icon {
      color: var(--primary);
      flex: none;
    }
    .opps a {
      justify-self: start;
    }
  `,
})
export class MarketOpportunitiesPage implements OnInit {
  private readonly signals = inject(MarketSignalsService);
  private readonly catalog = inject(CatalogService);
  private readonly ai = inject(AiFeaturesService);
  private readonly auth = inject(AuthService);
  private readonly i18n = inject(TranslateService);

  protected readonly loading = signal(true);
  protected readonly thinking = signal(false);
  protected readonly list = signal<Opportunity[]>([]);
  protected readonly ideas = signal(new Map<number, string>());
  protected readonly totalRequests = computed(() => this.list().reduce((s, o) => s + o.count, 0));
  protected readonly uncovered = computed(() => this.list().filter((o) => o.coverage === 'none').length);
  protected readonly addLink = computed(() => {
    const role = this.auth.currentUser()?.role;
    return role === 'Company'
      ? '/company/products/new'
      : role === 'ServiceProvider'
        ? '/provider/services/new'
        : null;
  });

  /** تقرير PDF: أهم الفرص مرتّبة مع التغطية والتكرار واقتراح الذكاء الاصطناعي لكل فرصة. */
  protected readonly buildReport = (): ReportDoc | null => {
    const list = this.list();
    if (!list.length) return null;
    const t = (k: string, o?: Record<string, unknown>) => this.i18n.instant(k, o) as string;
    const ideas = this.ideas();
    return {
      fileName: t('market.title'),
      title: t('market.title'),
      subtitle: t('market.intro'),
      ...reportMeta(this.i18n),
      blocks: [
        {
          type: 'stats',
          items: [
            { label: t('market.statOpps'), value: String(list.length) },
            { label: t('market.statRequests'), value: String(this.totalRequests()) },
            { label: t('market.statNone'), value: String(this.uncovered()), tone: this.uncovered() ? 'warn' : undefined },
          ],
        },
        {
          type: 'bars',
          title: t('market.statRequests'),
          items: list.slice(0, 10).map((o) => ({ label: o.label, value: o.count, text: String(o.count) })),
        },
        {
          type: 'table',
          head: ['#', t('market.title'), t('market.statRequests'), t('market.statNone'), t('ai.report.idea')],
          rows: list.map((o, i) => [
            String(i + 1),
            o.label,
            String(o.count),
            t('market.coverage.' + o.coverage, { n: o.matches }),
            ideas.get(i) ?? '—',
          ]),
        },
      ],
    };
  };

  ngOnInit(): void {
    forkJoin({
      signals: this.signals.all(),
      products: this.catalog.products().pipe(catchError(() => of({ items: [] }))),
      service: this.catalog.services('service').pipe(catchError(() => of({ items: [] }))),
      venue: this.catalog.services('venue').pipe(catchError(() => of({ items: [] }))),
      catering: this.catalog.services('catering').pipe(catchError(() => of({ items: [] }))),
    }).subscribe({
      next: ({ signals, products, service, venue, catering }) => {
        const entries: CatalogEntry[] = [
          ...products.items.map((p) => ({
            name: p.name,
            description: p.description,
            keywords: p.keywords,
            stock: Math.max(0, p.totalQuantity - (p.soldQuantity ?? 0)),
          })),
          ...[...service.items, ...venue.items, ...catering.items].map((s) => ({
            name: s.name,
            description: s.description,
          })),
        ];
        this.list.set(buildOpportunities(signals, entries).slice(0, 30));
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });
  }

  protected sourceList(o: Opportunity): { k: string; n: number }[] {
    return Object.entries(o.sources).map(([k, n]) => ({ k, n }));
  }

  /** اقتراح عملي لأهم 8 فرص (الأرقام من الكود، والاقتراح من النموذج). */
  protected analyze(): void {
    const top = this.list().slice(0, 8);
    this.thinking.set(true);
    this.ai.marketInsights(top).subscribe({
      next: (m) => {
        this.ideas.set(m);
        this.thinking.set(false);
      },
      error: () => this.thinking.set(false),
    });
  }
}
