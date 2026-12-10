import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { ImageFallbackDirective } from '../../directives/image-fallback.directive';
import { MoneyPipe } from '../../pipes/money.pipe';
import { ItemCardPrice } from '../item-card/item-card.component';

/** Presentation only; keeps navigation and pricing supplied by each existing list. */
@Component({
  selector: 'app-market-card',
  imports: [RouterLink, TranslatePipe, ImageFallbackDirective, MoneyPipe],
  templateUrl: './market-card.component.html',
  styleUrl: './market-card.component.scss',
})
export class MarketCardComponent {
  readonly link = input.required<string | unknown[]>();
  readonly title = input.required<string>();
  readonly subtitle = input<string>();
  readonly image = input<string>();
  /** شعار صغير فوق الصورة (للشركات). */
  readonly logo = input<string>();
  readonly description = input<string>();
  readonly prices = input<ItemCardPrice[]>([]);
  readonly tags = input<string[]>([]);
  readonly badge = input<string | null>(null);
  readonly rating = input(0);
  readonly ratingCount = input(0);
  readonly facts = input<string[]>([]);
  readonly priceMode = input<'standard' | 'product'>('standard');
  readonly action = input('equipmentDesign.viewDetails');
  /** No units left: shows a label on the photo and dims the card. */
  readonly outOfStock = input(false);
}
