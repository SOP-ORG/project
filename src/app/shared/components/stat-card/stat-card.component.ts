import { Component, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

/** بطاقة إحصائية: رقم كبير + عنوان + أيقونة + تلميح اختياري. [الدليل: StatCardComponent] */
@Component({
  selector: 'app-stat-card',
  imports: [MatIconModule],
  template: `
    <div class="stat">
      @if (icon()) {
        <span class="tile" [style.--c]="color()"><mat-icon class="icon">{{ icon() }}</mat-icon></span>
      }
      <div class="body">
        <span class="value">{{ value() }}</span>
        <span class="label">{{ label() }}</span>
        @if (hint()) {
          <span class="hint">{{ hint() }}</span>
        }
      </div>
    </div>
  `,
  styles: `
    .stat {
      display: flex;
      align-items: center;
      gap: var(--space-4);
      padding: var(--card-pad);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--surface);
      backdrop-filter: var(--glass);
      -webkit-backdrop-filter: var(--glass);
      box-shadow: var(--highlight), var(--shadow);
    }
    /* أيقونة داخل مربع ملوّن شفاف بلون البطاقة (لمسة حيوية) */
    .icon {
      width: 44px;
      height: 44px;
      padding: 10px;
      box-sizing: border-box;
      font-size: 24px;
      flex-shrink: 0;
      border-radius: var(--radius-sm);
      background: color-mix(in srgb, currentColor 14%, transparent);
    }
    .body {
      display: grid;
      gap: 2px;
      min-width: 0;
    }
    .value {
      /* الرقم يتناسب مع عرض البطاقة (container query) */
      font-size: clamp(1.25rem, 0.7rem + 6cqi, 1.875rem);
      font-weight: 700;
      line-height: 1.1;
      letter-spacing: -0.02em;
    }
    .label {
      color: var(--muted);
      font-size: var(--fs-md);
    }
    .hint {
      color: var(--muted);
      font-size: var(--fs-xs);
    }
  `,
})
export class StatCardComponent {
  readonly label = input('');
  readonly value = input<string | number>('');
  readonly icon = input<string>('');
  readonly hint = input<string>('');
  /** لون الأيقونة (متغيّر ثيم مثل var(--primary)). */
  readonly color = input('var(--primary)');
}
