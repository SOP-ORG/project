import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { ServiceItem } from '../../../core/models';
import { AuthService } from '../../../core/services/auth.service';
import { ListingService } from '../../../core/services/listing.service';
import { ToastService } from '../../../core/services/toast.service';
import { flowErrorKey } from '../../../core/utils/request.utils';
import { openConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ImageFallbackDirective } from '../../../shared/directives/image-fallback.directive';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';

/** خدمات المزوّد: بحث، إضافة، تعديل، حذف. [الدليل: ManageServicesPage] */
@Component({
  selector: 'app-manage-services-page',
  imports: [
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    TranslatePipe,
    MoneyPipe,
    ImageFallbackDirective,
    EmptyStateComponent,
  ],
  template: `
    <header class="head">
      <h2>
        {{ 'listing.servicesTitle' | translate }} <span class="count">{{ services().length }}</span>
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
          ><mat-icon>add</mat-icon>{{ 'listing.addService' | translate }}</a
        >
      </div>
    </header>

    @if (loaded()) {
      @for (s of visible(); track s.id) {
        <article class="card">
          <img
            class="thumb"
            appImageFallback
            [src]="s.images[0] || 'images/placeholder.svg'"
            alt=""
          />
          <div class="info">
            <h3>
              <a [routerLink]="['/services', s.id]">{{ s.name }}</a>
            </h3>
            <p class="muted">
              {{ 'listing.type.' + s.type | translate }} · {{ s.basePrice | money }}
              {{ 'price.' + s.pricingModel | translate }}
            </p>
            <p class="muted small">
              {{ s.openTime }}–{{ s.closeTime }}
              @if (s.ratingCount) {
                · ★ {{ s.ratingAvg.toFixed(1) }} ({{ s.ratingCount }})
              }
            </p>
          </div>
          <div class="actions">
            <a mat-stroked-button [routerLink]="[s.id, 'edit']">
              <mat-icon>edit</mat-icon>{{ 'listing.edit' | translate }}
            </a>
            <button mat-button class="danger" [disabled]="busyId() === s.id" (click)="remove(s)">
              {{ 'listing.delete' | translate }}
            </button>
          </div>
        </article>
      } @empty {
        <app-empty-state
          icon="design_services"
          [message]="q() ? 'listing.noMatch' : 'listing.noServices'"
        >
          @if (!q()) {
            <a mat-flat-button routerLink="new">{{ 'listing.addService' | translate }}</a>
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
    @media (max-width: 640px) {
      .card {
        flex-wrap: wrap;
      }
    }
  `,
})
export class ManageServicesPage implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly listings = inject(ListingService);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(ToastService);

  protected readonly services = signal<ServiceItem[]>([]);
  protected readonly loaded = signal(false);
  protected readonly busyId = signal<string | null>(null);
  protected readonly q = signal('');

  protected readonly visible = computed(() => {
    const q = this.q().trim().toLowerCase();
    return q
      ? this.services().filter((s) => `${s.name} ${s.description}`.toLowerCase().includes(q))
      : this.services();
  });

  ngOnInit(): void {
    const me = this.auth.currentUser();
    if (!me) return;
    this.listings.myServices(me.id).subscribe({
      next: (list) => {
        this.services.set(list);
        this.loaded.set(true);
      },
      error: () => this.loaded.set(true),
    });
  }

  protected remove(s: ServiceItem): void {
    openConfirmDialog(this.dialog, {
      title: 'listing.deleteServiceTitle',
      message: 'listing.deleteMessage',
      confirmText: 'listing.delete',
      danger: true,
    }).subscribe((ok) => {
      if (!ok) return;
      this.busyId.set(s.id);
      this.listings.deleteService(s).subscribe({
        next: () => {
          this.services.update((list) => list.filter((x) => x.id !== s.id));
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
