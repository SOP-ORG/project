import { Component, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

/** بطاقة إحصائية: رقم كبير + عنوان + أيقونة + تلميح اختياري. [الدليل: StatCardComponent] */
@Component({
  selector: 'app-stat-card',
  imports: [MatIconModule],
  template: `
    <div class="stat">
      @if (icon()) {
        <span class="tile" [style.--c]="color()"
          ><mat-icon class="icon">{{ icon() }}</mat-icon></span
        >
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
      gap: 16px;
      padding: 20px;
      border: 1px solid var(--glass-edge, var(--border));
      border-radius: var(--radius-lg);
      background: var(--glass-frost, var(--surface));
      backdrop-filter: var(--glass-blur, none);
      box-shadow: 0 10px 34px var(--glass-shadow, transparent);
      transition:
        transform 0.25s ease,
        box-shadow 0.25s ease;
    }
    .stat:hover {
      transform: translateY(-3px);
      box-shadow: 0 16px 40px var(--glass-shadow, transparent);
    }
    .tile {
      display: grid;
      place-items: center;
      flex-shrink: 0;
      width: 52px;
      height: 52px;
      border-radius: 16px;
      color: var(--c);
      background: color-mix(in srgb, var(--c) 14%, transparent);
    }
    .icon {
      width: 28px;
      height: 28px;
      font-size: 28px;
    }
    .body {
      display: grid;
      gap: 2px;
      min-width: 0;
    }
    .value {
      font-size: 1.85rem;
      font-weight: 700;
      line-height: 1.1;
      letter-spacing: -0.02em;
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
