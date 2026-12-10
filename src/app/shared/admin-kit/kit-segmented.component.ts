import { Component, input, model } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

export interface KitOption {
  value: string;
  /** نص جاهز (مترجَم من المتصل). */
  label: string;
  icon?: string;
  /** عدّاد صغير (يُخفى إذا 0 أو غير موجود). */
  badge?: number | null;
}

/** مفتاح تبديل على شكل أقراص (بديل mat-button-toggle) بلمسة برتقالية للعنصر المختار. */
@Component({
  selector: 'app-kit-segmented',
  imports: [MatIconModule],
  template: `
    @for (o of options(); track o.value) {
      <button
        type="button"
        role="tab"
        [class.on]="o.value === value()"
        [attr.aria-selected]="o.value === value()"
        (click)="value.set(o.value)"
      >
        @if (o.icon) {
          <mat-icon aria-hidden="true">{{ o.icon }}</mat-icon>
        }
        {{ o.label }}
        @if (o.badge) {
          <span class="badge">{{ o.badge }}</span>
        }
      </button>
    }
  `,
  styles: `
    :host {
      display: inline-flex;
      flex-wrap: wrap;
      gap: 4px;
      padding: 5px;
      border: 1px solid var(--glass-edge, var(--border));
      border-radius: 999px;
      background: var(--glass-frost, var(--surface));
      backdrop-filter: var(--glass-blur, none);
      box-shadow: 0 6px 20px var(--glass-shadow, transparent);
    }
    button {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 8px 16px;
      border: 0;
      border-radius: 999px;
      background: transparent;
      color: var(--muted);
      font: inherit;
      cursor: pointer;
      transition:
        background 0.2s,
        color 0.2s;
    }
    button:hover:not(.on) {
      color: var(--text);
    }
    button.on {
      background: var(--accent-soft);
      color: var(--accent-ink);
      font-weight: 700;
    }
    mat-icon {
      width: 18px;
      height: 18px;
      font-size: 18px;
    }
    .badge {
      display: inline-grid;
      place-items: center;
      min-width: 20px;
      height: 20px;
      padding-inline: 6px;
      border-radius: 999px;
      background: var(--accent);
      color: var(--on-primary);
      font-size: 0.75rem;
      font-weight: 700;
    }
  `,
})
export class KitSegmentedComponent {
  readonly options = input.required<KitOption[]>();
  readonly value = model.required<string>();
}
