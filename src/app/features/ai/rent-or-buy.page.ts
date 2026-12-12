import { AiToolWorkspaceComponent } from './ai-tool-workspace.component';
import {
  Component,
  computed,
  effect,
  inject,
  input,
  OnInit,
  signal,
  untracked,
} from '@angular/core';
import { VoiceFillDirective } from '../../shared/components/voice-fill/voice-fill.directive';
import { VoiceFillComponent } from '../../shared/components/voice-fill/voice-fill.component';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ReportDoc } from '../../core/utils/report.utils';
import {
  ReportDownloadComponent,
  reportMeta,
} from '../../shared/components/report-download/report-download.component';
import { catchError, of, Subscription } from 'rxjs';
import { Category, Product, User } from '../../core/models';
import { DeliveryService } from '../../core/services/delivery.service';
import { deliveryQuote, JORDAN_CITIES } from '../../core/utils/delivery.utils';
import { CityNamePipe } from '../../shared/pipes/city-name.pipe';
import { aiErrorKey } from '../../core/services/ai.service';
import { AiFeaturesService } from '../../core/services/ai-features.service';
import { AiToolsService } from '../../core/services/ai-tools.service';
import { AssistantBridgeService } from '../../core/services/assistant-bridge.service';
import { CatalogService } from '../../core/services/catalog.service';
import { LanguageService } from '../../core/services/language.service';
import { inferCategoryIds, rankProducts, ShoppingIntent } from '../../core/utils/ai-shopping.utils';
import {
  RentOrBuyAnalysis,
  rentOrBuy,
  RentOrBuyInput,
  RentOrBuyResult,
  rentOrBuyTimeline,
  RentOrBuyTimeline,
} from '../../core/utils/ai-tools.utils';
import { canRent, rentRates } from '../../core/utils/rent-price.utils';
import {
  ChartCardComponent,
  ChartSeries,
} from '../../shared/components/chart-card/chart-card.component';
import { MoneyPipe } from '../../shared/pipes/money.pipe';

/** عبارة بحث بسيطة بلا نموذج، تُستعمل إن تعذّر الذكاء الاصطناعي أو لم يفهم الطلب. */
function localIntent(query: string, categories: Category[]): ShoppingIntent {
  const keywords = [
    ...new Set(
      query
        .toLowerCase()
        .split(/[\s,،.]+/)
        .filter((w) => w.length > 1),
    ),
  ].slice(0, 8);
  return {
    reply: '',
    keywords,
    categoryIds: inferCategoryIds(keywords, categories),
    maxPrice: null,
    offer: 'any',
    quantity: null,
  };
}

/**
 * شراء أم تأجير؟ (الميزة 3). البحث عن المنتج بالذكاء الاصطناعي من منتجات الموقع الفعلية،
 * والمقارنة كلها بالكود (rentOrBuy بنفس دالة تسعير التأجير) مع رسوم بيانية، والنموذج يكتب
 * تحليلاً مفصلاً بلغة الواجهة فقط. [الدليل: /ai/rent-or-buy]
 */
@Component({
  selector: 'app-rent-or-buy-page',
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
    MoneyPipe,
    ChartCardComponent,
    ReportDownloadComponent,
    CityNamePipe,
  ],
  template: `
    <section class="container page workspace-page" appVoiceFill>
      <app-ai-tool-workspace tool="rentOrBuy">
        <app-voice-fill />

        <!-- 1) البحث بالذكاء الاصطناعي عن المنتج -->
        <div class="card search-card">
          <h2><mat-icon>auto_awesome</mat-icon> {{ 'ai.rentOrBuy.searchTitle' | translate }}</h2>
          <p class="muted small">{{ 'ai.rentOrBuy.searchHint' | translate }}</p>
          <form class="search-row" (ngSubmit)="search()">
            <mat-form-field appearance="outline" subscriptSizing="dynamic" class="grow">
              <mat-label>{{ 'ai.rentOrBuy.product' | translate }}</mat-label>
              <input
                matInput
                name="q"
                autocomplete="off"
                maxlength="160"
                [placeholder]="'ai.rentOrBuy.searchPlaceholder' | translate"
                [ngModel]="query()"
                (ngModelChange)="query.set($event)"
              />
            </mat-form-field>
            <button
              mat-flat-button
              type="submit"
              [disabled]="!ready() || searching() || !query().trim()"
            >
              <mat-icon>search</mat-icon>{{ 'ai.rentOrBuy.searchBtn' | translate }}
            </button>
            <button mat-stroked-button type="button" (click)="searchInChat()">
              <mat-icon>chat</mat-icon>{{ 'ai.rentOrBuy.toChat' | translate }}
            </button>
          </form>

          @if (searching()) {
            <p class="busy">
              <mat-spinner diameter="20" />{{ 'ai.rentOrBuy.searching' | translate }}
            </p>
          }
          @if (matches(); as list) {
            @if (list.length) {
              <h3 class="sub">{{ 'ai.rentOrBuy.results' | translate: { n: list.length } }}</h3>
              <div class="matches">
                @for (m of list; track m.id) {
                  <button
                    type="button"
                    class="match"
                    [class.on]="m.id === productId()"
                    (click)="select(m.id)"
                  >
                    <span class="thumb">
                      @if (m.images[0]) {
                        <img [src]="m.images[0]" alt="" loading="lazy" />
                      } @else {
                        <mat-icon>inventory_2</mat-icon>
                      }
                    </span>
                    <span class="info">
                      <strong>{{ m.name }}</strong>
                      <span class="muted small">{{ prices(m) }}</span>
                      <span class="tag" [class.both]="m.offerType === 'both'">{{
                        'ai.rentOrBuy.mode.' + m.offerType | translate
                      }}</span>
                    </span>
                  </button>
                }
              </div>
            } @else {
              <div class="empty">
                <p>{{ 'ai.rentOrBuy.noResults' | translate }}</p>
                <button mat-stroked-button type="button" (click)="searchInChat()">
                  <mat-icon>chat</mat-icon>{{ 'ai.rentOrBuy.toChat' | translate }}
                </button>
              </div>
            }
          }
        </div>
      </app-ai-tool-workspace>

      @if (product(); as p) {
        <!-- 2) المنتج المختار ومدخلات الاستخدام -->
        <div class="card chosen">
          <span class="thumb big">
            @if (p.images[0]) {
              <img [src]="p.images[0]" alt="" />
            } @else {
              <mat-icon>inventory_2</mat-icon>
            }
          </span>
          <div class="grow">
            <p class="muted small">{{ 'ai.rentOrBuy.selected' | translate }}</p>
            <h2>{{ p.name }}</h2>
            <p class="muted small">{{ prices(p) }}</p>
          </div>
          <a mat-button [routerLink]="['/products', p.id]">{{ 'ai.rentOrBuy.open' | translate }}</a>
        </div>

        <h3 class="sub">{{ 'ai.rentOrBuy.paramsTitle' | translate }}</h3>
        <div class="fields-grid">
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="narrow">
            <mat-label>{{ 'ai.rentOrBuy.quantity' | translate }}</mat-label>
            <input
              matInput
              type="number"
              min="1"
              [ngModel]="quantity()"
              (ngModelChange)="quantity.set(+$event)"
            />
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="narrow">
            <mat-label>{{ 'ai.rentOrBuy.usesPerYear' | translate }}</mat-label>
            <input
              matInput
              type="number"
              min="1"
              [ngModel]="usesPerYear()"
              (ngModelChange)="usesPerYear.set(+$event)"
            />
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="narrow">
            <mat-label>{{ 'ai.rentOrBuy.daysPerUse' | translate }}</mat-label>
            <input
              matInput
              type="number"
              min="1"
              [ngModel]="daysPerUse()"
              (ngModelChange)="daysPerUse.set(+$event)"
            />
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="narrow">
            <mat-label>{{ 'ai.rentOrBuy.years' | translate }}</mat-label>
            <input
              matInput
              type="number"
              min="1"
              [ngModel]="years()"
              (ngModelChange)="years.set(+$event)"
            />
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="narrow">
            <mat-label>{{ 'ai.rentOrBuy.city' | translate }}</mat-label>
            <mat-select [ngModel]="city()" (ngModelChange)="city.set($event)">
              <mat-option value="">{{ 'ai.rentOrBuy.noCity' | translate }}</mat-option>
              @for (c of cities; track c) {
                <mat-option [value]="c">{{ c | cityName | translate }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="narrow">
            <mat-label>{{ 'ai.rentOrBuy.extras' | translate }}</mat-label>
            <input
              matInput
              type="number"
              min="0"
              [ngModel]="extras()"
              (ngModelChange)="extras.set(+$event)"
            />
          </mat-form-field>
        </div>

        @if (result(); as r) {
          @if (timeline(); as t) {
            <!-- 3) الشراء مقابل التأجير -->
            <div class="duo">
              <div class="option" [class.best]="r.cheaper === 'buy'">
                @if (r.cheaper === 'buy') {
                  <span class="badge">{{ 'ai.rentOrBuy.best' | translate }}</span>
                }
                <h2><mat-icon>shopping_cart</mat-icon> {{ 'ai.rentOrBuy.buy' | translate }}</h2>
                @if (r.buyTotal) {
                  <p class="big">{{ r.buyTotal | money }}</p>
                  <p class="muted small">
                    {{ 'ai.rentOrBuy.m.perUseBuy' | translate }}: {{ t.buyPerUse | money }}
                  </p>
                } @else {
                  <p class="muted">{{ 'ai.rentOrBuy.notForSale' | translate }}</p>
                }
              </div>
              <div class="option" [class.best]="r.cheaper === 'rent'">
                @if (r.cheaper === 'rent') {
                  <span class="badge">{{ 'ai.rentOrBuy.best' | translate }}</span>
                }
                <h2><mat-icon>event_repeat</mat-icon> {{ 'ai.rentOrBuy.rent' | translate }}</h2>
                @if (r.rentPerUse) {
                  <p class="big">{{ r.rentTotal | money }}</p>
                  <p class="muted small">
                    {{ 'ai.rentOrBuy.m.perUseRent' | translate }}: {{ r.rentPerUse | money }} ({{
                      r.totalUses
                    }}
                    ×)
                  </p>
                  <p class="muted small">{{ 'ai.rentOrBuy.depositNote' | translate }}</p>
                } @else {
                  <p class="muted">{{ 'ai.rentOrBuy.notForRent' | translate }}</p>
                }
              </div>
            </div>

            <p class="muted small">
              @if (!city()) {
                {{ 'ai.rentOrBuy.pickCity' | translate }}
              } @else if (delivery() === null) {
                {{ 'ai.rentOrBuy.noDelivery' | translate }}
              } @else {
                {{ 'ai.rentOrBuy.feesIncluded' | translate }}: {{ delivery()! | money }}
                @if (p.setupFee) {
                  + {{ p.setupFee * quantity() | money }}
                }
              }
            </p>

            @if (r.cheaper) {
              <p class="highlight">
                <mat-icon>{{ r.cheaper === 'buy' ? 'shopping_cart' : 'event_repeat' }}</mat-icon>
                <span>
                  {{ 'ai.rentOrBuy.verdict.' + r.cheaper | translate }}
                  @if (r.breakEvenUses !== null) {
                    {{ 'ai.rentOrBuy.breakEven' | translate: { n: r.breakEvenUses } }}
                  }
                </span>
              </p>
            }

            @if (r.buyTotal && r.rentPerUse) {
              <div class="metrics">
                <div class="metric">
                  <span class="muted small">{{ 'ai.rentOrBuy.m.savings' | translate }}</span>
                  <strong>{{ t.savings | money }}</strong>
                  <span class="small">{{ t.savingsPercent }}%</span>
                </div>
                <div class="metric">
                  <span class="muted small">{{ 'ai.rentOrBuy.m.breakEven' | translate }}</span>
                  <strong>{{ r.breakEvenUses }} {{ 'ai.rentOrBuy.m.usesUnit' | translate }}</strong>
                  <span class="small">
                    {{ 'ai.rentOrBuy.m.years' | translate: { n: t.breakEvenYears } }}
                  </span>
                </div>
                <div class="metric">
                  <span class="muted small">{{ 'ai.rentOrBuy.m.horizon' | translate }}</span>
                  <strong>{{ r.totalUses }} {{ 'ai.rentOrBuy.m.usesUnit' | translate }}</strong>
                  <span class="small">{{
                    'ai.rentOrBuy.m.years' | translate: { n: years() }
                  }}</span>
                </div>
              </div>

              <!-- 4) الرسوم -->
              <div class="charts">
                <app-chart-card
                  type="line"
                  [title]="'ai.rentOrBuy.chartCumulative' | translate"
                  [labels]="lineLabels()"
                  [series]="lineSeries()"
                  [colors]="['--accent', '--info']"
                />
                <app-chart-card
                  type="bar"
                  [title]="'ai.rentOrBuy.chartTotals' | translate: { n: years() }"
                  [labels]="['']"
                  [series]="barSeries()"
                  [colors]="['--info', '--accent']"
                />
              </div>

              <div class="card">
                <h3 class="sub">{{ 'ai.rentOrBuy.yearsTitle' | translate }}</h3>
                <div class="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>{{ 'ai.rentOrBuy.col.year' | translate }}</th>
                        <th>{{ 'ai.rentOrBuy.col.uses' | translate }}</th>
                        <th>{{ 'ai.rentOrBuy.rent' | translate }}</th>
                        <th>{{ 'ai.rentOrBuy.buy' | translate }}</th>
                        <th>{{ 'ai.rentOrBuy.best' | translate }}</th>
                      </tr>
                    </thead>
                    <tbody>
                      @for (y of t.years; track y.year) {
                        <tr [class.current]="y.year === years()">
                          <td>{{ y.year }}</td>
                          <td>{{ y.uses }}</td>
                          <td [class.win]="y.cheaper === 'rent'">{{ y.rent | money }}</td>
                          <td [class.win]="y.cheaper === 'buy'">{{ y.buy | money }}</td>
                          <td>
                            @if (y.cheaper && y.cheaper !== 'equal') {
                              {{ 'ai.rentOrBuy.' + y.cheaper | translate }}
                            } @else {
                              =
                            }
                          </td>
                        </tr>
                      }
                    </tbody>
                  </table>
                </div>
              </div>
            }

            <!-- 5) تحليل الذكاء الاصطناعي -->
            <div class="card analysis">
              <div class="analysis-head">
                <h2>
                  <mat-icon>psychology</mat-icon> {{ 'ai.rentOrBuy.analysisTitle' | translate }}
                </h2>
                @if (busy()) {
                  <span class="busy">
                    <mat-spinner diameter="20" />{{ 'ai.thinking' | translate }}
                    <button mat-button type="button" (click)="cancel()">
                      {{ 'ai.cancel' | translate }}
                    </button>
                  </span>
                } @else {
                  <button mat-flat-button type="button" (click)="analyze(p, r, t)">
                    <mat-icon>auto_awesome</mat-icon>
                    {{
                      (analysis() ? 'ai.rentOrBuy.reanalyze' : 'ai.rentOrBuy.analyze') | translate
                    }}
                  </button>
                }
              </div>
              @if (error()) {
                <p class="error">{{ error()! | translate }}</p>
              }
              @if (analysis(); as a) {
                <!-- كلمة واحدة («شراء») لا تكفي حكماً: يكفينا الملخص ولوحة الحكم المحسوبة أعلاه -->
                @if (a.verdict.split(' ').length > 3) {
                  <p class="verdict" dir="auto">{{ a.verdict }}</p>
                }
                @if (a.summary) {
                  <p dir="auto">{{ a.summary }}</p>
                }
                <div class="pc">
                  @if (a.buyPros.length || a.buyCons.length) {
                    <div class="pc-col">
                      <h3>
                        <mat-icon>shopping_cart</mat-icon> {{ 'ai.rentOrBuy.buy' | translate }}
                      </h3>
                      @if (a.buyPros.length) {
                        <h4 class="ok">{{ 'ai.rentOrBuy.pros' | translate }}</h4>
                        <ul>
                          @for (x of a.buyPros; track $index) {
                            <li dir="auto">{{ x }}</li>
                          }
                        </ul>
                      }
                      @if (a.buyCons.length) {
                        <h4 class="warn">{{ 'ai.rentOrBuy.cons' | translate }}</h4>
                        <ul>
                          @for (x of a.buyCons; track $index) {
                            <li dir="auto">{{ x }}</li>
                          }
                        </ul>
                      }
                    </div>
                  }
                  @if (a.rentPros.length || a.rentCons.length) {
                    <div class="pc-col">
                      <h3>
                        <mat-icon>event_repeat</mat-icon> {{ 'ai.rentOrBuy.rent' | translate }}
                      </h3>
                      @if (a.rentPros.length) {
                        <h4 class="ok">{{ 'ai.rentOrBuy.pros' | translate }}</h4>
                        <ul>
                          @for (x of a.rentPros; track $index) {
                            <li dir="auto">{{ x }}</li>
                          }
                        </ul>
                      }
                      @if (a.rentCons.length) {
                        <h4 class="warn">{{ 'ai.rentOrBuy.cons' | translate }}</h4>
                        <ul>
                          @for (x of a.rentCons; track $index) {
                            <li dir="auto">{{ x }}</li>
                          }
                        </ul>
                      }
                    </div>
                  }
                </div>
                @if (a.tips.length) {
                  <div class="tips">
                    <h3>
                      <mat-icon>tips_and_updates</mat-icon> {{ 'ai.rentOrBuy.tips' | translate }}
                    </h3>
                    <ul>
                      @for (x of a.tips; track $index) {
                        <li dir="auto">{{ x }}</li>
                      }
                    </ul>
                  </div>
                }
                <div class="report-row">
                  <button mat-stroked-button type="button" (click)="discussInChat(p)">
                    <mat-icon>chat</mat-icon>{{ 'ai.rentOrBuy.discuss' | translate }}
                  </button>
                  <app-report-download [build]="buildReport" />
                </div>
              } @else if (!busy()) {
                <p class="muted">{{ 'ai.rentOrBuy.analysisHint' | translate }}</p>
              }
            </div>
          }
        } @else {
          <p class="error" role="alert">{{ 'ai.rentOrBuy.invalid' | translate }}</p>
        }
      }
    </section>
  `,
  styleUrls: ['./ai-tool.scss', './ai-workspace-fields.scss'],
  styles: `
    .report-row {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
    }
    .card {
      padding: var(--space-4);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--surface);
      margin-bottom: var(--space-4);
    }
    .card h2 {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      margin: 0 0 var(--space-1);
      font-size: var(--fs-lg);
    }
    .sub {
      margin: var(--space-4) 0 var(--space-2);
      font-size: var(--fs-md, 1rem);
    }
    .search-row {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-3);
      align-items: center;
      margin-top: var(--space-3);
    }
    .grow {
      flex: 1;
      min-width: 220px;
    }
    .matches {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 250px), 1fr));
      gap: var(--space-3);
    }
    .match {
      display: flex;
      gap: var(--space-3);
      align-items: center;
      text-align: start;
      padding: var(--space-2);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--surface);
      color: inherit;
      font: inherit;
      cursor: pointer;
    }
    .match:hover {
      border-color: var(--primary);
    }
    .match.on {
      border-color: var(--primary);
      background: var(--primary-soft);
      box-shadow: 0 0 0 1px var(--primary);
    }
    .info {
      display: grid;
      gap: 2px;
      min-width: 0;
    }
    .thumb {
      flex: none;
      display: grid;
      place-items: center;
      inline-size: 56px;
      block-size: 56px;
      border-radius: var(--radius-sm);
      background: var(--primary-soft);
      overflow: hidden;
    }
    .thumb.big {
      inline-size: 72px;
      block-size: 72px;
    }
    .thumb img {
      inline-size: 100%;
      block-size: 100%;
      object-fit: cover;
    }
    .tag {
      justify-self: start;
      padding: 1px 8px;
      border-radius: 99px;
      font-size: var(--fs-sm);
      background: var(--surface-2, var(--primary-soft));
      color: var(--muted);
    }
    .tag.both {
      background: var(--primary-soft);
      color: var(--primary);
    }
    .empty {
      display: grid;
      gap: var(--space-2);
      justify-items: start;
      margin-top: var(--space-3);
    }
    .chosen {
      display: flex;
      gap: var(--space-3);
      align-items: center;
    }
    .chosen h2 {
      margin: 0;
    }
    .duo {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr));
      gap: var(--space-3);
      margin-bottom: var(--space-3);
    }
    .option {
      position: relative;
      padding: var(--space-4);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--surface);
    }
    .option h2 {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      margin: 0 0 var(--space-2);
      font-size: var(--fs-lg);
    }
    .option.best {
      border-color: var(--success);
      box-shadow: 0 0 0 1px var(--success);
    }
    .badge {
      position: absolute;
      inset-block-start: var(--space-3);
      inset-inline-end: var(--space-3);
      padding: 2px 10px;
      border-radius: 99px;
      background: var(--success);
      color: #fff;
      font-size: var(--fs-sm);
      font-weight: 600;
    }
    .big {
      margin: 0;
      font-size: 1.8rem;
      font-weight: 700;
    }
    .highlight {
      display: flex;
      gap: var(--space-2);
      align-items: center;
    }
    .metrics {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 200px), 1fr));
      gap: var(--space-3);
      margin: var(--space-3) 0;
    }
    .metric {
      display: grid;
      gap: 2px;
      padding: var(--space-3);
      border-radius: var(--radius);
      background: var(--primary-soft);
    }
    .metric strong {
      font-size: 1.25rem;
    }
    .charts {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 340px), 1fr));
      gap: var(--space-4);
      margin-bottom: var(--space-4);
    }
    .table-wrap {
      overflow-x: auto;
    }
    table {
      inline-size: 100%;
      border-collapse: collapse;
      text-align: start;
    }
    th,
    td {
      padding: var(--space-2) var(--space-3);
      border-block-end: 1px solid var(--border);
      text-align: start;
      white-space: nowrap;
    }
    td.win {
      color: var(--success);
      font-weight: 700;
    }
    tr.current td {
      background: var(--primary-soft);
    }
    .analysis-head {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: var(--space-3);
      margin-bottom: var(--space-3);
    }
    .analysis-head h2 {
      margin: 0;
    }
    .verdict {
      padding: var(--space-3);
      border-radius: var(--radius-sm);
      background: var(--primary-soft);
      font-weight: 700;
    }
    .pc {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr));
      gap: var(--space-4);
      margin: var(--space-3) 0;
    }
    .pc-col {
      padding: var(--space-3);
      border: 1px solid var(--border);
      border-radius: var(--radius);
    }
    .pc-col h3,
    .tips h3 {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      margin: 0 0 var(--space-2);
      font-size: var(--fs-md, 1rem);
    }
    .pc-col h4 {
      margin: var(--space-2) 0 var(--space-1);
      font-size: var(--fs-sm);
    }
    ul {
      margin: 0;
      padding-inline-start: var(--space-5);
      display: grid;
      gap: var(--space-1);
    }
    .tips {
      margin: var(--space-3) 0;
      padding: var(--space-3);
      border-radius: var(--radius);
      background: var(--primary-soft);
    }
  `,
})
export class RentOrBuyPage implements OnInit {
  private readonly ai = inject(AiToolsService);
  private readonly features = inject(AiFeaturesService);
  private readonly catalog = inject(CatalogService);
  private readonly bridge = inject(AssistantBridgeService);
  private readonly translate = inject(TranslateService);
  private readonly language = inject(LanguageService);
  private readonly deliveries = inject(DeliveryService);

  /** ?item= من صفحة المنتج: يُختار المنتج مباشرة. */
  readonly item = input<string>();

  private readonly products = signal<Product[]>([]);
  private categories: Category[] = [];
  protected readonly ready = signal(false);
  protected readonly query = signal('');
  protected readonly searching = signal(false);
  /** null = لم يُبحث بعد. */
  protected readonly matches = signal<Product[] | null>(null);
  protected readonly productId = signal<string | null>(null);
  protected readonly quantity = signal(1);
  protected readonly usesPerYear = signal(4);
  protected readonly daysPerUse = signal(2);
  protected readonly years = signal(2);
  protected readonly cities = JORDAN_CITIES;
  protected readonly city = signal('');
  protected readonly extras = signal(0);
  private readonly companies = signal<User[]>([]);
  /** رسم النقل للمدينة المختارة، أو null إن لم تُختر أو لا توصيل إليها. */
  protected readonly delivery = computed(() => {
    const p = this.product();
    if (!p || !this.city()) return null;
    return deliveryQuote(this.companies(), p.deliveryCompanyIds ?? [], this.city())?.fee ?? null;
  });
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly analysis = signal<RentOrBuyAnalysis | null>(null);
  private running?: Subscription;
  private searchSub?: Subscription;

  protected readonly product = computed(
    () => this.products().find((p) => p.id === this.productId()) ?? null,
  );
  private readonly input = computed<RentOrBuyInput | null>(() => {
    const n = [this.quantity(), this.usesPerYear(), this.daysPerUse(), this.years()];
    if (n.some((x) => !Number.isFinite(x) || x < 1) || !(this.extras() >= 0)) return null;
    return {
      quantity: this.quantity(),
      usesPerYear: this.usesPerYear(),
      daysPerUse: this.daysPerUse(),
      years: this.years(),
      deliveryFee: this.delivery() ?? 0,
      extras: this.extras(),
    };
  });
  protected readonly result = computed<RentOrBuyResult | null>(() => {
    const p = this.product();
    const input = this.input();
    return p && input ? rentOrBuy(p, input) : null;
  });
  protected readonly timeline = computed<RentOrBuyTimeline | null>(() => {
    const r = this.result();
    const input = this.input();
    return r && input ? rentOrBuyTimeline(r, input) : null;
  });

  protected readonly lineLabels = computed(() => this.timeline()?.uses.map(String) ?? []);
  protected readonly lineSeries = computed<ChartSeries[]>(() => {
    const t = this.timeline();
    this.language.lang(); // تسميات الرسم تتبع لغة الواجهة
    if (!t) return [];
    return [
      { label: this.translate.instant('ai.rentOrBuy.rent'), data: t.rentCumulative },
      { label: this.translate.instant('ai.rentOrBuy.buy'), data: t.buyFlat },
    ];
  });
  protected readonly barSeries = computed<ChartSeries[]>(() => {
    const r = this.result();
    this.language.lang();
    if (!r) return [];
    return [
      { label: this.translate.instant('ai.rentOrBuy.buy'), data: [r.buyTotal] },
      { label: this.translate.instant('ai.rentOrBuy.rent'), data: [r.rentTotal] },
    ];
  });

  /** تقرير PDF: الأرقام المحسوبة والجدول السنوي، ثم تحليل الذكاء الاصطناعي إن طُلب. */
  protected readonly buildReport = (): ReportDoc | null => {
    const p = this.product();
    const r = this.result();
    const tl = this.timeline();
    if (!p || !r || !tl) return null;
    const t = (k: string, o?: Record<string, unknown>) => this.translate.instant(k, o) as string;
    const fmt = (n: number) => new MoneyPipe().transform(n) as string;
    const blocks: ReportDoc['blocks'] = [
      {
        type: 'stats',
        items: [
          {
            label: t('ai.rentOrBuy.buy'),
            value: r.buyTotal ? fmt(r.buyTotal) : '—',
            tone: r.cheaper === 'buy' ? 'good' : undefined,
          },
          {
            label: t('ai.rentOrBuy.rent'),
            value: r.rentPerUse ? fmt(r.rentTotal) : '—',
            tone: r.cheaper === 'rent' ? 'good' : undefined,
          },
          ...(r.buyTotal && r.rentPerUse
            ? [
                {
                  label: t('ai.rentOrBuy.m.savings'),
                  value: `${fmt(tl.savings)} (${tl.savingsPercent}%)`,
                },
                {
                  label: t('ai.rentOrBuy.m.breakEven'),
                  value: `${r.breakEvenUses} ${t('ai.rentOrBuy.m.usesUnit')}`,
                },
              ]
            : []),
        ],
      },
    ];
    if (r.cheaper && r.cheaper !== 'equal')
      blocks.push({
        type: 'text',
        tone: 'good',
        text: [
          t('ai.rentOrBuy.verdict.' + r.cheaper),
          r.breakEvenUses !== null ? t('ai.rentOrBuy.breakEven', { n: r.breakEvenUses }) : '',
        ]
          .filter(Boolean)
          .join(' '),
      });
    if (r.buyTotal && r.rentPerUse) {
      blocks.push({
        type: 'bars',
        title: t('ai.rentOrBuy.chartTotals', { n: this.years() }),
        items: [
          { label: t('ai.rentOrBuy.buy'), value: r.buyTotal, text: fmt(r.buyTotal) },
          { label: t('ai.rentOrBuy.rent'), value: r.rentTotal, text: fmt(r.rentTotal) },
        ],
      });
      blocks.push({
        type: 'table',
        title: t('ai.rentOrBuy.yearsTitle'),
        head: [
          t('ai.rentOrBuy.col.year'),
          t('ai.rentOrBuy.col.uses'),
          t('ai.rentOrBuy.rent'),
          t('ai.rentOrBuy.buy'),
          t('ai.rentOrBuy.best'),
        ],
        rows: tl.years.map((y) => [
          String(y.year),
          String(y.uses),
          fmt(y.rent),
          fmt(y.buy),
          y.cheaper && y.cheaper !== 'equal' ? t('ai.rentOrBuy.' + y.cheaper) : '=',
        ]),
      });
    }
    const a = this.analysis();
    if (a) {
      if (a.summary)
        blocks.push({
          type: 'text',
          title: t('ai.rentOrBuy.analysisTitle'),
          text: a.summary,
          tone: 'info',
        });
      if (a.buyPros.length)
        blocks.push({
          type: 'list',
          title: `${t('ai.rentOrBuy.buy')}: ${t('ai.rentOrBuy.pros')}`,
          items: a.buyPros,
          tone: 'good',
        });
      if (a.buyCons.length)
        blocks.push({
          type: 'list',
          title: `${t('ai.rentOrBuy.buy')}: ${t('ai.rentOrBuy.cons')}`,
          items: a.buyCons,
          tone: 'warn',
        });
      if (a.rentPros.length)
        blocks.push({
          type: 'list',
          title: `${t('ai.rentOrBuy.rent')}: ${t('ai.rentOrBuy.pros')}`,
          items: a.rentPros,
          tone: 'good',
        });
      if (a.rentCons.length)
        blocks.push({
          type: 'list',
          title: `${t('ai.rentOrBuy.rent')}: ${t('ai.rentOrBuy.cons')}`,
          items: a.rentCons,
          tone: 'warn',
        });
      if (a.tips.length)
        blocks.push({ type: 'list', title: t('ai.rentOrBuy.tips'), items: a.tips, tone: 'info' });
    }
    return {
      fileName: `${t('ai.tools.rentOrBuy.title')}-${p.name}`,
      title: t('ai.tools.rentOrBuy.title'),
      subtitle: `${p.name} · ${this.quantity()} × · ${t('ai.rentOrBuy.usesPerYear')}: ${this.usesPerYear()}`,
      ...reportMeta(this.translate),
      blocks,
    };
  };

  constructor() {
    // أي تغيير في المنتج أو الأرقام يلغي التحليل القديم حتى لا يناقض الأرقام المعروضة.
    effect(() => {
      this.result();
      untracked(() => {
        this.running?.unsubscribe();
        this.busy.set(false);
        this.analysis.set(null);
        this.error.set(null);
      });
    });
  }

  ngOnInit(): void {
    // بلا شركات توصيل تبقى المقارنة، ويظهر أن رسم النقل غير محسوب.
    this.deliveries.companies().subscribe({
      next: (list) => this.companies.set(list),
      error: () => this.companies.set([]),
    });
    this.catalog.products().subscribe((c) => {
      this.categories = c.categories;
      this.products.set(c.items);
      this.ready.set(true);
      const id = this.item();
      if (id && c.items.some((p) => p.id === id)) this.select(id);
    });
  }

  /** نتائج مرتبة: ما يُباع ويُؤجَّر أولاً لأنه الأنسب للمقارنة. */
  private rank(intent: ShoppingIntent): Product[] {
    const found = rankProducts(
      this.products(),
      { ...intent, offer: 'any', maxPrice: null, quantity: null },
      12,
      true,
    ).filter((p) => (p.offerType !== 'rent' && !!p.salePrice) || canRent(p));
    return [
      ...found.filter((p) => p.offerType === 'both'),
      ...found.filter((p) => p.offerType !== 'both'),
    ];
  }

  protected search(): void {
    const q = this.query().trim();
    if (!q || !this.ready() || this.searching()) return;
    this.searching.set(true);
    this.matches.set(null);
    this.searchSub?.unsubscribe();
    const local = localIntent(q, this.categories);
    this.searchSub = this.features
      .shoppingIntent(q, this.categories)
      // الذكاء الاصطناعي تعذّر؟ نبحث بالكلمات نفسها بدل ترك العميل بلا نتائج.
      .pipe(catchError(() => of(local)))
      .subscribe((intent) => {
        const useful = intent.keywords.length || intent.categoryIds.length;
        this.matches.set(this.rank(useful ? intent : local));
        this.searching.set(false);
      });
  }

  protected select(id: string): void {
    this.productId.set(id);
  }

  protected prices(p: Product): string {
    const parts: string[] = [];
    if (p.offerType !== 'rent' && p.salePrice) {
      parts.push(`${this.translate.instant('ai.rentOrBuy.buy')} ${p.salePrice}`);
    }
    const rate = rentRates(p)[0];
    if (rate) {
      parts.push(
        `${this.translate.instant('ai.rentOrBuy.rent')} ${rate.amount} ${this.translate.instant(rate.label)}`,
      );
    }
    return parts.join(' · ');
  }

  /** ينقل البحث (أو المنتج المختار) إلى مساعد الدردشة ليكمل العميل الحديث هناك. */
  protected searchInChat(): void {
    const q = this.query().trim();
    const p = this.product();
    const message = q
      ? this.translate.instant('ai.rentOrBuy.chatSearch', { q })
      : p
        ? this.chatMessage(p)
        : this.translate.instant('ai.rentOrBuy.chatGeneric');
    this.bridge.open({ message });
  }

  protected discussInChat(p: Product): void {
    this.bridge.open({ message: this.chatMessage(p) });
  }

  private chatMessage(p: Product): string {
    return this.translate.instant('ai.rentOrBuy.chatProduct', {
      name: p.name,
      qty: this.quantity(),
      uses: this.usesPerYear(),
      days: this.daysPerUse(),
      years: this.years(),
    });
  }

  protected analyze(p: Product, r: RentOrBuyResult, t: RentOrBuyTimeline): void {
    const specs = (p.specifications ?? []).map((s) => `${s.key}: ${s.value}`).join('; ');
    const productFacts = [
      `Product: ${p.name}.`,
      p.description ? `Description: ${p.description.slice(0, 300)}` : '',
      `Offer: ${p.offerType}. Condition: ${p.condition}.`,
      p.deposit ? `Refundable deposit when renting: ${p.deposit} JOD per unit.` : '',
      p.setupFee ? `Setup fee per unit: ${p.setupFee} JOD.` : '',
      specs ? `Specifications: ${specs}.` : '',
    ]
      .filter(Boolean)
      .join('\n');
    const input = this.input()!;
    const numbers = [
      `Quantity: ${input.quantity}. Uses: ${r.totalUses} over ${input.years} years (${input.usesPerYear} per year, ${input.daysPerUse} days each).`,
      r.buyTotal
        ? `Buy once: ${r.buyTotal} JOD (${t.buyPerUse} JOD per use over the period).`
        : 'Not for sale.',
      r.rentPerUse
        ? `Rent per use: ${r.rentPerUse} JOD. Rent total: ${r.rentTotal} JOD (refundable deposit excluded).`
        : 'Not for rent.',
      r.breakEvenUses !== null
        ? `Buying pays off after ${r.breakEvenUses} uses (about ${t.breakEvenYears} years).`
        : '',
      t.savings
        ? `Difference between the two options: ${t.savings} JOD (${t.savingsPercent}%).`
        : '',
      `Cheaper over this period: ${r.cheaper}.`,
      `Delivery, setup and extras are included in both totals (delivery per use: ${this.delivery() ?? 0}).`,
      ...t.years.slice(0, 5).map((y) => `Year ${y.year}: rent ${y.rent} vs buy ${y.buy}.`),
    ]
      .filter(Boolean)
      .join('\n');
    this.busy.set(true);
    this.error.set(null);
    this.running = this.ai.rentOrBuyAnalysis(productFacts, numbers).subscribe({
      next: (a) => this.analysis.set(a),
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
