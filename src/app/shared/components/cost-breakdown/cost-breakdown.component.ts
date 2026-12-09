import { Component, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { MoneyPipe } from '../../pipes/money.pipe';

export interface CostRow {
  /** مفتاح ترجمة. */
  label: string;
  amount: number;
  params?: Record<string, unknown>;
}

/** تفصيل التكلفة (تأجير، تأمين، توصيل...) والمجموع. المبالغ بالدينار وتُحوَّل عند العرض. */
@Component({
  selector: 'app-cost-breakdown',
  imports: [TranslatePipe, MoneyPipe],
  template: `
    <dl>
      @for (row of rows(); track row.label) {
        <div class="row">
          <dt>{{ row.label | translate: row.params }}</dt>
          <dd>{{ row.amount | money }}</dd>
        </div>
      }
      <div class="row total">
        <dt>{{ totalLabel() | translate }}</dt>
        <dd>{{ total() | money }}</dd>
      </div>
    </dl>
  `,
  styles: `
    dl {
      margin: 0;
    }
    .row {
      display: flex;
      justify-content: space-between;
      gap: var(--space-4);
      padding-block: var(--space-2);
    }
    dt {
      color: var(--muted);
    }
    dd {
      margin: 0;
      font-variant-numeric: tabular-nums;
    }
    .total {
      margin-block-start: var(--space-2);
      padding-block-start: var(--space-3);
      border-block-start: 1px solid var(--border);
      font-weight: 700;
    }
    .total dt {
      color: var(--text);
    }
  `,
})
export class CostBreakdownComponent {
  readonly rows = input<CostRow[]>([]);
  readonly total = input.required<number>();
  readonly totalLabel = input('cost.total');
}
