import { Component, input, model } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';

/** شريط بحث + فلاتر زجاجي. الفلاتر تُمرَّر كمحتوى (مثلاً <label class="kit-select">). */
@Component({
  selector: 'app-kit-toolbar',
  host: { '[class.search-last]': 'searchLast()' },
  imports: [FormsModule, MatIconModule],
  template: `
    <label class="search">
      <mat-icon aria-hidden="true">search</mat-icon>
      <input
        type="search"
        name="q"
        [placeholder]="placeholder()"
        [attr.aria-label]="placeholder()"
        [ngModel]="q()"
        (ngModelChange)="q.set($event)"
      />
    </label>
    <ng-content />
  `,
  styles: `
    :host {
      display: flex;
      align-items: center;
      gap: 14px;
      flex-wrap: wrap;
      padding: 14px 16px;
      border: 1px solid var(--glass-edge, var(--border));
      border-radius: var(--radius-lg);
      background: var(--glass-frost, var(--surface));
      backdrop-filter: var(--glass-blur, none);
      box-shadow: 0 10px 34px var(--glass-shadow, transparent);
    }
    .search {
      flex: 1 1 260px;
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 0 14px;
      border: 1px solid var(--field-border);
      border-radius: 14px;
      background: var(--surface);
      color: var(--muted);
    }
    :host(.search-last) .search {
      order: 1;
    }
    .search:focus-within {
      border-color: var(--accent);
      box-shadow: 0 0 0 3px var(--accent-soft);
    }
    input {
      flex: 1;
      min-width: 0;
      border: 0;
      outline: 0;
      background: transparent;
      color: var(--text);
      font: inherit;
      padding: 12px 0;
    }
  `,
})
export class KitToolbarComponent {
  readonly placeholder = input('');
  /** يضع البحث بعد المحتوى الممرَّر (فلاتر أو تبويبات) بدل قبله. */
  readonly searchLast = input(false);
  readonly q = model('');
}
