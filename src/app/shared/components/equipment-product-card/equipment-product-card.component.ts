import {
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { Product } from '../../../core/models';
import { CompareService } from '../../../core/services/compare.service';
import { ToastService } from '../../../core/services/toast.service';
import { rentDisplay } from '../../../core/utils/rent-price.utils';
import { MAX_COMPARE } from '../../../core/utils/ai-compare.utils';
import { ImageFallbackDirective } from '../../directives/image-fallback.directive';
import { MoneyPipe } from '../../pipes/money.pipe';
import { StarRatingComponent } from '../star-rating/star-rating.component';
import type { ProductOrderDialogComponent } from './product-order-dialog.component';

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
  readonly cover = input(0);
  protected readonly photo = linkedSignal(() => this.cover());
  readonly catalogView = input(false);
  protected readonly rates = computed(() =>
    this.offers().map((kind) => ({
      kind,
      rate:
        kind === 'rent'
          ? rentDisplay(this.product())
          : { amount: this.product().salePrice, unit: '' },
    })),
  );
  readonly merchant = input('');
  readonly preferredOffer = input<'sale' | 'rent' | 'all'>('all');
  readonly showBadge = input(true);
  protected readonly instance = `equipment-card-${++EquipmentProductCardComponent.nextId}`;
  protected readonly compare = inject(CompareService);
  private readonly toast = inject(ToastService);
  private readonly dialog = inject(MatDialog);
  private readonly destroy = inject(DestroyRef);
  private destroyed = false;
  private dialogRef?: MatDialogRef<ProductOrderDialogComponent, boolean>;
  private timer?: ReturnType<typeof setTimeout>;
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

  constructor() {
    this.destroy.onDestroy(() => {
      this.destroyed = true;
      clearTimeout(this.timer);
      this.dialogRef?.close(false);
    });
  }
  protected select(offer: 'sale' | 'rent'): void {
    this.selectedOffer.set(offer);
    this.state.set('idle');
    this.error.set(false);
    clearTimeout(this.timer);
  }
  protected toggleCompare(event: Event): void {
    if (!this.compare.toggle(this.product().id)) {
      (event.target as HTMLInputElement).checked = false;
      this.toast.error('compare.full', { max: MAX_COMPARE });
    }
  }
  protected async order(): Promise<void> {
    if (this.state() === 'opening' || this.stock() < 1 || !this.offers().length) return;
    if (this.dialogRef) return;
    this.state.set('opening');
    this.error.set(false);
    try {
      const { ProductOrderDialogComponent } = await import('./product-order-dialog.component');
      if (this.destroyed) return;
      this.dialogRef = this.dialog.open(ProductOrderDialogComponent, {
        data: { product: this.product(), offer: this.selectedOffer() },
        width: '940px',
        maxWidth: 'calc(100vw - 24px)',
        maxHeight: '92dvh',
        autoFocus: 'first-tabbable',
        restoreFocus: true,
      });
      this.state.set('idle');
      this.dialogRef
        .afterClosed()
        .pipe(takeUntilDestroyed(this.destroy))
        .subscribe((added) => {
          this.dialogRef = undefined;
          if (!added) return;
          this.state.set('added');
          clearTimeout(this.timer);
          this.timer = setTimeout(() => this.state.set('idle'), 2200);
        });
    } catch {
      this.state.set('idle');
      this.error.set(true);
    }
  }
}
