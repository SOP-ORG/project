import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { Product } from '../../../core/models';
import { CompareService } from '../../../core/services/compare.service';
import { ToastService } from '../../../core/services/toast.service';
import { rentDisplay } from '../../../core/utils/rent-price.utils';
import { MAX_COMPARE } from '../../../core/utils/ai-compare.utils';
import { ImageFallbackDirective } from '../../directives/image-fallback.directive';
import { MoneyPipe } from '../../pipes/money.pipe';
import { StarRatingComponent } from '../star-rating/star-rating.component';

/** Angular adaptation of the supplied chatcn ProductCard, using Rattiva catalog data. */
@Component({
  selector: 'app-equipment-product-card',
  imports: [RouterLink, TranslatePipe, MoneyPipe, ImageFallbackDirective, StarRatingComponent],
  templateUrl: './equipment-product-card.component.html',
  styleUrl: './equipment-product-card.component.scss',
})
export class EquipmentProductCardComponent {
  private static nextId = 0;
  readonly product = input.required<Product>();
  readonly merchant = input('');
  readonly preferredOffer = input<'sale' | 'rent' | 'all'>('all');
  readonly showBadge = input(true);
  protected readonly instance = `equipment-card-${++EquipmentProductCardComponent.nextId}`;
  protected readonly compare = inject(CompareService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  protected readonly state = signal<'idle' | 'opening' | 'added'>('idle');
  protected readonly error = signal(false);
  protected readonly offers = computed(() => {
    const p = this.product();
    const values: ('sale' | 'rent')[] = [];
    if (p.offerType !== 'rent' && Number.isFinite(p.salePrice) && p.salePrice! > 0)
      values.push('sale');
    const rent = rentDisplay(p);
    if (rent && Number.isFinite(rent.amount) && rent.amount > 0) values.push('rent');
    return values;
  });
  protected readonly selectedOffer = linkedSignal({
    source: () => ({
      id: this.product().id,
      preferred: this.preferredOffer(),
      offers: this.offers(),
    }),
    computation: (source, previous): 'sale' | 'rent' => {
      if (
        previous &&
        previous.source.id === source.id &&
        previous.source.preferred === source.preferred &&
        source.offers.includes(previous.value)
      )
        return previous.value;
      return source.preferred !== 'all' && source.offers.includes(source.preferred)
        ? source.preferred
        : (source.offers[0] ?? 'sale');
    },
  });
  protected readonly price = computed(() =>
    this.selectedOffer() === 'sale'
      ? { amount: this.product().salePrice, unit: '' }
      : rentDisplay(this.product()),
  );
  protected readonly stock = computed(() => {
    const balance = Number(this.product().totalQuantity) - Number(this.product().soldQuantity ?? 0);
    return Number.isFinite(balance) ? Math.max(0, Math.floor(balance)) : 0;
  });

  protected select(offer: 'sale' | 'rent'): void {
    this.selectedOffer.set(offer);
    this.state.set('idle');
    this.error.set(false);
  }
  protected toggleCompare(event: Event): void {
    if (!this.compare.toggle(this.product().id)) {
      (event.target as HTMLInputElement).checked = false;
      this.toast.error('compare.full', { max: MAX_COMPARE });
    }
  }
  protected order(): void {
    if (this.state() === 'opening' || this.stock() < 1 || !this.offers().length) return;
    this.state.set('opening');
    this.error.set(false);
    void this.router.navigate(['/products', this.product().id], {
      queryParams: { offer: this.selectedOffer() },
    });
  }
}
