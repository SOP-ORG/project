import { Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';

const TOOLS = {
  designer: 'auto_awesome',
  roomScanner: 'photo_camera',
  layout: 'dashboard',
  visualSearch: 'image_search',
  budget: 'savings',
  rentOrBuy: 'balance',
  availability: 'event_available',
  contract: 'gavel',
  analyzer: 'insights',
  risk: 'shield',
  sustainability: 'eco',
} as const;

/** Shared input workspace; projected forms keep their original bindings and validation. */
@Component({
  selector: 'app-ai-tool-workspace',
  imports: [RouterLink, MatIconModule, TranslatePipe],
  template: `
    <a class="workspace-back" routerLink="/ai">
      <mat-icon class="back-arrow" aria-hidden="true">arrow_back</mat-icon>
      {{ 'ai.hub.title' | translate }}
    </a>
    <header class="workspace-heading">
      <span class="workspace-symbol"
        ><mat-icon aria-hidden="true">{{ icon() }}</mat-icon></span
      >
      <div>
        <h1>{{ 'ai.tools.' + tool() + '.title' | translate }}</h1>
        <p>{{ 'ai.workspace.' + tool() + '.intro' | translate }}</p>
      </div>
    </header>
    <div class="workspace-layout">
      <section
        class="input-surface"
        [attr.aria-label]="'ai.workspace.' + tool() + '.form' | translate"
      >
        <h2>{{ 'ai.workspace.' + tool() + '.form' | translate }}</h2>
        <ng-content />
      </section>
      <aside class="workspace-guide" [attr.aria-label]="'ai.workspace.guide' | translate">
        <mat-icon class="guide-icon" aria-hidden="true">tips_and_updates</mat-icon>
        <h2>{{ 'ai.workspace.before' | translate }}</h2>
        <p>{{ 'ai.workspace.' + tool() + '.needs' | translate }}</p>
        <div class="guide-outcome">
          <h3>
            <mat-icon aria-hidden="true">task_alt</mat-icon>{{ 'ai.workspace.outcome' | translate }}
          </h3>
          <p>{{ 'ai.workspace.' + tool() + '.outcome' | translate }}</p>
        </div>
      </aside>
    </div>
  `,
  styleUrl: './ai-tool-workspace.component.scss',
})
export class AiToolWorkspaceComponent {
  readonly tool = input.required<keyof typeof TOOLS>();
  protected readonly icon = computed(() => TOOLS[this.tool()]);
}
