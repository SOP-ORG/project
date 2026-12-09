import { Component, computed, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatTableModule } from '@angular/material/table';
import { TranslatePipe } from '@ngx-translate/core';

export interface TableColumn<T> {
  key: keyof T & string;
  /** عنوان العمود (نص جاهز مترجَم من المتصل). */
  header: string;
  /** محاذاة، افتراضها البداية. */
  numeric?: boolean;
}

/**
 * جدول Material عام: أعمدة من إعدادات، بحث، ترتيب بالنقر على العنوان، صفحات.
 * [الدليل: DataTableComponent] لا يستدعي MockAPI؛ يأخذ الصفوف جاهزة.
 */
@Component({
  selector: 'app-data-table',
  imports: [
    FormsModule,
    MatTableModule,
    MatFormFieldModule,
    MatInputModule,
    MatIconModule,
    MatButtonModule,
    TranslatePipe,
  ],
  template: `
    @if (searchable()) {
      <mat-form-field appearance="outline" class="search">
        <mat-icon matPrefix>search</mat-icon>
        <input
          matInput
          [ngModel]="query()"
          (ngModelChange)="onQuery($event)"
          [placeholder]="searchPlaceholder() | translate"
        />
      </mat-form-field>
    }

    <div class="table-wrap">
      <table mat-table [dataSource]="pageRows()">
        @for (col of columns(); track col.key) {
          <ng-container [matColumnDef]="col.key">
            <th mat-header-cell *matHeaderCellDef (click)="sortBy(col.key)" class="sortable">
              {{ col.header }}
              @if (sortKey() === col.key) {
                <mat-icon class="sort-ico">{{
                  sortDir() === 'asc' ? 'arrow_upward' : 'arrow_downward'
                }}</mat-icon>
              }
            </th>
            <td mat-cell *matCellDef="let row" [class.numeric]="col.numeric">{{ row[col.key] }}</td>
          </ng-container>
        }
        <tr mat-header-row *matHeaderRowDef="keys()"></tr>
        <tr mat-row *matRowDef="let row; columns: keys()"></tr>
      </table>
    </div>

    @if (!filtered().length) {
      <p class="empty">{{ emptyMessage() | translate }}</p>
    }

    @if (pageCount() > 1) {
      <div class="pager">
        <button
          mat-icon-button
          [disabled]="page() === 0"
          (click)="page.set(page() - 1)"
          aria-label="prev"
        >
          <mat-icon>chevron_right</mat-icon>
        </button>
        <span>{{ page() + 1 }} / {{ pageCount() }}</span>
        <button
          mat-icon-button
          [disabled]="page() >= pageCount() - 1"
          (click)="page.set(page() + 1)"
          aria-label="next"
        >
          <mat-icon>chevron_left</mat-icon>
        </button>
      </div>
    }
  `,
  styles: `
    .search {
      width: 100%;
      max-width: 320px;
    }
    .table-wrap {
      overflow-x: auto;
    }
    table {
      width: 100%;
      background: transparent;
    }
    .sortable {
      cursor: pointer;
      user-select: none;
      white-space: nowrap;
    }
    .sort-ico {
      font-size: 16px;
      width: 16px;
      height: 16px;
      vertical-align: middle;
    }
    td.numeric,
    th .numeric {
      text-align: end;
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
