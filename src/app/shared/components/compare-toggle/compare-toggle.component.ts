import { Component, inject, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import { CompareService } from '../../../core/services/compare.service';
import { ToastService } from '../../../core/services/toast.service';
import { MAX_COMPARE } from '../../../core/utils/ai-compare.utils';

/** زر إضافة منتج إلى المقارنة (حتى 4). */
@Component({
  selector: 'app-compare-toggle',
  imports: [MatIconModule, TranslatePipe],
  template: `
    <button
      type="button"
      class="toggle"
      [class.on]="compare.has(productId())"
      [attr.aria-pressed]="compare.has(productId())"
      (click)="toggle($event)"
    >
      <mat-icon>{{ compare.has(productId()) ? 'check_box' : 'compare_arrows' }}</mat-icon>
      {{ (compare.has(productId()) ? 'compare.added' : 'compare.add') | translate }}
    </button>
  `,
  styles: `
    .toggle {
      display: inline-flex;
      align-items: center;
      gap: var(--space-1);
      padding: var(--space-1) var(--space-3);
      border: 1px solid var(--border);
      border-radius: 999px;
      background: var(--surface);
      color: inherit;
      font: inherit;
      font-size: 0.85rem;
      cursor: pointer;
    }
    .toggle.on {
      border-color: var(--primary);
      background: var(--primary-soft);
    }
    mat-icon {
      font-size: 18px;
      width: 18px;
      height: 18px;
    }
  `,
})
export class CompareToggleComponent {
  readonly productId = input.required<string>();
  protected readonly compare = inject(CompareService);
  private readonly toast = inject(ToastService);

  protected toggle(e: Event): void {
    e.preventDefault();
    e.stopPropagation();
    if (!this.compare.toggle(this.productId())) {
      this.toast.error('compare.full', { max: MAX_COMPARE });
    }
  }
}
