import { Component, computed, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { Product, User } from '../../../core/models';
import { EquipmentProductCardComponent } from '../../../shared/components/equipment-product-card/equipment-product-card.component';
import { featuredProductOffers, HomeOfferKind } from './home.utils';

@Component({
  selector: 'app-home-offers',
  imports: [RouterLink, TranslatePipe, EquipmentProductCardComponent],
  templateUrl: './home-offers.component.html',
  styleUrl: './home-offers.component.scss',
})
export class HomeOffersComponent {
  readonly products = input<Product[] | null>(null);
  readonly owners = input<ReadonlyMap<string, User>>(new Map());
  readonly failed = input(false);
  protected readonly kinds: HomeOfferKind[] = ['all', 'rent', 'sale'];
  protected readonly kind = signal<HomeOfferKind>('all');
  protected readonly offers = computed(() =>
    featuredProductOffers(this.products() ?? [], this.kind()),
  );
}
