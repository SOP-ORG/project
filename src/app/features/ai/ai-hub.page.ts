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
  { path: '/ai/budget', key: 'budget', icon: 'savings' },
  { path: '/ai/visual-search', key: 'visualSearch', icon: 'image_search' },
  { path: '/ai/rent-or-buy', key: 'rentOrBuy', icon: 'balance' },
  { path: '/ai/contract', key: 'contract', icon: 'gavel' },
  { path: '/ai/analyzer', key: 'analyzer', icon: 'insights' },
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
  styles: `
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
      gap: 12px;
      margin-top: 16px;
    }
    .tool {
      display: grid;
      gap: 6px;
      padding: 18px;
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--surface);
      color: var(--text);
      text-decoration: none;
    }
    .tool:hover {
      border-color: var(--primary);
    }
    .tool mat-icon {
      color: var(--primary);
    }
    .muted {
      color: var(--muted);
    }
    .note {
      display: flex;
      align-items: center;
      gap: 6px;
      margin-top: 20px;
      font-size: 0.9rem;
    }
  `,
})
export class AiHubPage {
  protected readonly tools = AI_TOOLS;
}
