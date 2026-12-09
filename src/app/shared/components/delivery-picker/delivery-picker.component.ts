import { Component, computed, effect, input, output, signal, untracked } from '@angular/core';
import { MatRadioModule } from '@angular/material/radio';
import { TranslatePipe } from '@ngx-translate/core';
import { User } from '../../../core/models';
import { DeliveryOffer, deliveryOffers } from '../../../core/utils/delivery.utils';
import { MoneyPipe } from '../../pipes/money.pipe';

/**
 * اختيار شركة التوصيل لرحلة واحدة: الشركات المسموحة لكل منتجاتها وتخدم مدينة العنوان،
 * مرتبة بالأرخص، ويُختار الأرخص تلقائياً. يُرسل الاختيار (الشركة ورسمها) للصفحة الأم.
 */
@Component({
  selector: 'app-delivery-picker',
  imports: [MatRadioModule, TranslatePipe, MoneyPipe],
  template: `
    @if (offers().length) {
      <mat-radio-group class="offers" [value]="current()" (change)="pick($event.value)">
        @for (o of offers(); track o.company.id) {
          <mat-radio-button [value]="o.company.id">
            <b>{{ o.company.business?.name ?? o.company.fullName }}</b>
            <span class="fee">{{ o.fee | money }}</span>
          </mat-radio-button>
        }
      </mat-radio-group>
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
    .offers {
      display: grid;
      gap: 0.25rem;
    }
    .fee {
      margin-inline-start: 0.5rem;
      color: var(--muted);
    }
  `,
})
export class DeliveryPickerComponent {
  readonly companies = input.required<User[]>();
  readonly allowedIds = input.required<string[]>();
  readonly city = input.required<string>();
  readonly excluded = input<string[]>([]);
  /** يصدر الاختيار الحالي، أو null إن لم توجد شركة مناسبة. */
  readonly chosen = output<DeliveryOffer | null>();

  protected readonly current = signal<string | null>(null);
  protected readonly offers = computed(() =>
    deliveryOffers(this.companies(), this.allowedIds(), this.city(), this.excluded()),
  );

  constructor() {
    // عند تغيّر العرض (عنوان جديد مثلاً) نحافظ على الاختيار إن بقي ممكناً، وإلا نختار الأرخص.
    effect(() => {
      const offers = this.offers();
      untracked(() => {
        const keep = offers.find((o) => o.company.id === this.current());
        this.select(keep ?? offers[0] ?? null);
      });
    });
  }

  protected pick(companyId: string): void {
    this.select(this.offers().find((o) => o.company.id === companyId) ?? null);
  }

  private select(offer: DeliveryOffer | null): void {
    this.current.set(offer?.company.id ?? null);
    this.chosen.emit(offer);
  }
}
