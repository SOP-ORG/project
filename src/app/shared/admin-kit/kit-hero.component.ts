import { Component, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

export interface KitKpi {
  /** نص جاهز (مترجَم من المتصل). */
  label: string;
  value: string | number;
  icon: string;
  /** kit-t-accent | kit-t-success | kit-t-warn | kit-t-info | kit-t-ink | kit-t-danger */
  tone?: string;
}

/**
 * رأس صفحات الإدارة: عنوان + وصف + بطاقات أرقام زجاجية. يمرّر `[kitActions]` زرّاً بجانب العنوان.
 * التنسيق في styles/_admin-kit.scss.
 */
@Component({
  selector: 'app-kit-hero',
  imports: [MatIconModule],
  template: `
    <div class="title kit-glass">
      <div>
        <h2>{{ title() }}</h2>
        @if (subtitle()) {
          <p>{{ subtitle() }}</p>
        }
      </div>
      <ng-content select="[kitActions]" />
    </div>
    @if (kpis().length) {
      <div class="kpis">
        @for (k of kpis(); track k.label) {
          <div class="kpi kit-glass">
            <span class="ico kit-tint round" [class]="k.tone ?? 'kit-t-accent'">
              <mat-icon>{{ k.icon }}</mat-icon>
            </span>
            <div>
              <span class="label">{{ k.label }}</span>
              <strong>{{ k.value }}</strong>
            </div>
          </div>
        }
      </div>
    }
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: minmax(240px, 1fr) minmax(0, 2.2fr);
      gap: 16px;
      align-items: stretch;
    }
    :host:not(:has(.kpis)) {
      grid-template-columns: 1fr;
    }
    .title {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
      padding: 22px 26px;
    }
    h2 {
      margin: 0;
      font-size: clamp(1.7rem, 3vw, 2.3rem);
    }
    p {
      margin: 6px 0 0;
      color: var(--muted);
    }
    .kpis {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
      gap: 12px;
    }
    .kpi {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 14px 16px;
    }
    .ico {
      width: 46px;
      height: 46px;
    }
    strong {
      display: block;
      font-size: 1.9rem;
      line-height: 1.1;
    }
    .label {
      color: var(--muted);
      font-size: 0.85rem;
    }
    @media (max-width: 1100px) {
      :host {
        grid-template-columns: 1fr;
      }
    }
  `,
})
export class KitHeroComponent {
  readonly title = input.required<string>();
  readonly subtitle = input('');
  readonly kpis = input<KitKpi[]>([]);
}
