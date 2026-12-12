import { Component, inject } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { TranslatePipe } from '@ngx-translate/core';
import { Product } from '../../../core/models';
import { ProductOrderViewComponent } from '../../../features/public/catalog/product-order-view.component';
import { ImageFallbackDirective } from '../../directives/image-fallback.directive';

@Component({
  selector: 'app-product-order-dialog',
  imports: [MatDialogModule, TranslatePipe, ProductOrderViewComponent, ImageFallbackDirective],
  template: `
    <header>
      <h2 mat-dialog-title>{{ 'productCard.orderTitle' | translate }}</h2>
      <button
        type="button"
        [mat-dialog-close]="false"
        [attr.aria-label]="'common.close' | translate"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
      </button>
    </header>
    <mat-dialog-content
      ><div class="order-layout">
        <img
          appImageFallback
          src="{{ data.product.images[0] || 'images/placeholder.svg' }}"
          [alt]="data.product.name"
        /><app-product-order-view
          [id]="data.product.id"
          [initialOffer]="data.offer"
          (cartAdded)="ref.close(true)"
        /></div
    ></mat-dialog-content>
  `,
  styles: `
    :host {
      display: block;
      background: var(--surface-solid);
      color: var(--text);
    }
    header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding-inline-end: 16px;
      gap: 12px;
    }
    h2 {
      margin: 0;
      font-size: 1.15rem;
    }
    header button {
      display: grid;
      place-items: center;
      inline-size: 44px;
      block-size: 44px;
      flex: none;
      border: 0;
      border-radius: 8px;
      color: var(--text);
      background: transparent;
      cursor: pointer;
    }
    header svg {
      inline-size: 20px;
      block-size: 20px;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.8;
      stroke-linecap: round;
    }
    .order-layout {
      display: grid;
      grid-template-columns: minmax(0, 0.8fr) minmax(0, 1.2fr);
      gap: 28px;
      padding-block: 8px 24px;
      align-items: start;
    }
    .order-layout > img {
      display: block;
      inline-size: 100%;
      max-block-size: 420px;
      object-fit: contain;
      border-radius: 10px;
    }
    header button:focus-visible {
      outline: 2px solid var(--primary);
      outline-offset: -3px;
    }
    @media (max-width: 650px) {
      .order-layout {
        grid-template-columns: minmax(0, 1fr);
        gap: 20px;
      }
      .order-layout > img {
        max-block-size: 180px;
      }
    }
  `,
})
export class ProductOrderDialogComponent {
  protected readonly data = inject<{ product: Product; offer: 'sale' | 'rent' }>(MAT_DIALOG_DATA);
  protected readonly ref = inject<MatDialogRef<ProductOrderDialogComponent, boolean>>(MatDialogRef);
}
