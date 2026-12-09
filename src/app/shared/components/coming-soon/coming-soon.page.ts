import { Component, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';

/**
 * صفحة مؤقتة لمسار لم يُبنَ بعد. صاحب الصفحة يستبدلها بمكوّنه في ملف المسارات.
 * تقرأ من route.data: owner (رقم العضو المسؤول).
 */
@Component({
  selector: 'app-coming-soon',
  imports: [MatIconModule, TranslatePipe],
  template: `
    <section class="container placeholder">
      <mat-icon class="icon">construction</mat-icon>
      <h1>{{ 'comingSoon.title' | translate }}</h1>
      <p class="muted">{{ 'comingSoon.body' | translate }}</p>
      @if (owner()) {
        <p class="owner">{{ 'comingSoon.owner' | translate: { owner: owner() } }}</p>
      }
    </section>
  `,
  styles: `
    .placeholder {
      padding-block: var(--space-16);
      text-align: center;
    }
    .icon {
      width: 48px;
      height: 48px;
      font-size: 48px;
      color: var(--warning);
    }
    .owner {
      display: inline-block;
      padding: var(--space-1) var(--space-3);
      border-radius: 999px;
      background: var(--surface);
      border: 1px solid var(--border);
    }
  `,
})
export class ComingSoonPage {
  /** من route.data عبر withComponentInputBinding. */
  readonly owner = input<number>();
}
