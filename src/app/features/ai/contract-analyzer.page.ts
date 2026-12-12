import { AiToolWorkspaceComponent } from './ai-tool-workspace.component';
import { Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { Observable, Subscription } from 'rxjs';
import { aiErrorKey } from '../../core/services/ai.service';
import { AiToolsService, ContractAnalysis } from '../../core/services/ai-tools.service';
import { LanguageService } from '../../core/services/language.service';
import { RfqService } from '../../core/services/rfq.service';
import {
  checkContractTotal,
  contractRisk,
  highlightSegments,
} from '../../core/utils/ai-tools.utils';
import { MAX_CONTRACT_CHARS } from '../../core/utils/contract-text.utils';
import { ReportDoc } from '../../core/utils/report.utils';
import {
  ReportDownloadComponent,
  reportMeta,
} from '../../shared/components/report-download/report-download.component';
import {
  ChartCardComponent,
  ChartSeries,
} from '../../shared/components/chart-card/chart-card.component';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import {
  ContractFileError,
  ContractSource,
  MAX_FILE_BYTES,
  readContractFile,
} from './contract-file';

/** مصدر التحليل: ملف رفعه العميل، أو عرض سعر من طلب عروض. */
type Source = ContractSource | { kind: 'quote'; name: string; text: string };

/**
 * محلل العقود والعروض (الميزة 7): يرفع العميل ملف العقد (PDF أو Word أو صورة أو نص) فيقرأه
 * المتصفح، ويستخرج النموذج البنود والشروط، ويتحقق الكود من أن مجموع البنود يساوي الإجمالي
 * المكتوب ويحسب مستوى الانتباه. الملف لا يُرفع لأي خادم ولا يُحفظ. [الدليل: /ai/contract]
 */
@Component({
  selector: 'app-contract-analyzer-page',
  imports: [
    AiToolWorkspaceComponent,
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule,
    TranslatePipe,
    MoneyPipe,
    ChartCardComponent,
    ReportDownloadComponent,
  ],
  template: `
    <section class="container page workspace-page contract-workspace">
      <app-ai-tool-workspace tool="contract">
        <!-- 1) رفع الملف -->
        @if (source(); as s) {
          <div class="card file">
            <span class="file-icon"
              ><mat-icon>{{ icon(s) }}</mat-icon></span
            >
            <div class="file-info">
              <strong dir="auto">{{
                s.kind === 'quote' ? ('ai.contract.fromQuote' | translate) : s.name
              }}</strong>
              <span class="muted small">{{ meta(s) }}</span>
              @if (s.kind === 'text' && s.truncated) {
                <span class="warn small">{{
                  'ai.contract.truncated' | translate: { n: maxChars, total: s.chars }
                }}</span>
              }
              @if (s.kind === 'images') {
                <span class="muted small">{{ 'ai.contract.scanned' | translate }}</span>
              }
            </div>
            <div class="file-actions">
              <label class="link-btn">
                <input type="file" [accept]="accept" class="file-input" (change)="pick($event)" />
                <mat-icon>swap_horiz</mat-icon>{{ 'ai.contract.change' | translate }}
              </label>
              <button
                mat-icon-button
                type="button"
                (click)="clear()"
                [attr.aria-label]="'ai.contract.remove' | translate"
              >
                <mat-icon>close</mat-icon>
              </button>
            </div>
          </div>
        } @else {
          <label
            class="drop"
            [class.dragging]="dragging()"
            (dragover)="$event.preventDefault(); dragging.set(true)"
            (dragleave)="dragging.set(false)"
            (drop)="drop($event)"
          >
            <input type="file" [accept]="accept" class="file-input" (change)="pick($event)" />
            @if (reading()) {
              <mat-spinner diameter="28" />
              <strong>{{ 'ai.contract.reading' | translate }}</strong>
            } @else {
              <mat-icon class="drop-icon">upload_file</mat-icon>
              <strong>{{ 'ai.contract.upload' | translate }}</strong>
              <span class="muted small">{{ 'ai.contract.dropHint' | translate }}</span>
              <span class="muted small">{{ 'ai.contract.formats' | translate }}</span>
            }
          </label>
        }
        @if (fileError()) {
          <p class="error" role="alert">{{ fileError()! | translate }}</p>
        }

        <div class="controls">
          @if (busy()) {
            <span class="busy">
              <mat-spinner diameter="20" />{{ 'ai.thinking' | translate }}
              <button mat-button type="button" (click)="cancel()">
                {{ 'ai.cancel' | translate }}
              </button>
            </span>
          } @else {
            <button
              mat-flat-button
              type="button"
              [disabled]="!source() || reading()"
              (click)="analyze()"
            >
              <mat-icon>fact_check</mat-icon>{{ 'ai.contract.go' | translate }}
            </button>
          }
        </div>
      </app-ai-tool-workspace>

      @if (error()) {
        <p class="error">{{ error()! | translate }}</p>
      }

      @if (result(); as r) {
        @if (check(); as c) {
          @if (risk(); as k) {
            <!-- 2) النظرة العامة -->
            <div class="card overview" [class]="'lvl-' + k.level">
              <div class="overview-head">
                <h2>
                  <mat-icon>assignment_turned_in</mat-icon> {{ 'ai.contract.summary' | translate }}
                </h2>
                <span class="level"
                  ><mat-icon>{{ k.level === 'low' ? 'verified' : 'warning' }}</mat-icon>
                  {{ 'ai.contract.level.' + k.level | translate }}</span
                >
              </div>
              @if (r.summary) {
                <p class="summary" dir="auto">{{ r.summary }}</p>
              }
              <p class="muted small">{{ 'ai.contract.levelNote.' + k.level | translate }}</p>
              <div class="tiles">
                <div class="tile">
                  <span class="muted small">{{ 'ai.contract.tile.lines' | translate }}</span>
                  <strong>{{ items().length }}</strong>
                </div>
                <div class="tile">
                  <span class="muted small">{{ 'ai.contract.tile.total' | translate }}</span>
                  <strong>{{ c.payable ?? c.sum | money }}</strong>
                </div>
                <div class="tile warn-tile" [class.zero]="!r.hiddenCosts.length">
                  <span class="muted small">{{ 'ai.contract.hiddenCosts' | translate }}</span>
                  <strong>{{ r.hiddenCosts.length }}</strong>
                </div>
                <div class="tile danger-tile" [class.zero]="!r.risks.length">
                  <span class="muted small">{{ 'ai.contract.risks' | translate }}</span>
                  <strong>{{ r.risks.length }}</strong>
                </div>
                <div class="tile info-tile" [class.zero]="!r.missing.length">
                  <span class="muted small">{{ 'ai.contract.missing' | translate }}</span>
                  <strong>{{ r.missing.length }}</strong>
                </div>
              </div>
            </div>
          }

          <!-- 3) البنود والمجموع -->
          @if (r.lines.length) {
            <div class="card">
              <h2><mat-icon>receipt_long</mat-icon> {{ 'ai.contract.lines' | translate }}</h2>
              <div class="money-grid">
                <div class="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>{{ 'ai.contract.col.item' | translate }}</th>
                        <th class="num">{{ 'ai.contract.col.amount' | translate }}</th>
                      </tr>
                    </thead>
                    <tbody>
                      @for (l of items(); track $index) {
                        <tr>
                          <td dir="auto">{{ l.description }}</td>
                          <td class="num">{{ l.amount === null ? '—' : (l.amount | money) }}</td>
                        </tr>
                      }
                    </tbody>
                    <tfoot>
                      <tr>
                        <td>
                          <strong>{{ 'ai.contract.sum' | translate }}</strong>
                        </td>
                        <td class="num">
                          <strong>{{ c.sum | money }}</strong>
                        </td>
                      </tr>
                      @if (c.subtotal !== null) {
                        <tr>
                          <td>{{ 'ai.contract.subtotal' | translate }}</td>
                          <td class="num">{{ c.subtotal | money }}</td>
                        </tr>
                      }
                      @if (c.deposit) {
                        <tr>
                          <td>{{ 'ai.contract.deposit' | translate }}</td>
                          <td class="num">{{ c.deposit | money }}</td>
                        </tr>
                      }
                      @if (c.payable !== null) {
                        <tr>
                          <td>{{ 'ai.contract.payable' | translate }}</td>
                          <td class="num">{{ c.payable | money }}</td>
                        </tr>
                      }
                    </tfoot>
                  </table>
                  @if (c.difference === null) {
                    <p class="status muted">
                      <mat-icon>info</mat-icon>{{ 'ai.contract.noTotal' | translate }}
                    </p>
                  } @else if (c.difference === 0) {
                    <p class="status ok">
                      <mat-icon>check_circle</mat-icon
                      >{{
                        (c.includesDeposit ? 'ai.contract.totalOkDeposit' : 'ai.contract.totalOk')
                          | translate: { sum: c.sum, deposit: c.deposit, payable: c.payable }
                      }}
                    </p>
                  } @else {
                    <p class="status warn">
                      <mat-icon>error</mat-icon
                      >{{ 'ai.contract.totalMismatch' | translate: { diff: c.difference } }}
                    </p>
                  }
                </div>
                @if (chartSeries()[0].data.length > 1) {
                  <app-chart-card
                    type="doughnut"
                    [title]="'ai.contract.chart' | translate"
                    [labels]="chartLabels()"
                    [series]="chartSeries()"
                    [showLegend]="false"
                  />
                }
              </div>
            </div>
          }
        }

        <!-- 4) الملاحظات -->
        <div class="findings">
          @for (s of sections; track s.key) {
            @if (r[s.key].length) {
              <div class="card finding" [class]="'f-' + s.tone">
                <h3>
                  <mat-icon>{{ s.icon }}</mat-icon>{{ 'ai.contract.' + s.key | translate }}
                  <span class="count">{{ r[s.key].length }}</span>
                </h3>
                <ul>
                  @for (x of r[s.key]; track $index) {
                    <li dir="auto">{{ x }}</li>
                  }
                </ul>
              </div>
            }
          }
        </div>
        @if (r.cancellation) {
          <div class="card finding f-neutral">
            <h3><mat-icon>event_busy</mat-icon>{{ 'ai.contract.cancellation' | translate }}</h3>
            <!-- لا نعرض جملة النموذج إن خالفت نص العقد (عكس الشرط أو استرداد غير مذكور). -->
            @if (r.cancellationCheck?.verified !== false) {
              <p dir="auto">{{ r.cancellation }}</p>
            } @else if (r.cancellationCheck?.evidence) {
              <p class="status warn">
                <mat-icon>error</mat-icon>{{ 'ai.contract.cancelVerify' | translate }}
              </p>
            } @else {
              <p dir="auto">{{ r.cancellation }}</p>
              <p class="muted small">{{ 'ai.contract.cancelNotInText' | translate }}</p>
            }
            @if (r.cancellationCheck?.evidence; as ev) {
              <p class="muted small">{{ 'ai.contract.evidence' | translate }}</p>
              <blockquote dir="auto">{{ ev }}</blockquote>
              @if (r.cancellationCheck?.penalty != null) {
                <!-- محسوبة من النص، بلا حكم «رسوم أم استرداد»: الجملة أعلاه هي المرجع. -->
                <p>
                  {{ 'ai.contract.penalty' | translate: { amount: r.cancellationCheck!.penalty } }}
                </p>
              }
            } @else if (r.cancellationCheck?.verified === null) {
              <p class="muted small">{{ 'ai.contract.cancelUnverified' | translate }}</p>
            }
          </div>
        }

        <!-- 5) النص مع التمييز -->
        @if (marked()) {
          <details class="card marked-card">
            <summary>
              <mat-icon>highlight</mat-icon>{{ 'ai.contract.markedText' | translate }}
              <span class="legend">
                <mark class="cost">{{ 'ai.contract.hiddenCosts' | translate }}</mark>
                <mark class="risk">{{ 'ai.contract.risks' | translate }}</mark>
              </span>
            </summary>
            <p class="marked" dir="auto">
              @for (s of segments(); track $index) {
                @if (s.kind) {
                  <mark [class]="s.kind">{{ s.text }}</mark>
                } @else {
                  <!-- عنصر لا نص حر: المسافات حول النص في القالب لا تُضاف إلى نص العقد -->
                  <span>{{ s.text }}</span>
                }
              }
            </p>
          </details>
        }
        <app-report-download [build]="buildReport" />
        <p class="muted small">{{ 'ai.contract.disclaimer' | translate }}</p>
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
    .card h2 {
      font-size: var(--fs-lg);
    }
    .card h3 {
      font-size: var(--fs-md, 1rem);
    }
    .file-input {
      position: absolute;
      inline-size: 1px;
      block-size: 1px;
      opacity: 0;
      pointer-events: none;
    }
    .drop {
      position: relative;
      display: grid;
      justify-items: center;
      gap: var(--space-2);
      padding: var(--space-6, 40px) var(--space-4);
      border: 2px dashed var(--border);
      border-radius: var(--radius);
      background: var(--surface);
      text-align: center;
      cursor: pointer;
      transition:
        border-color 0.15s,
        background 0.15s;
    }
    .drop:hover,
    .drop.dragging {
      border-color: var(--primary);
      background: var(--primary-soft);
    }
    .drop:focus-within {
      outline: 2px solid var(--primary);
      outline-offset: 2px;
    }
    .drop-icon {
      font-size: 40px;
      inline-size: 40px;
      block-size: 40px;
      color: var(--primary);
    }
    .file {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-3);
    }
    .file-icon {
      display: grid;
      place-items: center;
      inline-size: 48px;
      block-size: 48px;
      border-radius: var(--radius-sm);
      background: var(--primary-soft);
      color: var(--primary);
    }
    .file-info {
      display: grid;
      gap: 2px;
      flex: 1;
      min-width: 160px;
    }
    .file-actions {
      display: flex;
      align-items: center;
      gap: var(--space-2);
    }
    .link-btn {
      position: relative;
      display: inline-flex;
      align-items: center;
      gap: var(--space-1);
      color: var(--primary);
      cursor: pointer;
    }
    .overview {
      border-inline-start: 6px solid var(--success);
    }
    .overview.lvl-medium {
      border-inline-start-color: var(--warning);
    }
    .overview.lvl-high {
      border-inline-start-color: var(--danger);
    }
    .overview-head {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: var(--space-2);
    }
    .overview-head h2 {
      margin: 0 0 var(--space-2);
    }
    .level {
      display: inline-flex;
      align-items: center;
      gap: var(--space-1);
      padding: 4px 12px;
      border-radius: 99px;
      font-weight: 700;
      background: var(--primary-soft);
    }
    .lvl-low .level {
      color: var(--success);
    }
    .lvl-medium .level {
      color: var(--warning);
    }
    .lvl-high .level {
      color: var(--danger);
    }
    .summary {
      margin: 0 0 var(--space-2);
      line-height: 1.8;
    }
    .tiles {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 140px), 1fr));
      gap: var(--space-3);
      margin-top: var(--space-3);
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
    .warn-tile:not(.zero) strong {
      color: var(--warning);
    }
    .danger-tile:not(.zero) strong {
      color: var(--danger);
    }
    .info-tile:not(.zero) strong {
      color: var(--info, var(--primary));
    }
    .money-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr));
      gap: var(--space-4);
      align-items: start;
    }
    .table-wrap {
      overflow-x: auto;
    }
    table {
      inline-size: 100%;
      border-collapse: collapse;
    }
    th,
    td {
      padding: var(--space-2) var(--space-3);
      border-block-end: 1px solid var(--border);
      text-align: start;
    }
    th {
      color: var(--muted);
      font-weight: 600;
      font-size: var(--fs-sm);
    }
    .num {
      text-align: end;
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }
    tfoot td {
      border-block-end: none;
      background: var(--primary-soft);
    }
    .status {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      margin: var(--space-3) 0 0;
    }
    .findings {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr));
      gap: var(--space-4);
    }
    .finding {
      margin-bottom: var(--space-4);
      border-inline-start: 5px solid var(--border);
    }
    .f-warning {
      border-inline-start-color: var(--warning);
    }
    .f-danger {
      border-inline-start-color: var(--danger);
    }
    .f-info {
      border-inline-start-color: var(--info, var(--primary));
    }
    .f-warning h3 mat-icon {
      color: var(--warning);
    }
    .f-danger h3 mat-icon {
      color: var(--danger);
    }
    .f-info h3 mat-icon {
      color: var(--info, var(--primary));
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
    .finding ul {
      margin: 0;
      padding-inline-start: var(--space-5);
      display: grid;
      gap: var(--space-2);
    }
    .finding p {
      margin: 0;
    }
    .marked-card summary {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-2);
      cursor: pointer;
      font-weight: 600;
    }
    .legend {
      display: inline-flex;
      gap: var(--space-2);
      margin-inline-start: auto;
      font-weight: 400;
      font-size: var(--fs-sm);
    }
    .marked {
      margin: var(--space-3) 0 0;
      line-height: 2;
      white-space: pre-wrap;
    }
    mark.cost {
      background: color-mix(in srgb, var(--warning) 30%, transparent);
      color: inherit;
      border-radius: 4px;
      padding: 0 2px;
    }
    mark.risk {
      background: color-mix(in srgb, var(--danger) 25%, transparent);
      color: inherit;
      border-radius: 4px;
      padding: 0 2px;
    }
  `,
})
export class ContractAnalyzerPage implements OnInit {
  private readonly ai = inject(AiToolsService);
  private readonly rfqs = inject(RfqService);
  private readonly translate = inject(TranslateService);
  private readonly language = inject(LanguageService);

  /** من تفاصيل طلب عرض السعر: يُجهَّز نص العرض تلقائياً (لا يُحلَّل قبل ضغط الزر). */
  readonly rfq = input<string>();
  readonly quote = input<string>();

  protected readonly accept =
    '.pdf,.docx,.txt,.md,.csv,image/*,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  protected readonly maxChars = MAX_CONTRACT_CHARS;
  protected readonly sections = [
    { key: 'hiddenCosts', icon: 'payments', tone: 'warning' },
    { key: 'risks', icon: 'gavel', tone: 'danger' },
    { key: 'missing', icon: 'rule', tone: 'info' },
  ] as const;

  protected readonly source = signal<Source | null>(null);
  protected readonly reading = signal(false);
  protected readonly dragging = signal(false);
  protected readonly fileError = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly result = signal<ContractAnalysis | null>(null);
  /** النص الذي حُلِّل فعلاً (فارغ للصور: لا نص حرفي لتمييزه). */
  private readonly analyzed = signal('');
  protected readonly segments = computed(() =>
    highlightSegments(this.analyzed(), this.result()?.highlights ?? []),
  );
  protected readonly marked = computed(() => this.segments().some((s) => s.kind));
  protected readonly check = computed(() => {
    const r = this.result();
    return r ? checkContractTotal(r.lines, r.statedTotal) : null;
  });
  /** البنود الفعلية فقط (لا المجاميع ولا المطلوب ولا التأمين). */
  protected readonly items = computed(() =>
    (this.result()?.lines ?? []).filter(
      (l) => (l.kind ?? 'item') === 'item' || l.kind === 'discount',
    ),
  );
  protected readonly risk = computed(() => {
    const r = this.result();
    const c = this.check();
    return r && c ? contractRisk({ ...r, difference: c.difference }) : null;
  });
  protected readonly chartLabels = computed(() =>
    this.items()
      .filter((l) => (l.amount ?? 0) > 0)
      .map((l) => (l.description.length > 28 ? l.description.slice(0, 27) + '…' : l.description)),
  );
  protected readonly chartSeries = computed<ChartSeries[]>(() => [
    {
      label: this.translate.instant('ai.contract.col.amount'),
      data: this.items()
        .filter((l) => (l.amount ?? 0) > 0)
        .map((l) => l.amount!),
    },
  ]);
  private running?: Subscription;

  ngOnInit(): void {
    const rfqId = this.rfq();
    const quoteId = this.quote();
    if (!rfqId || !quoteId) return;
    this.rfqs.getById(rfqId).subscribe({
      next: (r) => {
        const q = r.quotes.find((x) => x.id === quoteId);
        if (!q || this.source()) return;
        this.source.set({
          kind: 'quote',
          name: q.businessName,
          text: [
            r.title,
            q.businessName,
            this.translate.instant('ai.contract.quotePrice', { amount: q.price }),
            q.details,
          ].join('\n\n'),
        });
      },
      error: () => this.error.set('ai.contract.quoteMissing'),
    });
  }

  protected pick(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    // نفس الملف مرة أخرى يُطلق change من جديد.
    input.value = '';
    if (file) void this.load(file);
  }

  protected drop(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(false);
    const file = event.dataTransfer?.files?.[0];
    if (file && !this.reading()) void this.load(file);
  }

  private async load(file: File): Promise<void> {
    this.fileError.set(null);
    this.reading.set(true);
    try {
      const s = await readContractFile(file);
      this.source.set(s);
      this.cancel();
      this.result.set(null);
      this.error.set(null);
    } catch (err) {
      const code = err instanceof ContractFileError ? err.code : 'read';
      this.fileError.set(`ai.contract.file.${code}`);
    } finally {
      this.reading.set(false);
    }
  }

  protected clear(): void {
    this.cancel();
    this.source.set(null);
    this.result.set(null);
    this.fileError.set(null);
    this.error.set(null);
  }

  protected icon(s: Source): string {
    if (s.kind === 'images') return /\.pdf$/i.test(s.name) ? 'picture_as_pdf' : 'image';
    if (s.kind === 'quote') return 'request_quote';
    return /\.pdf$/i.test(s.name)
      ? 'picture_as_pdf'
      : /\.docx$/i.test(s.name)
        ? 'description'
        : 'article';
  }

  protected meta(s: Source): string {
    if (s.kind === 'quote') return this.translate.instant('ai.contract.quoteMeta');
    const size =
      s.size >= 1024 * 1024
        ? `${(s.size / 1024 / 1024).toFixed(1)} MB`
        : `${Math.max(1, Math.round(s.size / 1024))} KB`;
    const parts = [size];
    if (s.pages) parts.push(this.translate.instant('ai.contract.pages', { n: s.pages }));
    if (s.kind === 'text') parts.push(this.translate.instant('ai.contract.chars', { n: s.chars }));
    return parts.join(' · ');
  }

  protected analyze(): void {
    const s = this.source();
    if (!s || this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    this.result.set(null);
    const text = s.kind === 'images' ? '' : s.text;
    this.analyzed.set(text);
    const call: Observable<ContractAnalysis> =
      s.kind === 'images'
        ? this.ai.contractAnalysisFromImages(s.images)
        : this.ai.contractAnalysis(text);
    this.running = call.subscribe({
      next: (r) => this.result.set(r),
      error: (err: unknown) => {
        this.busy.set(false);
        this.error.set(aiErrorKey(err));
      },
      complete: () => this.busy.set(false),
    });
  }

  /** تقرير PDF: الملخص ومستوى الانتباه والبنود والتحقق من المجموع وكل الملاحظات. */
  protected readonly buildReport = (): ReportDoc | null => {
    const r = this.result();
    const c = this.check();
    const k = this.risk();
    const src = this.source();
    if (!r || !c || !k) return null;
    const t = (key: string, p?: Record<string, unknown>) =>
      this.translate.instant(key, p) as string;
    const fmt = (n: number) => new MoneyPipe().transform(n) as string;
    const tone = k.level === 'low' ? 'good' : k.level === 'medium' ? 'warn' : 'bad';
    const blocks: ReportDoc['blocks'] = [
      {
        type: 'stats',
        items: [
          { label: t('ai.contract.level.' + k.level), value: String(Math.round(k.score)), tone },
          { label: t('ai.contract.tile.lines'), value: String(this.items().length) },
          { label: t('ai.contract.tile.total'), value: fmt(c.payable ?? c.sum) },
          {
            label: t('ai.contract.hiddenCosts'),
            value: String(r.hiddenCosts.length),
            tone: r.hiddenCosts.length ? 'warn' : undefined,
          },
          {
            label: t('ai.contract.risks'),
            value: String(r.risks.length),
            tone: r.risks.length ? 'bad' : undefined,
          },
        ],
      },
      {
        type: 'text',
        title: t('ai.contract.summary'),
        text: [r.summary, t('ai.contract.levelNote.' + k.level)].filter(Boolean).join('\n'),
        tone,
      },
    ];
    if (this.items().length)
      blocks.push({
        type: 'table',
        title: t('ai.contract.lines'),
        head: [t('ai.contract.col.item'), t('ai.contract.col.amount')],
        rows: this.items().map((l) => [l.description, l.amount === null ? '—' : fmt(l.amount)]),
        foot: [
          [t('ai.contract.sum'), fmt(c.sum)],
          ...(c.subtotal !== null ? [[t('ai.contract.subtotal'), fmt(c.subtotal)]] : []),
          ...(c.deposit ? [[t('ai.contract.deposit'), fmt(c.deposit)]] : []),
          ...(c.payable !== null ? [[t('ai.contract.payable'), fmt(c.payable)]] : []),
        ],
      });
    blocks.push({
      type: 'text',
      tone: c.difference === null ? 'info' : c.difference === 0 ? 'good' : 'bad',
      text:
        c.difference === null
          ? t('ai.contract.noTotal')
          : c.difference === 0
            ? t(c.includesDeposit ? 'ai.contract.totalOkDeposit' : 'ai.contract.totalOk', {
                sum: c.sum,
                deposit: c.deposit,
                payable: c.payable,
              })
            : t('ai.contract.totalMismatch', { diff: c.difference }),
    });
    if (r.hiddenCosts.length)
      blocks.push({
        type: 'list',
        title: t('ai.contract.hiddenCosts'),
        items: r.hiddenCosts,
        tone: 'warn',
      });
    if (r.risks.length)
      blocks.push({ type: 'list', title: t('ai.contract.risks'), items: r.risks, tone: 'bad' });
    if (r.missing.length)
      blocks.push({
        type: 'list',
        title: t('ai.contract.missing'),
        items: r.missing,
        tone: 'info',
      });
    if (r.cancellation) {
      const k = r.cancellationCheck;
      const text = [
        k?.verified === false && k.evidence ? t('ai.contract.cancelVerify') : r.cancellation,
        k?.evidence
          ? `${t('ai.contract.evidence')} «${k.evidence}»`
          : k?.verified === null
            ? t('ai.contract.cancelUnverified')
            : k?.verified === false
              ? t('ai.contract.cancelNotInText')
              : '',
        k?.penalty != null ? t('ai.contract.penalty', { amount: k.penalty }) : '',
      ];
      blocks.push({
        type: 'text',
        title: t('ai.contract.cancellation'),
        text: text.filter(Boolean).join('\n'),
        tone: k?.verified === false ? 'warn' : undefined,
      });
    }
    blocks.push({ type: 'text', text: t('ai.contract.disclaimer') });
    return {
      fileName: `${t('ai.tools.contract.title')}${src && src.kind !== 'quote' ? '-' + src.name.replace(/\.[^.]+$/, '') : ''}`,
      title: t('ai.tools.contract.title'),
      subtitle: src ? (src.kind === 'quote' ? t('ai.contract.fromQuote') : src.name) : undefined,
      ...reportMeta(this.translate),
      blocks,
    };
  };

  protected cancel(): void {
    this.running?.unsubscribe();
    this.busy.set(false);
  }

  /** حجم الملف الأقصى بالميغابايت، لرسالة الخطأ. */
  protected readonly maxMb = MAX_FILE_BYTES / 1024 / 1024;
}
