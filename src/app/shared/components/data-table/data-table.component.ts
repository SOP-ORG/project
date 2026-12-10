import { Component, computed, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import { KitPagerComponent } from '../../admin-kit';

export interface TableColumn<T> {
  key: keyof T & string;
  /** عنوان العمود (نص جاهز مترجَم من المتصل). */
  header: string;
  /** محاذاة، افتراضها البداية. */
  numeric?: boolean;
  /** إن أعادت صنف لون (kit-t-success ...) يُعرض المحتوى كشارة ملوّنة. */
  tone?: (row: T) => string | null;
}

/**
 * جدول عام بتصميم زجاجي: أعمدة من إعدادات، بحث، ترتيب بالنقر على العنوان، ترقيم صفحات،
 * وشارات حالة ملوّنة اختيارية. [الدليل: DataTableComponent] لا يستدعي MockAPI؛ يأخذ الصفوف جاهزة.
 */
@Component({
  selector: 'app-data-table',
  imports: [FormsModule, MatIconModule, TranslatePipe, KitPagerComponent],
  template: `
    <div class="box kit-glass">
      @if (searchable()) {
        <label class="search">
          <mat-icon aria-hidden="true">search</mat-icon>
          <input
            type="search"
            name="q"
            [ngModel]="query()"
            (ngModelChange)="onQuery($event)"
            [placeholder]="searchPlaceholder() | translate"
            [attr.aria-label]="searchPlaceholder() | translate"
          />
        </label>
      }
      <div class="scroll">
        <table>
          <thead>
            <tr>
              @for (col of columns(); track col.key) {
                <th
                  [class.numeric]="col.numeric"
                  [attr.aria-sort]="
                    sortKey() === col.key
                      ? sortDir() === 'asc'
                        ? 'ascending'
                        : 'descending'
                      : null
                  "
                >
                  <button type="button" (click)="sortBy(col.key)">
                    {{ col.header }}
                    @if (sortKey() === col.key) {
                      <mat-icon>{{
                        sortDir() === 'asc' ? 'arrow_upward' : 'arrow_downward'
                      }}</mat-icon>
                    }
                  </button>
                </th>
              }
            </tr>
          </thead>
          <tbody>
            @for (row of pageRows(); track $index) {
              <tr (click)="rowClick.emit(row)">
                @for (col of columns(); track col.key) {
                  <td [class.numeric]="col.numeric">
                    @if (col.tone && col.tone(row); as t) {
                      <span class="kit-pill tone" [class]="t">{{ row[col.key] }}</span>
                    } @else {
                      {{ row[col.key] }}
                    }
                  </td>
                }
              </tr>
            }
          </tbody>
        </table>
      </div>
      @if (!filtered().length) {
        <p class="empty">{{ emptyMessage() | translate }}</p>
      }
    </div>
    @if (pageSize() > 0) {
      <app-kit-pager
        [total]="filtered().length"
        [pageSize]="pageSize()"
        [page]="page() + 1"
        (pageChange)="page.set($event - 1)"
      />
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: 14px;
    }
    .box {
      padding: 14px 10px 8px;
    }
    .search {
      display: flex;
      align-items: center;
      gap: 8px;
      max-width: 340px;
      margin: 0 8px 12px;
      padding: 0 14px;
      border: 1px solid var(--field-border);
      border-radius: 14px;
      background: var(--surface);
      color: var(--muted);
    }
    .search:focus-within {
      border-color: var(--accent);
      box-shadow: 0 0 0 3px var(--accent-soft);
    }
    .search input {
      flex: 1;
      min-width: 0;
      border: 0;
      outline: 0;
      background: transparent;
      color: var(--text);
      font: inherit;
      padding: 11px 0;
    }
    .scroll {
      overflow-x: auto;
    }
    table {
      width: 100%;
      border-collapse: collapse;
    }
    th {
      padding: 10px 14px;
      text-align: start;
      color: var(--muted);
      font-size: 0.8rem;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      white-space: nowrap;
      border-bottom: 1px solid var(--border);
    }
    th button {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 0;
      border: 0;
      background: none;
      color: inherit;
      font: inherit;
      letter-spacing: inherit;
      text-transform: inherit;
      font-weight: 700;
      cursor: pointer;
    }
    th mat-icon {
      width: 16px;
      height: 16px;
      font-size: 16px;
      color: var(--accent);
    }
    td {
      padding: 14px;
      border-bottom: 1px solid var(--border);
    }
    tbody tr {
      cursor: default;
      transition: background 0.2s;
    }
    tbody tr:hover {
      background: color-mix(in srgb, var(--accent-soft) 55%, transparent);
    }
    tbody tr:last-child td {
      border-bottom: 0;
    }
    td.numeric,
    th.numeric {
      text-align: end;
      font-variant-numeric: tabular-nums;
    }
    .empty {
      padding: var(--space-6);
      text-align: center;
      color: var(--muted);
    }
    .pager {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: var(--space-3);
      margin-top: var(--space-3);
    }
  `,
})
export class DataTableComponent<T extends Record<string, unknown>> {
  readonly columns = input<TableColumn<T>[]>([]);
  readonly rows = input<T[]>([]);
  readonly searchable = input(true);
  readonly pageSize = input(10);
  readonly emptyMessage = input('common.empty');
  readonly searchPlaceholder = input('common.search');

  readonly rowClick = output<T>();

  protected readonly query = signal('');
  protected readonly page = signal(0);
  protected readonly sortKey = signal<string | null>(null);
  protected readonly sortDir = signal<'asc' | 'desc'>('asc');

  protected readonly keys = computed(() => this.columns().map((c) => c.key));

  protected readonly filtered = computed(() => {
    const q = this.query().trim().toLowerCase();
    let out = this.rows();
    if (q) {
      out = out.filter((row) =>
        this.columns().some((c) =>
          String(row[c.key] ?? '')
            .toLowerCase()
            .includes(q),
        ),
      );
    }
    const key = this.sortKey();
    if (key) {
      const dir = this.sortDir() === 'asc' ? 1 : -1;
      out = [...out].sort((a, b) => this.compare(a[key], b[key]) * dir);
    }
    return out;
  });

  protected readonly pageCount = computed(() =>
    this.pageSize() > 0 ? Math.max(1, Math.ceil(this.filtered().length / this.pageSize())) : 1,
  );

  protected readonly pageRows = computed(() => {
    if (this.pageSize() <= 0) return this.filtered();
    const start = this.page() * this.pageSize();
    return this.filtered().slice(start, start + this.pageSize());
  });

  protected onQuery(value: string): void {
    this.query.set(value);
    this.page.set(0);
  }

  protected sortBy(key: string): void {
    if (this.sortKey() === key) {
      this.sortDir.update((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      this.sortKey.set(key);
      this.sortDir.set('asc');
    }
    this.page.set(0);
  }

  private compare(a: unknown, b: unknown): number {
    if (typeof a === 'number' && typeof b === 'number') return a - b;
    return String(a ?? '').localeCompare(String(b ?? ''));
  }
}
