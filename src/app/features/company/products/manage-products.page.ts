import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { Product } from '../../../core/models';
import { AuthService } from '../../../core/services/auth.service';
import { ListingService } from '../../../core/services/listing.service';
import { ToastService } from '../../../core/services/toast.service';
import { flowErrorKey } from '../../../core/utils/request.utils';
import { openConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { openQrLabel } from '../../../shared/components/qr-label/qr-label-dialog.component';
import { ImageFallbackDirective } from '../../../shared/directives/image-fallback.directive';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';

/** منتجات الشركة: بحث، إضافة، تعديل، ملصق QR، حذف. [الدليل: ManageProductsPage] */
@Component({
  selector: 'app-manage-products-page',
  imports: [
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatTooltipModule,
    TranslatePipe,
    MoneyPipe,
    ImageFallbackDirective,
    EmptyStateComponent,
  ],
  template: `
    <header class="head">
      <h2>
        {{ 'listing.productsTitle' | translate }} <span class="count">{{ products().length }}</span>
      </h2>
      <div class="tools">
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-icon matPrefix>search</mat-icon>
          <input
            matInput
            [placeholder]="'listing.search' | translate"
            [value]="q()"
            (input)="q.set($any($event.target).value)"
          />
        </mat-form-field>
        <a mat-flat-button routerLink="new"
          ><mat-icon>add</mat-icon>{{ 'listing.addProduct' | translate }}</a
        >
      </div>
    </header>

    @if (loaded()) {
      @for (p of visible(); track p.id) {
        <article class="card">
          <img
            class="thumb"
            appImageFallback
            [src]="p.images[0] || 'images/placeholder.svg'"
            alt=""
          />
          <div class="info">
            <h3>
              <a [routerLink]="['/products', p.id]">{{ p.name }}</a>
            </h3>
            <p class="muted">
              {{ 'offer.' + p.offerType | translate }}
              @if (p.offerType !== 'rent' && p.salePrice) {
                · {{ 'listing.sale' | translate }} {{ p.salePrice | money }}
              }
              @if (p.offerType !== 'sale' && p.dailyPrice) {
                · {{ 'listing.daily' | translate }} {{ p.dailyPrice | money }}
              }
            </p>
            <p class="muted small">
              {{ 'listing.stock' | translate: { total: p.totalQuantity, sold: p.soldQuantity } }}
              @if (p.ratingCount) {
                · ★ {{ p.ratingAvg.toFixed(1) }} ({{ p.ratingCount }})
              }
            </p>
          </div>
          <div class="actions">
            <button
              mat-icon-button
              [matTooltip]="'listing.qr' | translate"
              [attr.aria-label]="'listing.qr' | translate"
              (click)="qr(p)"
            >
              <mat-icon>qr_code_2</mat-icon>
            </button>
            <a mat-stroked-button [routerLink]="[p.id, 'edit']">
              <mat-icon>edit</mat-icon>{{ 'listing.edit' | translate }}
            </a>
            <button mat-button class="danger" [disabled]="busyId() === p.id" (click)="remove(p)">
              {{ 'listing.delete' | translate }}
            </button>
          </div>
        </article>
      } @empty {
        <app-empty-state
          icon="inventory_2"
          [message]="q() ? 'listing.noMatch' : 'listing.noProducts'"
        >
          @if (!q()) {
            <a mat-flat-button routerLink="new">{{ 'listing.addProduct' | translate }}</a>
          }
        </app-empty-state>
      }
    }
  `,
  styleUrl: '../../owner/owner-list.scss',
  styles: `
    .tools {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-2);
    }
    .card {
      align-items: center;
      flex-wrap: nowrap;
    }
    .thumb {
      width: 72px;
      height: 72px;
      object-fit: cover;
      border-radius: 10px;
      flex-shrink: 0;
    }
    .info {
      flex: 1;
      min-width: 0;
    }
    h3 {
      margin: 0 0 var(--space-1);
      font-size: var(--fs-base);
    }
    h3 a {
      color: inherit;
    }
    p {
      margin: 0;
    }
    .small {
      font-size: var(--fs-xs);
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-1);
    }
    .danger {
      color: var(--danger);
    }
    @media (max-width: 640px) {
      .card {
        flex-wrap: wrap;
      }
    }
  `,
})
export class ManageProductsPage implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly listings = inject(ListingService);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(ToastService);

  protected readonly products = signal<Product[]>([]);
  protected readonly loaded = signal(false);
  protected readonly busyId = signal<string | null>(null);
  protected readonly q = signal('');

  protected readonly visible = computed(() => {
    const q = this.q().trim().toLowerCase();
    return q
      ? this.products().filter((p) => `${p.name} ${p.keywords.join(' ')}`.toLowerCase().includes(q))
      : this.products();
  });

  ngOnInit(): void {
    const me = this.auth.currentUser();
    if (!me) return;
    this.listings.myProducts(me.id).subscribe({
      next: (list) => {
        this.products.set(list);
        this.loaded.set(true);
      },
      error: () => this.loaded.set(true),
    });
  }

  protected qr(p: Product): void {
    openQrLabel(this.dialog, { code: p.qrCode, name: p.name });
  }

  protected remove(p: Product): void {
    openConfirmDialog(this.dialog, {
      title: 'listing.deleteTitle',
      message: 'listing.deleteMessage',
      confirmText: 'listing.delete',
      danger: true,
    }).subscribe((ok) => {
      if (!ok) return;
      this.busyId.set(p.id);
      this.listings.deleteProduct(p).subscribe({
        next: () => {
          this.products.update((list) => list.filter((x) => x.id !== p.id));
          this.busyId.set(null);
          this.toast.success('listing.deleted');
        },
        error: (err: unknown) => {
          this.busyId.set(null);
          this.toast.error(flowErrorKey(err));
        },
      });
    });
  }
}
