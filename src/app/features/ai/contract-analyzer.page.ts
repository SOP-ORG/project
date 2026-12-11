import { Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { VoiceFillDirective } from '../../shared/components/voice-fill/voice-fill.directive';
import { VoiceFillComponent } from '../../shared/components/voice-fill/voice-fill.component';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { RfqService } from '../../core/services/rfq.service';
import { Subscription } from 'rxjs';
import { aiErrorKey } from '../../core/services/ai.service';
import { AiToolsService, ContractAnalysis } from '../../core/services/ai-tools.service';
import { checkContractTotal, highlightSegments } from '../../core/utils/ai-tools.utils';
import { MoneyPipe } from '../../shared/pipes/money.pipe';

/**
 * محلل العقود والعروض (الميزة 7): يلصق العميل نص العرض، فيستخرج النموذج البنود والشروط،
 * ويتحقق الكود من أن مجموع البنود يساوي الإجمالي المكتوب. النص لا يُحفظ. [الدليل: /ai/contract]
 */
@Component({
  selector: 'app-contract-analyzer-page',
  imports: [
    VoiceFillDirective,
    VoiceFillComponent,
    FormsModule,
    RouterLink,
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule,
    TranslatePipe,
    MoneyPipe,
  ],
  template: `
    <section class="container page" appVoiceFill>
      <a class="back" routerLink="/ai"
        ><mat-icon class="flip">arrow_forward</mat-icon> {{ 'ai.hub.title' | translate }}</a
      >
      <h1>{{ 'ai.tools.contract.title' | translate }}</h1>
      <p class="muted">{{ 'ai.contract.intro' | translate }}</p>
      <app-voice-fill />

      <textarea
        class="big"
        [attr.aria-label]="'ai.tools.contract.title' | translate"
        [(ngModel)]="text"
        maxlength="8000"
        [placeholder]="'ai.contract.placeholder' | translate"
      ></textarea>
      <div class="controls">
        @if (busy()) {
          <span class="busy">
            <mat-spinner diameter="20" />{{ 'ai.thinking' | translate }}
            <button mat-button (click)="cancel()">{{ 'ai.cancel' | translate }}</button>
          </span>
        } @else {
          <button mat-flat-button [disabled]="text.trim().length < 30" (click)="analyze()">
            <mat-icon>fact_check</mat-icon>{{ 'ai.contract.go' | translate }}
          </button>
        }
        <span class="muted small" dir="ltr">{{ text.length }} / 8000</span>
      </div>
      @if (error()) {
        <p class="error">{{ error()! | translate }}</p>
      }

      @if (result(); as r) {
        <div class="panel">
          <h2>{{ 'ai.contract.summary' | translate }}</h2>
          <p>{{ r.summary }}</p>
        </div>
        @if (marked()) {
          <div class="panel">
            <div class="marked-head">
              <h2>{{ 'ai.contract.markedText' | translate }}</h2>
              <span class="legend">
                <mark class="cost">{{ 'ai.contract.hiddenCosts' | translate }}</mark>
                <mark class="risk">{{ 'ai.contract.risks' | translate }}</mark>
              </span>
            </div>
            <p class="marked">
              @for (s of segments(); track $index) {
                @if (s.kind) {
                  <mark [class]="s.kind">{{ s.text }}</mark>
                } @else {
                  <!-- عنصر لا نص حر: المسافات حول النص في القالب لا تُضاف إلى نص العقد -->
                  <span>{{ s.text }}</span>
                }
              }
            </p>
          </div>
        }
        @if (r.lines.length) {
          <div class="panel">
            <h2>{{ 'ai.contract.lines' | translate }}</h2>
            <table class="lines">
              @for (l of r.lines; track $index) {
                <tr>
                  <td>{{ l.description }}</td>
                  <td class="num">{{ l.amount === null ? '—' : (l.amount | money) }}</td>
                </tr>
              }
              @if (check(); as c) {
                <tr>
                  <td>
                    <strong>{{ 'ai.contract.sum' | translate }}</strong>
                  </td>
                  <td class="num">
                    <strong>{{ c.sum | money }}</strong>
                  </td>
                </tr>
                @if (c.statedTotal !== null) {
                  <tr>
                    <td>{{ 'ai.contract.stated' | translate }}</td>
                    <td class="num">{{ c.statedTotal | money }}</td>
                  </tr>
                }
              }
            </table>
            @if (check(); as c) {
              @if (c.difference === null) {
                <p class="muted small">{{ 'ai.contract.noTotal' | translate }}</p>
              } @else if (c.difference === 0) {
                <p class="ok small">{{ 'ai.contract.totalOk' | translate }}</p>
              } @else {
                <p class="warn">
                  {{ 'ai.contract.totalMismatch' | translate: { diff: c.difference } }}
                </p>
              }
            }
          </div>
        }
        <div class="grid2">
          @for (s of sections; track s) {
            @if (r[s].length) {
              <div class="panel">
                <h3>{{ 'ai.contract.' + s | translate }}</h3>
                <ul>
                  @for (x of r[s]; track $index) {
                    <li>{{ x }}</li>
                  }
                </ul>
              </div>
            }
          }
          <div class="panel">
            <h3>{{ 'ai.contract.cancellation' | translate }}</h3>
            <p>{{ r.cancellation || '—' }}</p>
          </div>
        </div>
        <p class="muted small">{{ 'ai.contract.disclaimer' | translate }}</p>
      }
    </section>
  `,
  styleUrl: './ai-tool.scss',
})
export class ContractAnalyzerPage implements OnInit {
  private readonly ai = inject(AiToolsService);
  private readonly rfqs = inject(RfqService);
  private readonly translate = inject(TranslateService);

  /** من تفاصيل طلب عرض السعر: يُعبّأ نص العرض تلقائياً (لا يُحلَّل قبل ضغط الزر). */
  readonly rfq = input<string>();
  readonly quote = input<string>();

  protected readonly sections = ['hiddenCosts', 'risks', 'missing'] as const;
  protected text = '';
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly result = signal<ContractAnalysis | null>(null);
  /** النص الذي حُلِّل فعلاً (قد يُعدَّل الحقل بعد التحليل). */
  private readonly analyzed = signal('');
  protected readonly segments = computed(() =>
    highlightSegments(this.analyzed(), this.result()?.highlights ?? []),
  );
  protected readonly marked = computed(() => this.segments().some((s) => s.kind));
  protected readonly check = computed(() => {
    const r = this.result();
    return r ? checkContractTotal(r.lines, r.statedTotal) : null;
  });
  private running?: Subscription;

  ngOnInit(): void {
    const rfqId = this.rfq();
    const quoteId = this.quote();
    if (!rfqId || !quoteId) return;
    this.rfqs.getById(rfqId).subscribe({
      next: (r) => {
        const q = r.quotes.find((x) => x.id === quoteId);
        if (!q || this.text.trim()) return;
        this.text = [
          r.title,
          q.businessName,
          this.translate.instant('ai.contract.quotePrice', { amount: q.price }),
          q.details,
        ].join('\n\n');
      },
      error: () => this.error.set('ai.contract.quoteMissing'),
    });
  }

  protected analyze(): void {
    this.busy.set(true);
    this.error.set(null);
    this.result.set(null);
    this.analyzed.set(this.text.trim());
    this.running = this.ai.contractAnalysis(this.text.trim()).subscribe({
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
