import { Component, computed, input, linkedSignal, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';

export interface RecordDetail {
  label: string; // مفتاح ترجمة
  value: string;
  /** القيمة مفتاح ترجمة لا نص جاهز. */
  translate?: boolean;
}

export interface RecordRow {
  id: string;
  /** مجموعة الفلترة، وعنوانها مفتاح ترجمة. */
  group: string;
  groupLabel: string;
  title: string; // مفتاح ترجمة
  status: string; // مفتاح ترجمة
  date: string;
  amount: string;
  details: RecordDetail[];
}

const PAGE = 6;

/** سجلّ تفاعلي: أزرار فلترة بأعدادها، وصفوف تُفتح تفاصيلها بالضغط. */
@Component({
  selector: 'app-record-list',
  imports: [MatIconModule, RouterLink, TranslatePipe],
  template: `
    <header>
      <h3>{{ title() | translate }}</h3>
      @if (viewAll()) {
        <a [routerLink]="viewAll()">{{ 'activity.viewAll' | translate }}</a>
      }
    </header>

    <div class="chips" role="group" [attr.aria-label]="'activity.filter' | translate">
      <button type="button" [attr.aria-pressed]="group() === ''" (click)="group.set('')">
        {{ 'common.all' | translate }} <span>{{ rows().length }}</span>
      </button>
      @for (g of groups(); track g.id) {
        <button type="button" [attr.aria-pressed]="group() === g.id" (click)="group.set(g.id)">
          {{ g.label | translate }} <span>{{ g.count }}</span>
        </button>
      }
    </div>

    <ul>
      @for (row of visible(); track row.id) {
        <li>
          <button
            type="button"
            class="row"
            [attr.aria-expanded]="openId() === row.id"
            (click)="toggle(row.id)"
          >
            <span class="main">
              <strong>{{ row.title | translate }}</strong>
              <small>{{ row.date }}</small>
            </span>
            <span class="status">{{ row.status | translate }}</span>
            <span class="amount">{{ row.amount }}</span>
            <mat-icon aria-hidden="true">expand_more</mat-icon>
          </button>
          @if (openId() === row.id) {
            <dl>
              @for (d of row.details; track $index) {
                <div>
                  <dt>{{ d.label | translate }}</dt>
                  <dd>
                    <bdi>{{ d.translate ? (d.value | translate) : d.value }}</bdi>
                  </dd>
                </div>
              }
            </dl>
          }
        </li>
      } @empty {
        <li class="empty">{{ 'activity.nothing' | translate }}</li>
      }
    </ul>

    @if (filtered().length > shown()) {
      <button type="button" class="more" (click)="shown.set(shown() + 6)">
        {{ 'common.loadMore' | translate }}
      </button>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: 12px;
      min-inline-size: 0;
      padding: 20px 22px;
      border: 1px solid var(--border);
      border-radius: var(--radius-lg);
      background: var(--surface);
    }
    header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    h3 {
      margin: 0;
      font-size: 1.05rem;
    }
    header a {
      color: var(--accent-ink, var(--primary));
    }
    button {
      font: inherit;
      color: var(--text);
      cursor: pointer;
    }
    button:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 2px;
    }
    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .chips button,
    .more {
      min-block-size: 36px;
      padding: 4px 14px;
      border: 1px solid var(--border);
      border-radius: 999px;
      background: transparent;
    }
    .chips button span {
      margin-inline-start: 4px;
      color: var(--muted);
    }
    .chips button[aria-pressed='true'] {
      border-color: var(--primary);
      background: var(--primary);
      color: var(--on-primary);
    }
    .chips button[aria-pressed='true'] span {
      color: inherit;
    }
    .more {
      justify-self: center;
    }
    ul {
      display: grid;
      gap: 8px;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    li {
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
    }
    .row {
      display: flex;
      align-items: center;
      gap: 12px;
      inline-size: 100%;
      padding: 10px 14px;
      border: 0;
      border-radius: inherit;
      background: transparent;
      text-align: start;
    }
    .row:hover {
      background: var(--primary-soft);
    }
    .main {
      display: grid;
      flex: 1;
      min-inline-size: 0;
    }
    small,
    dt {
      color: var(--muted);
      font-size: 0.8rem;
    }
    .status {
      padding: 2px 10px;
      border: 1px solid var(--border);
      border-radius: 999px;
      font-size: 0.8rem;
    }
    .amount {
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }
    mat-icon {
      flex-shrink: 0;
      transition: transform 0.2s;
    }
    [aria-expanded='true'] mat-icon {
      transform: rotate(180deg);
    }
    dl {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 170px), 1fr));
      gap: 12px;
      margin: 0;
      padding: 12px 14px;
      border-block-start: 1px solid var(--border);
    }
    dd {
      margin: 2px 0 0;
      overflow-wrap: anywhere;
    }
    .empty {
      padding: 16px;
      color: var(--muted);
      text-align: center;
    }
    @media (max-width: 560px) {
      .row {
        flex-wrap: wrap;
      }
      .main {
        flex-basis: 100%;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      mat-icon {
        transition: none;
      }
    }
  `,
})
export class RecordListComponent {
  readonly title = input.required<string>();
  readonly rows = input<RecordRow[]>([]);
  readonly viewAll = input('');

  protected readonly group = signal('');
  /** يعود للصفحة الأولى عند تغيّر الفلتر. */
  protected readonly shown = linkedSignal({ source: this.group, computation: () => PAGE });
  protected readonly openId = signal('');

  protected readonly groups = computed(() => {
    const found = new Map<string, { id: string; label: string; count: number }>();
    for (const row of this.rows()) {
      const g = found.get(row.group) ?? { id: row.group, label: row.groupLabel, count: 0 };
      g.count++;
      found.set(row.group, g);
    }
    return [...found.values()];
  });
  protected readonly filtered = computed(() => {
    const g = this.group();
    return g ? this.rows().filter((r) => r.group === g) : this.rows();
  });
  protected readonly visible = computed(() => this.filtered().slice(0, this.shown()));

  protected toggle(id: string): void {
    this.openId.set(this.openId() === id ? '' : id);
  }
}
