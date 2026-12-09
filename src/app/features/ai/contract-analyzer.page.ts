import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { Subscription } from 'rxjs';
import { aiErrorKey } from '../../core/services/ai.service';
import { AiFeaturesService, ContractAnalysis } from '../../core/services/ai-features.service';
import { checkContractTotal } from '../../core/utils/ai-tools.utils';
import { MoneyPipe } from '../../shared/pipes/money.pipe';

/**
 * محلل العقود والعروض (الميزة 7): يلصق العميل نص العرض، فيستخرج النموذج البنود والشروط،
 * ويتحقق الكود من أن مجموع البنود يساوي الإجمالي المكتوب. النص لا يُحفظ. [الدليل: /ai/contract]
 */
@Component({
  selector: 'app-contract-analyzer-page',
  imports: [
    FormsModule,
    RouterLink,
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule,
    TranslatePipe,
    MoneyPipe,
  ],
  template: `
    <section class="container page">
      <a class="back" routerLink="/ai"
        ><mat-icon class="flip">arrow_forward</mat-icon> {{ 'ai.hub.title' | translate }}</a
      >
      <h1>{{ 'ai.tools.contract.title' | translate }}</h1>
      <p class="muted">{{ 'ai.contract.intro' | translate }}</p>

      <textarea
        class="big"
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
        <span class="muted small">{{ text.length }} / 8000</span>
      </div>
      @if (error()) {
        <p class="error">{{ error()! | translate }}</p>
      }

      @if (result(); as r) {
        <div class="panel">
          <h2>{{ 'ai.contract.summary' | translate }}</h2>
          <p>{{ r.summary }}</p>
        </div>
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
export class ContractAnalyzerPage {
  private readonly ai = inject(AiFeaturesService);

  protected readonly sections = ['hiddenCosts', 'risks', 'missing'] as const;
  protected text = '';
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly result = signal<ContractAnalysis | null>(null);
  protected readonly check = computed(() => {
    const r = this.result();
    return r ? checkContractTotal(r.lines, r.statedTotal) : null;
  });
  private running?: Subscription;

  protected analyze(): void {
    this.busy.set(true);
    this.error.set(null);
    this.result.set(null);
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
