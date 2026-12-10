import { Component, computed, input, model } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';

/** ترقيم صفحات: "عرض 1–8 من N" + أرقام الصفحات مع "…". الصفحة تبدأ من 1. */
@Component({
  selector: 'app-kit-pager',
  imports: [MatIconModule, TranslatePipe],
  template: `
    @if (total()) {
      <span class="count">
        {{ 'admin.showing' | translate: { from: from(), to: to(), total: total() } }}
      </span>
      @if (pages() > 1) {
        <nav [attr.aria-label]="'admin.pagination' | translate">
          <button
            type="button"
            [disabled]="page() === 1"
            [attr.aria-label]="'admin.prevPage' | translate"
            (click)="go(page() - 1)"
          >
            <mat-icon class="flip">chevron_left</mat-icon>
          </button>
          @for (n of items(); track $index) {
            @if (n === 0) {
              <span class="gap">…</span>
            } @else {
              <button
                type="button"
                [class.on]="n === page()"
                [attr.aria-current]="n === page() ? 'page' : null"
                (click)="go(n)"
              >
                {{ n }}
              </button>
            }
          }
          <button
            type="button"
            [disabled]="page() === pages()"
            [attr.aria-label]="'admin.nextPage' | translate"
            (click)="go(page() + 1)"
          >
            <mat-icon class="flip">chevron_right</mat-icon>
          </button>
        </nav>
      }
    }
  `,
  styles: `
    :host {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
      padding: 0 4px;
    }
    .count {
      color: var(--muted);
    }
    nav {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    button {
      display: grid;
      place-items: center;
      min-width: 40px;
      height: 40px;
      padding: 0 8px;
      border: 1px solid var(--glass-edge, var(--border));
      border-radius: 12px;
      background: var(--surface);
      color: var(--text);
      font: inherit;
      cursor: pointer;
      transition: background 0.2s;
    }
    button:hover:not(:disabled):not(.on) {
      background: var(--accent-soft);
    }
    button.on {
      background: var(--accent-soft);
      border-color: var(--accent);
      color: var(--accent-ink);
      font-weight: 700;
    }
    button:disabled {
      opacity: 0.4;
      cursor: default;
    }
    .gap {
      padding: 0 6px;
      color: var(--muted);
    }
  `,
})
export class KitPagerComponent {
  readonly total = input.required<number>();
  readonly pageSize = input(8);
  readonly page = model(1);

  protected readonly pages = computed(() => Math.max(1, Math.ceil(this.total() / this.pageSize())));
  protected readonly from = computed(() =>
    this.total() ? (this.page() - 1) * this.pageSize() + 1 : 0,
  );
  protected readonly to = computed(() => Math.min(this.page() * this.pageSize(), this.total()));

  /** أرقام الصفحات، والصفر يعني "…". */
  protected readonly items = computed<number[]>(() => {
    const n = this.pages();
    const c = this.page();
    if (n <= 7) return Array.from({ length: n }, (_, i) => i + 1);
    const keep = [...new Set([1, n, c - 1, c, c + 1].filter((x) => x >= 1 && x <= n))].sort(
      (a, b) => a - b,
    );
    const out: number[] = [];
    keep.forEach((x, i) => {
      if (i && x - keep[i - 1] > 1) out.push(0);
      out.push(x);
    });
    return out;
  });

  protected go(p: number): void {
    this.page.set(Math.min(Math.max(1, p), this.pages()));
  }
}
