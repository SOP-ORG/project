import { Component } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';

interface AiTool {
  path: string;
  key: string;
  icon: string;
}

/** أدوات الذكاء الاصطناعي للعميل. [الدليل: جدول «أدوات الذكاء الاصطناعي»] */
export const AI_TOOLS: AiTool[] = [
  { path: '/ai/designer', key: 'designer', icon: 'auto_awesome' },
  { path: '/ai/room-scanner', key: 'roomScanner', icon: 'photo_camera' },
  { path: '/ai/layout', key: 'layout', icon: 'dashboard' },
  { path: '/ai/budget', key: 'budget', icon: 'savings' },
  { path: '/ai/visual-search', key: 'visualSearch', icon: 'image_search' },
  { path: '/ai/rent-or-buy', key: 'rentOrBuy', icon: 'balance' },
  { path: '/ai/contract', key: 'contract', icon: 'gavel' },
  { path: '/ai/analyzer', key: 'analyzer', icon: 'insights' },
  { path: '/ai/risk', key: 'risk', icon: 'shield' },
  { path: '/ai/sustainability', key: 'sustainability', icon: 'eco' },
  { path: '/ai/availability', key: 'availability', icon: 'event_available' },
];

/** مركز أدوات الذكاء الاصطناعي. [الدليل: AiHubPage، /ai] */
@Component({
  selector: 'app-ai-hub-page',
  imports: [RouterLink, MatIconModule, TranslatePipe],
  template: `
    <section class="container page">
      <h1>{{ 'ai.hub.title' | translate }}</h1>
      <p class="muted">{{ 'ai.hub.subtitle' | translate }}</p>
      <div class="grid">
        @for (t of tools; track t.path) {
          <a class="tool" [routerLink]="t.path">
            <mat-icon>{{ t.icon }}</mat-icon>
            <strong>{{ 'ai.tools.' + t.key + '.title' | translate }}</strong>
            <span class="muted">{{ 'ai.tools.' + t.key + '.desc' | translate }}</span>
          </a>
        }
      </div>
      <p class="note muted">
        <mat-icon>info</mat-icon>
        {{ 'ai.hub.note' | translate }}
      </p>
    </section>
  `,
  styleUrl: './ai-tool.scss',
  styles: `
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 240px), 1fr));
      gap: var(--space-3);
      margin-top: var(--space-4);
    }
    .tool {
      display: grid;
      align-content: start;
      gap: var(--space-2);
      transition:
        border-color 0.15s,
        transform 0.15s;
      padding: var(--space-5);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--surface);
      color: var(--text);
      text-decoration: none;
    }
    .tool:hover {
      border-color: var(--primary);
      transform: translateY(-2px);
    }
    .tool:focus-visible {
      outline: 2px solid var(--primary);
      outline-offset: 2px;
    }
    @media (prefers-reduced-motion: reduce) {
      .tool {
        transition: none;
      }
      .tool:hover {
        transform: none;
      }
    }
    .tool mat-icon {
      color: var(--primary);
    }
    /* على الهاتف: بطاقة مدمجة (الأيقونة بجانب العنوان) بدل 12 بطاقة طويلة */
    @media (max-width: 599px) {
      .grid {
        gap: var(--space-2);
      }
      .tool {
        grid-template-columns: auto 1fr;
        column-gap: var(--space-3);
        row-gap: var(--space-1);
        padding: var(--space-3) var(--space-4);
      }
      .tool mat-icon {
        grid-row: span 2;
        align-self: center;
      }
      .tool .muted {
        font-size: var(--fs-sm);
      }
    }
    .muted {
      color: var(--muted);
    }
    .note {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      margin-top: var(--space-5);
      font-size: var(--fs-md);
    }
  `,
})
export class AiHubPage {
  protected readonly tools = AI_TOOLS;
}
