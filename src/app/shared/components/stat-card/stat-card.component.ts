import { Component, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

/** بطاقة إحصائية: رقم كبير + عنوان + أيقونة + تلميح اختياري. [الدليل: StatCardComponent] */
@Component({
  selector: 'app-stat-card',
  imports: [MatIconModule],
  template: `
    <div class="stat">
      @if (icon()) {
        <mat-icon class="icon" [style.color]="color()">{{ icon() }}</mat-icon>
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
      gap: 14px;
      padding: 18px;
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--surface);
    }
    .icon {
      width: 40px;
      height: 40px;
      font-size: 34px;
      flex-shrink: 0;
    }
    .body {
      display: grid;
      gap: 2px;
      min-width: 0;
    }
    .value {
      font-size: 1.6rem;
      font-weight: 700;
      line-height: 1.1;
    }
    .label {
      color: var(--muted);
      font-size: 0.9rem;
    }
    .hint {
      color: var(--muted);
      font-size: 0.78rem;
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
