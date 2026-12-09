import { Component, computed, effect, input, output, untracked } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { User } from '../../../core/models';
import { DeliveryQuote, deliveryQuote } from '../../../core/utils/delivery.utils';
import { MoneyPipe } from '../../pipes/money.pipe';

/**
 * رسم التوصيل لرحلة واحدة. العميل لا يختار الشركة ولا يراها: الطلب يصل بعد الدفع لكل الشركات
 * المسموحة التي تخدم مدينته، وأول من تقبل تأخذه. يُعرض رسم واحد هو الأعلى بينها.
 */
@Component({
  selector: 'app-delivery-picker',
  imports: [TranslatePipe, MoneyPipe],
  template: `
    @if (quote(); as q) {
      <p class="quote">
        <b>{{ 'delivery.fee' | translate }}</b>
        <span class="fee">{{ q.fee | money }}</span>
      </p>
      <p class="muted">{{ 'delivery.autoAssign' | translate }}</p>
    } @else {
      <p class="error" role="alert">
        {{
          (city() ? 'delivery.noneForCity' : 'delivery.pickAddressFirst')
            | translate: { city: city() }
        }}
      </p>
    }
  `,
  styles: `
    .quote {
      display: flex;
      gap: 0.5rem;
      margin: 0;
    }
    .fee {
      color: var(--muted);
    }
    .muted {
      margin: 0.25rem 0 0;
      color: var(--muted);
      font-size: var(--fs-sm);
    }
  `,
})
export class DeliveryPickerComponent {
  readonly companies = input.required<User[]>();
  readonly allowedIds = input.required<string[]>();
  readonly city = input.required<string>();
  /** يصدر العرض الحالي، أو null إن لم توجد شركة مناسبة. */
  readonly chosen = output<DeliveryQuote | null>();

  protected readonly quote = computed(() =>
    deliveryQuote(this.companies(), this.allowedIds(), this.city()),
  );

  constructor() {
    effect(() => {
      const q = this.quote();
      untracked(() => this.chosen.emit(q));
    });
  }
}
