import { Component, input, output } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';

/** سطر في سجل السكرتيرة: ما طلبه المستخدم (إن وُجد) وما ردّت به، نصاً كاملاً. */
export interface SecretaryEntry {
  id: number;
  /** نص الأمر كما كتبه أو قاله المستخدم. */
  ask?: string;
  replies: string[];
  time: string;
}

/**
 * سجل نصي مقروء لآخر أوامر السكرتيرة وردودها، بدل تعليق يختفي أو صوت فقط. «أعد القراءة»
 * تعيد عرض الرد ونطقه دون تنفيذ الأمر مرة ثانية.
 */
@Component({
  selector: 'app-secretary-history',
  imports: [MatIconModule, TranslatePipe],
  template: `
    <section class="history" [attr.aria-label]="'secretary.history' | translate">
      <header>
        <strong>{{ 'secretary.history' | translate }}</strong>
        <button type="button" class="x" (click)="closed.emit()" [attr.aria-label]="'common.close' | translate">
          <mat-icon aria-hidden="true">close</mat-icon>
        </button>
      </header>
      @if (entries().length) {
        <ol>
          @for (e of entries(); track e.id) {
            <li>
              @if (e.ask) {
                <p class="ask" dir="auto"><mat-icon aria-hidden="true">person</mat-icon><bdi>{{ e.ask }}</bdi></p>
              }
              @for (r of e.replies; track $index) {
                <p dir="auto">{{ r }}</p>
              }
              <span class="meta">
                <time>{{ e.time }}</time>
                <button type="button" class="replay" (click)="replay.emit(e)">
                  <mat-icon aria-hidden="true">replay</mat-icon>{{ 'secretary.replay' | translate }}
                </button>
              </span>
            </li>
          }
        </ol>
      } @else {
        <p class="empty">{{ 'secretary.historyEmpty' | translate }}</p>
      }
    </section>
  `,
  styles: `
    .history {
      inline-size: min(300px, calc(100vw - 32px));
      max-block-size: min(46vh, 360px);
      display: flex;
      flex-direction: column;
      background: var(--surface, #fff);
      color: var(--text, #26232b);
      border: 1px solid var(--border, #ddd);
      border-radius: 12px;
      box-shadow: 0 8px 24px rgba(38, 35, 43, 0.2);
      font-size: 0.85rem;
    }
    header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 6px 10px;
      border-block-end: 1px solid var(--border, #ddd);
    }
    ol {
      list-style: none;
      margin: 0;
      padding: 6px 10px;
      overflow-y: auto;
      display: grid;
      gap: 8px;
    }
    li + li {
      border-block-start: 1px dashed var(--border, #ddd);
      padding-block-start: 6px;
    }
    p {
      margin: 2px 0;
      line-height: 1.5;
    }
    .ask {
      display: flex;
      gap: 4px;
      align-items: center;
      font-weight: 600;
    }
    .ask mat-icon,
    .replay mat-icon {
      font-size: 16px;
      inline-size: 16px;
      block-size: 16px;
    }
    .meta {
      display: flex;
      justify-content: space-between;
      align-items: center;
      color: var(--muted, #666);
      font-size: 0.75rem;
    }
    button {
      background: none;
      border: 0;
      color: inherit;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 2px;
      padding: 4px;
      border-radius: 6px;
      font: inherit;
    }
    button:focus-visible {
      outline: 2px solid var(--brand-wine, #4c2030);
    }
    .empty {
      padding: 10px;
      color: var(--muted, #666);
    }
  `,
})
export class SecretaryHistoryComponent {
  readonly entries = input.required<SecretaryEntry[]>();
  readonly replay = output<SecretaryEntry>();
  readonly closed = output<void>();
}
