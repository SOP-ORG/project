import { Component, DestroyRef, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { TranslatePipe } from '@ngx-translate/core';
import { Subscription } from 'rxjs';
import { aiErrorKey } from '../../../core/services/ai.service';
import { AiFeaturesService } from '../../../core/services/ai-features.service';
import { LanguageService } from '../../../core/services/language.service';
import { SpeechError, SpeechLang, SpeechService } from '../../../core/services/speech.service';
import { ToastService } from '../../../core/services/toast.service';
import { VoiceFillDirective } from './voice-fill.directive';

type State = 'idle' | 'listening' | 'typing' | 'thinking';

/**
 * زر «املأ بالصوت» لأدوات الذكاء الاصطناعي: يستمع لما يقوله المستخدم (أو يكتبه إن لم يدعم
 * المتصفح الصوت)، ثم يستنتج النموذج قيم الحقول، ويضعها في حقول النموذج المحيط [appVoiceFill]
 * ليراجعها المستخدم قبل التشغيل.
 */
@Component({
  selector: 'app-voice-fill',
  imports: [FormsModule, MatButtonModule, MatIconModule, MatProgressSpinnerModule, TranslatePipe],
  template: `
    <div class="bar">
      <button
        mat-stroked-button
        type="button"
        class="go"
        [class.live]="state() === 'listening'"
        (click)="state() === 'listening' ? finish() : start()"
        [disabled]="state() === 'thinking'"
        [attr.aria-expanded]="state() !== 'idle'"
      >
        <mat-icon>{{ state() === 'listening' ? 'stop_circle' : 'mic' }}</mat-icon>
        {{ (state() === 'listening' ? 'ai.voice.done' : 'ai.voice.fill') | translate }}
      </button>
      @if (state() === 'idle') {
        <span class="hint">{{ hint() || ('ai.voice.fillHint' | translate) }}</span>
      }
    </div>

    @if (state() !== 'idle') {
      <div class="panel" role="status" aria-live="polite">
        @switch (state()) {
          @case ('listening') {
            <p class="heard">
              <span class="pulse" aria-hidden="true"></span>
              {{ heard() || ('ai.voice.listening' | translate) }}
            </p>
            <div class="row">
              <button mat-button type="button" (click)="switchLang()">
                <mat-icon>translate</mat-icon>
                {{ lang() === 'ar' ? 'عربي' : 'English' }}
              </button>
              <button mat-button type="button" (click)="typeInstead()">
                <mat-icon>keyboard</mat-icon>
                {{ 'ai.voice.typeInstead' | translate }}
              </button>
              <button mat-button type="button" (click)="reset()">
                {{ 'common.cancel' | translate }}
              </button>
            </div>
          }
          @case ('typing') {
            <textarea
              [(ngModel)]="typed"
              rows="2"
              [placeholder]="'ai.voice.typePlaceholder' | translate"
              [attr.aria-label]="'ai.voice.typePlaceholder' | translate"
              (keydown.enter)="$event.preventDefault(); submitTyped()"
            ></textarea>
            <div class="row">
              <button mat-flat-button type="button" (click)="submitTyped()" [disabled]="!typed.trim()">
                <mat-icon>auto_awesome</mat-icon>
                {{ 'ai.voice.fillFields' | translate }}
              </button>
              @if (speech.canListen) {
                <button mat-button type="button" (click)="start()">
                  <mat-icon>mic</mat-icon>
                  {{ 'ai.voice.speak' | translate }}
                </button>
              }
              <button mat-button type="button" (click)="reset()">
                {{ 'common.cancel' | translate }}
              </button>
            </div>
          }
          @case ('thinking') {
            <p class="heard">
              <mat-spinner diameter="18" />
              {{ 'ai.voice.thinking' | translate }}
            </p>
            @if (heard()) {
              <p class="quote">«{{ heard() }}»</p>
            }
            <div class="row">
              <button mat-button type="button" (click)="reset()">
                {{ 'ai.cancel' | translate }}
              </button>
            </div>
          }
        }
      </div>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: var(--space-2);
      margin-block-end: var(--space-3);
      /* يأخذ سطراً كاملاً داخل شبكة الحقول أو صفّها */
      grid-column: 1 / -1;
      flex-basis: 100%;
    }
    .bar {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: var(--space-2) var(--space-3);
    }
    .go.live {
      color: var(--danger);
      border-color: var(--danger);
    }
    .hint {
      font-size: var(--fs-sm, 0.875rem);
      color: var(--muted);
    }
    .panel {
      display: grid;
      gap: var(--space-2);
      padding: var(--space-3);
      border: 1px dashed var(--primary);
      border-radius: var(--radius, 12px);
      background: var(--primary-soft);
    }
    .heard {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      margin: 0;
      min-height: 24px;
      line-height: 1.5;
    }
    .quote {
      margin: 0;
      color: var(--muted);
      font-size: var(--fs-sm, 0.875rem);
    }
    .row {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
    }
    textarea {
      width: 100%;
      box-sizing: border-box;
      padding: var(--space-2);
      border: 1px solid var(--border);
      border-radius: 8px;
      background: var(--bg);
      color: var(--text);
      font: inherit;
      resize: vertical;
    }
    .pulse {
      flex: none;
      width: 10px;
      height: 10px;
      border-radius: 50%;
      background: var(--danger);
      animation: pulse 1s ease-in-out infinite;
    }
    @keyframes pulse {
      50% {
        opacity: 0.3;
        scale: 0.7;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .pulse {
        animation: none;
      }
    }
  `,
})
export class VoiceFillComponent {
  /** حاوية الحقول إن لم يكن الزر داخلها. */
  readonly for = input<VoiceFillDirective | null>(null);
  /** تلميح خاص بالأداة، مثل «قل: 150 ضيفاً، عرس، قاعة 20 في 30». */
  readonly hint = input<string>('');

  protected readonly speech = inject(SpeechService);
  private readonly parent = inject(VoiceFillDirective, { optional: true });
  private readonly features = inject(AiFeaturesService);
  private readonly toast = inject(ToastService);
  private readonly language = inject(LanguageService);

  protected readonly state = signal<State>('idle');
  protected readonly heard = signal('');
  protected readonly lang = signal<SpeechLang>(this.language.lang() === 'en' ? 'en' : 'ar');
  protected typed = '';
  private sub?: Subscription;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.sub?.unsubscribe());
  }

  private get target(): VoiceFillDirective | null {
    return this.for() ?? this.parent;
  }

  protected start(): void {
    this.sub?.unsubscribe();
    if (!this.speech.canListen) {
      this.typeInstead();
      return;
    }
    this.heard.set('');
    this.state.set('listening');
    this.sub = this.speech.listen(this.lang()).subscribe({
      next: (chunk) => {
        this.heard.set(chunk.text);
        if (chunk.final) this.fill(chunk.text);
      },
      error: (err: unknown) => {
        const code = err instanceof SpeechError ? err.code : 'failed';
        if (code === 'noSpeech') {
          this.toast.info('ai.voice.errors.noSpeech');
          this.state.set('idle');
        } else {
          this.toast.error(`ai.voice.errors.${code}`);
          // بلا ميكروفون: الكتابة تؤدي نفس الغرض
          this.typeInstead();
        }
      },
    });
  }

  /** ينهي الاستماع ويعتمد ما قيل. */
  protected finish(): void {
    this.speech.stop();
  }

  protected switchLang(): void {
    this.lang.update((l) => (l === 'ar' ? 'en' : 'ar'));
    this.start();
  }

  protected typeInstead(): void {
    this.sub?.unsubscribe();
    this.typed = this.heard();
    this.state.set('typing');
  }

  protected submitTyped(): void {
    const text = this.typed.trim();
    if (!text) return;
    this.heard.set(text);
    this.fill(text);
  }

  protected reset(): void {
    this.sub?.unsubscribe();
    this.state.set('idle');
    this.heard.set('');
    this.typed = '';
  }

  private fill(text: string, filledBefore = 0, seen?: Set<string>): void {
    const all = this.target?.collect() ?? [];
    // الجولة الثانية: الحقول التي ظهرت بعد التعبئة الأولى فقط (مثل «عدد الأيام» بعد اختيار الإيجار).
    const fields = seen ? all.filter((f) => !seen.has(fieldKey(f.spec))) : all;
    if (!fields.length) {
      if (seen) this.done(filledBefore);
      else {
        this.toast.info('ai.voice.noFields');
        this.reset();
      }
      return;
    }
    this.sub?.unsubscribe();
    this.state.set('thinking');
    this.sub = this.features
      .formFill(
        text,
        fields.map((f) => f.spec),
      )
      .subscribe({
        next: (values) => {
          let n = 0;
          fields.forEach((f, i) => {
            const v = values[`f${i}`];
            if (v === null || v === undefined) return;
            f.apply(v);
            n++;
          });
          if (seen || !n) {
            this.done(filledBefore + n);
            return;
          }
          // ننتظر إعادة رسم الصفحة ثم نملأ ما ظهر من حقول جديدة.
          const known = new Set(all.map((f) => fieldKey(f.spec)));
          setTimeout(() => this.fill(text, n, known), 120);
        },
        error: (err: unknown) => {
          if (seen) {
            this.done(filledBefore);
            return;
          }
          this.toast.error(aiErrorKey(err));
          this.state.set('typing');
          this.typed = text;
        },
      });
  }

  private done(n: number): void {
    if (n) this.toast.success('ai.voice.filled', { n });
    else this.toast.info('ai.voice.nothing');
    this.reset();
  }
}

function fieldKey(f: { kind: string; label: string }): string {
  return `${f.kind}|${f.label}`;
}
