import { Component, inject, OnInit, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { Package } from '../../../core/models';
import { PackagesApiService } from '../../../core/services/api';
import { AuthService } from '../../../core/services/auth.service';
import { PackageService } from '../../../core/services/package.service';
import { ToastService } from '../../../core/services/toast.service';
import { FlowError, flowErrorKey } from '../../../core/utils/request.utils';
import { openConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ImageFallbackDirective } from '../../../shared/directives/image-fallback.directive';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';

/** باقات المالك (شركة أو مزوّد): إضافة، تعديل، تفعيل وإيقاف، حذف. [الدليل: ManagePackagesPage] */
@Component({
  selector: 'app-manage-packages-page',
  imports: [
    RouterLink,
    MatButtonModule,
    MatIconModule,
    MatSlideToggleModule,
    TranslatePipe,
    MoneyPipe,
    ImageFallbackDirective,
    EmptyStateComponent,
  ],
  template: `
    <header class="head">
      <h2>
        {{ 'packages.mineTitle' | translate }} <span class="count">{{ list().length }}</span>
      </h2>
      <a mat-flat-button routerLink="new"
        ><mat-icon>add</mat-icon>{{ 'packages.add' | translate }}</a
      >
    </header>

    @if (loaded()) {
      @for (p of list(); track p.id) {
        <article class="card" [class.off]="!p.active">
          <img
            class="thumb"
            appImageFallback
            [src]="p.images[0] || 'images/placeholder.svg'"
            alt=""
          />
          <div class="info">
            <h3>
              <a [routerLink]="['/packages', p.id]">{{ p.name }}</a>
            </h3>
            <p class="muted">
              @if (p.offerType) {
                {{ 'offer.' + p.offerType | translate }} ·
              }
              {{ p.price | money }}
              @if (p.offerType === 'rent') {
                {{ 'price.perDay' | translate }}
              }
              · {{ 'packages.itemCount' | translate: { n: p.items.length } }}
            </p>
            <p class="muted small">{{ itemNames(p) }}</p>
          </div>
          <div class="actions">
            <mat-slide-toggle
              [checked]="p.active"
              [disabled]="busyId() === p.id"
              (change)="toggle(p, $event.checked)"
            >
              {{ 'packages.active' | translate }}
            </mat-slide-toggle>
            <a mat-stroked-button [routerLink]="[p.id, 'edit']"
              ><mat-icon>edit</mat-icon>{{ 'listing.edit' | translate }}</a
            >
            <button mat-button class="danger" [disabled]="busyId() === p.id" (click)="remove(p)">
              {{ 'listing.delete' | translate }}
            </button>
          </div>
        </article>
      } @empty {
        @if (!isCompany || !showPreview()) {
          <app-empty-state icon="redeem" message="packages.noneMine">
            <a mat-flat-button routerLink="new">{{ 'packages.add' | translate }}</a>
          </app-empty-state>
        }
      }

      @if (isCompany) {
        <section class="package-preview" aria-labelledby="package-preview-title">
          <div class="preview-head">
            <div>
              <h3 id="package-preview-title">{{ 'companyPreview.packages' | translate }}</h3>
              <p class="muted">{{ 'companyPreview.packageNote' | translate }}</p>
            </div>
            <button mat-stroked-button type="button" (click)="showPreview.set(!showPreview())"
              [attr.aria-expanded]="showPreview()">
              {{ (showPreview() ? 'companyPreview.hide' : 'companyPreview.show') | translate }}
            </button>
          </div>
          @if (showPreview()) {
            <div class="preview-grid">
              @for (sample of samples; track sample.name) {
                <article class="card preview-card">
                  <img [src]="sample.image" alt="" loading="lazy" />
                  <div class="preview-content">
                    <h3>{{ sample.name }}</h3>
                    <p class="muted">{{ sample.items }}</p>
                    <strong>{{ sample.price | money }}</strong>
                    <span class="muted"> {{ 'price.perDay' | translate }}</span>
                  </div>
                </article>
              }
            </div>
          }
        </section>
      }
    }
  `,
  styleUrl: '../owner-list.scss',
  styles: `
    .card {
      align-items: center;
      flex-wrap: nowrap;
    }
    .card.off {
      opacity: 0.65;
    }
    .thumb {
      width: 72px;
      height: 72px;
      object-fit: contain;
      border-radius: 10px;
      flex-shrink: 0;
    }
    .info {
      flex: 1;
      min-width: 0;
    }
    h3 a {
      color: inherit;
    }
    p {
      margin: 0;
    }
    .small {
      font-size: var(--fs-xs);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .actions {
      align-items: center;
    }
    .package-preview {
      display: grid;
      gap: 14px;
      margin-block-start: 18px;
    }
    .preview-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 12px;
    }
    .preview-head p {
      margin-block-start: 4px;
    }
    .preview-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 210px), 1fr));
      gap: 14px;
    }
    .preview-card {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 0;
      padding: 8px;
      margin: 0;
    }
    .preview-card img {
      display: block;
      width: 100%;
      height: 120px;
      object-fit: contain;
      border-radius: var(--radius-sm);
    }
    .preview-content {
      padding: 10px 6px;
    }
    .preview-content p {
      margin-block: 4px 8px;
    }
    @media (max-width: 640px) {
      .card {
        flex-wrap: wrap;
      }
    }
  `,
})
export class ManagePackagesPage implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly packages = inject(PackageService);
  private readonly packagesApi = inject(PackagesApiService);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(ToastService);

  protected readonly isCompany = this.auth.currentUser()?.role === 'Company';
  protected readonly showPreview = signal(true);
  protected readonly samples = [
    { name: 'Conference Audio Kit', items: '2 PA speakers · 2 wireless microphones', price: 85, image: 'images/sample-event-audio.png' },
    { name: 'Production Transport Kit', items: '3 equipment cases · 2 cable organizers', price: 45, image: 'images/sample-equipment-case.png' },
    { name: 'Reception Sound Package', items: '2 PA speakers · stands · cables', price: 65, image: 'images/sample-pa-speakers.png' },
  ];
  protected readonly list = signal<Package[]>([]);
  protected readonly loaded = signal(false);
  protected readonly busyId = signal<string | null>(null);

  ngOnInit(): void {
    const me = this.auth.currentUser();
    if (!me) return;
    this.packages.mine(me.id).subscribe({
      next: (list) => {
        this.list.set(list);
        this.loaded.set(true);
      },
      error: () => this.loaded.set(true),
    });
  }

  protected itemNames(p: Package): string {
    return p.items.map((i) => (i.quantity > 1 ? `${i.name} × ${i.quantity}` : i.name)).join('، ');
  }

  protected toggle(p: Package, active: boolean): void {
    const me = this.auth.currentUser();
    if (!me) return;
    this.busyId.set(p.id);
    this.packagesApi
      .patch(p.id, { active }, (current) => {
        if (current.ownerId !== me.id) throw new FlowError('NOT_ALLOWED');
      })
      .subscribe({
        next: (updated) => {
          this.list.update((list) => list.map((x) => (x.id === p.id ? updated : x)));
          this.busyId.set(null);
        },
        error: (err: unknown) => {
          this.busyId.set(null);
          this.toast.error(flowErrorKey(err));
        },
      });
  }

  protected remove(p: Package): void {
    openConfirmDialog(this.dialog, {
      title: 'packages.deleteTitle',
      message: 'packages.deleteMessage',
      confirmText: 'listing.delete',
      danger: true,
    }).subscribe((ok) => {
      if (!ok) return;
      this.busyId.set(p.id);
      this.packages.remove(p).subscribe({
        next: () => {
          this.list.update((list) => list.filter((x) => x.id !== p.id));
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
