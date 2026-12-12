import { Component, computed, effect, inject, OnInit, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { AuthService } from '../../../core/services/auth.service';
import { InventoryRow, ListingService } from '../../../core/services/listing.service';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { KitPagerComponent } from '../../../shared/admin-kit/kit-pager.component';
import { productDisplayName } from '../products/sample-product-display';
import { openQrLabel } from '../../../shared/components/qr-label/qr-label-dialog.component';

/**
 * المخزون: الكمية الكلية والمباع والمؤجَّر اليوم والمحجوز والمتاح، مع تنبيه النقص.
 * الأرقام من نفس دوال التوفّر التي تتحقق بها الطلبات. [الدليل: InventoryPage + ملحق §5]
 */
@Component({
  selector: 'app-inventory-page',
  imports: [
    RouterLink,
    MatButtonModule,
    MatIconModule,
    MatSlideToggleModule,
    MatTooltipModule,
    TranslatePipe,
    EmptyStateComponent,
    KitPagerComponent,
  ],
  template: `
    <header class="head">
      <h2>{{ 'inventory.title' | translate }}</h2>
      <mat-slide-toggle [checked]="lowOnly()" (change)="lowOnly.set($event.checked)">
        {{ 'inventory.lowOnly' | translate }}
        @if (lowCount()) {
          <span class="count">{{ lowCount() }}</span>
        }
      </mat-slide-toggle>
    </header>

    @if (loaded()) {
      @if (visible().length) {
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">{{ 'inventory.product' | translate }}</th>
                <th scope="col">{{ 'inventory.total' | translate }}</th>
                <th scope="col">{{ 'inventory.sold' | translate }}</th>
                <th scope="col">{{ 'inventory.rentedToday' | translate }}</th>
                <th scope="col">{{ 'inventory.reserved' | translate }}</th>
                <th scope="col">{{ 'inventory.availableToday' | translate }}</th>
                <th scope="col">{{ 'inventory.availableForSale' | translate }}</th>
                <th scope="col">
                  <span class="cdk-visually-hidden">{{ 'inventory.actions' | translate }}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              @for (r of paged(); track r.product.id) {
                <tr [class.low]="r.low">
                  <th scope="row">
                    <a [routerLink]="['/company/products', r.product.id, 'edit']"
                      [queryParams]="{ returnTo: 'inventory' }">
                      <bdi>{{ productDisplayName(r.product.name) }}</bdi>
                    </a>
                    <span class="muted small">{{
                      'offer.' + r.product.offerType | translate
                    }}</span>
                  </th>
                  <td>{{ r.product.totalQuantity }}</td>
                  <td>{{ r.product.soldQuantity }}</td>
                  <td>{{ r.product.offerType === 'sale' ? '—' : r.rentedToday }}</td>
                  <td>{{ r.reservedForSale }}</td>
                  <td>{{ r.product.offerType === 'sale' ? '—' : r.availableToday }}</td>
                  <td>
                    {{ r.availableForSale }}
                    @if (r.low) {
                      <mat-icon class="warn" [matTooltip]="'inventory.lowHint' | translate" inline
                        >warning</mat-icon
                      >
                    }
                  </td>
                  <td>
                    <button
                      mat-icon-button class="qr-action"
                      [matTooltip]="'listing.qr' | translate"
                      [attr.aria-label]="'listing.qr' | translate"
                      (click)="qr(r)"
                    >
                      <mat-icon>qr_code_2</mat-icon>
                    </button>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
        <app-kit-pager [total]="visible().length" [pageSize]="pageSize" [(page)]="page" />
      } @else {
        <app-empty-state
          icon="inventory"
          [message]="lowOnly() ? 'inventory.noLow' : 'listing.noProducts'"
        >
          @if (!lowOnly()) {
            <a mat-flat-button routerLink="/company/products/new" [queryParams]="{ returnTo: 'inventory' }">{{
              'listing.addProduct' | translate
            }}</a>
          }
        </app-empty-state>
      }
    }
  `,
  styleUrl: '../../owner/owner-list.scss',
  styles: `
    .table-wrap {
      overflow-x: auto;
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--bg);
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-variant-numeric: tabular-nums;
    }
    th,
    td {
      padding: var(--space-3) var(--space-4);
      text-align: start;
      border-block-end: 1px solid var(--border);
      white-space: nowrap;
    }
    thead th {
      font-size: var(--fs-xs);
      font-weight: 600;
      color: var(--muted, inherit);
    }
    tbody th {
      font-weight: 500;
    }
    tbody th a {
      display: block;
      color: inherit;
      text-decoration: none;
    }
    tbody th a:is(:hover, :focus-visible),
    .qr-action {
      color: var(--accent-ink);
    }
    tbody tr:last-child > * {
      border-block-end: 0;
    }
    tr.low td:nth-child(7) {
      color: var(--danger);
      font-weight: 600;
    }
    .warn {
      vertical-align: middle;
    }
    .small {
      font-size: var(--fs-xs);
    }
  `,
})
export class InventoryPage implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly listings = inject(ListingService);
  private readonly dialog = inject(MatDialog);

  protected readonly productDisplayName = productDisplayName;
  protected readonly rows = signal<InventoryRow[]>([]);
  protected readonly loaded = signal(false);
  protected readonly lowOnly = signal(false);
  protected readonly pageSize = 10;
  protected readonly page = signal(1);

  protected readonly lowCount = computed(() => this.rows().filter((r) => r.low).length);
  protected readonly visible = computed(() =>
    this.lowOnly() ? this.rows().filter((r) => r.low) : this.rows(),
  );
  protected readonly paged = computed(() => {
    const start = (this.page() - 1) * this.pageSize;
    return this.visible().slice(start, start + this.pageSize);
  });

  constructor() {
    effect(() => {
      this.visible();
      this.page.set(1);
    });
  }

  ngOnInit(): void {
    const me = this.auth.currentUser();
    if (!me) return;
    this.listings.inventory(me.id).subscribe({
      next: (rows) => {
        this.rows.set(rows);
        this.loaded.set(true);
      },
      error: () => this.loaded.set(true),
    });
  }

  protected qr(r: InventoryRow): void {
    openQrLabel(this.dialog, { code: r.product.qrCode, name: productDisplayName(r.product.name) });
  }
}
