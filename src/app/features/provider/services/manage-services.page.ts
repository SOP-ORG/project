import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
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
    MatIconModule,
    MatTooltipModule,
    TranslatePipe,
    MoneyPipe,
    ImageFallbackDirective,
    EmptyStateComponent,
  ],
  template: `
    <header class="dashboard-page-header">
      <h2>{{ 'listing.servicesTitle' | translate }}</h2>
      <div class="tools">
        <label class="search">
          <mat-icon>search</mat-icon>
          <input
            #query
            type="search"
            [attr.aria-label]="'listing.search' | translate"
            [placeholder]="'listing.search' | translate"
            [value]="q()"
            (input)="search(query.value)"
          />
        </label>
        <a mat-flat-button class="add" routerLink="new">
          <mat-icon>add</mat-icon>{{ 'listing.addService' | translate }}
        </a>
      </div>
    </header>

    @if (loaded()) {
      <section class="results" [attr.aria-label]="'listing.servicesTitle' | translate">
        <p class="result-count">{{ 'listing.servicesTitle' | translate }} · {{ visible().length }}</p>
        <div class="service-grid">
          @for (s of pagedServices(); track s.id) {
            <article class="card service">
              <a class="preview" [routerLink]="['/services', s.id]" [attr.aria-label]="s.name">
                <img appImageFallback [src]="s.images[0] || 'images/placeholder.svg'" alt="" loading="lazy" />
                <span class="type-badge">{{ 'listing.type.' + s.type | translate }}</span>
              </a>
              <div class="info">
                <h3><a [routerLink]="['/services', s.id]">{{ s.name }}</a></h3>
                <p class="prices">{{ s.basePrice | money }} {{ 'price.' + s.pricingModel | translate }}</p>
                <p class="muted small">
                  {{ s.openTime }}–{{ s.closeTime }}
                  @if (s.ratingCount) { · ★ {{ s.ratingAvg.toFixed(1) }} ({{ s.ratingCount }}) }
                </p>
              </div>
              <div class="actions">
                <a mat-icon-button [routerLink]="[s.id, 'edit']" [matTooltip]="'listing.edit' | translate" [attr.aria-label]="'listing.edit' | translate"><mat-icon>edit</mat-icon></a>
                <button mat-icon-button class="danger" [matTooltip]="'listing.delete' | translate" [attr.aria-label]="'listing.delete' | translate" [disabled]="busyId() === s.id" (click)="remove(s)"><mat-icon>delete_outline</mat-icon></button>
              </div>
            </article>
          } @empty {
            <app-empty-state icon="design_services" [message]="q() ? 'listing.noMatch' : 'listing.noServices'">
              @if (!q()) { <a mat-flat-button routerLink="new">{{ 'listing.addService' | translate }}</a> }
            </app-empty-state>
          }
        </div>
        @if (visible().length) {
          <nav class="pagination" aria-label="Service pages">
            <button mat-stroked-button type="button" [disabled]="currentPage() === 1" (click)="goToPage(currentPage() - 1)">
              {{ 'pagination.previous' | translate }}
            </button>
            <div class="page-numbers">
              @for (page of pages(); track page) {
                <button mat-button type="button" class="page-button" [class.active]="currentPage() === page" [attr.aria-current]="currentPage() === page ? 'page' : null" (click)="goToPage(page)">{{ page }}</button>
              }
            </div>
            <button mat-stroked-button type="button" [disabled]="currentPage() === pageCount()" (click)="goToPage(currentPage() + 1)">
              {{ 'pagination.next' | translate }}
            </button>
          </nav>
        }
      </section>
    }
  `,
  styles: `
    :host { display:grid; gap:20px; container-type:inline-size; max-inline-size:1360px; margin-inline:auto; }
    .tools {
      --control-size:46px;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      min-inline-size:0;
      max-inline-size:100%;
    }
    .search,.add { box-sizing:border-box; min-block-size:var(--control-size); border-radius:var(--radius-sm); }
    .search { display:flex; align-items:center; gap:8px; flex:1 1 160px; min-inline-size:0; padding-inline:12px; border:1px solid var(--field-border); background:var(--surface); color:var(--muted); }
    .search:focus-within { outline:2px solid var(--accent); outline-offset:2px; }
    .search mat-icon { flex:none; }
    .search input { inline-size:100%; min-inline-size:0; border:0; outline:0; color:var(--text); background:transparent; font:inherit; }
    .search input::placeholder { color:var(--muted); text-overflow:ellipsis; }
    .result-count { margin:0 0 10px; color:var(--muted); font-size:.875rem; }
    .service-grid { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:12px; }
    .service-grid app-empty-state { grid-column:1 / -1; }
    .service { display:flex; flex-direction:column; gap:8px; min-inline-size:0; padding:8px; border:1px solid var(--border); border-radius:var(--radius); background:var(--surface); }
    .preview { position:relative; display:block; aspect-ratio:3 / 2; border-radius:var(--radius-sm); background:var(--neutral-soft); overflow:hidden; }
    .preview img { display:block; inline-size:100%; block-size:100%; object-fit:cover; }
    .type-badge { position:absolute; inset-block-end:6px; inset-inline-start:6px; padding:3px 6px; border-radius:999px; background:var(--surface); color:var(--muted); font-size:.7rem; }
    .info { display:grid; gap:4px; padding-inline:5px; overflow-wrap:anywhere; }
    h3,p { margin:0; }
    h3 { font-size:1rem; }
    h3 a { color:inherit; text-decoration:none; }
    h3 a:is(:hover,:focus-visible) { color:var(--accent-ink,var(--text)); }
    .info p { font-size:.8rem; }
    .prices { font-weight:700; }
    .actions { display:flex; justify-content:flex-end; align-items:center; flex-wrap:wrap; gap:2px; margin-block-start:auto; padding:3px; border-block-start:1px solid var(--border); direction:ltr; }
    .actions .mat-mdc-icon-button { display:grid; place-items:center; inline-size:36px; block-size:36px; padding:0; }
    .actions mat-icon { inline-size:18px; block-size:18px; font-size:18px; }
    .danger { color:var(--danger); }
    .small { font-size:.8rem; }
    .pagination { display:flex; align-items:center; justify-content:center; gap:8px; margin-block:20px 4px; }
    .pagination button { min-inline-size:42px; }
    .page-numbers { display:flex; flex-wrap:wrap; justify-content:center; gap:4px; }
    .page-button.active { background:var(--accent-soft); color:var(--accent-ink); font-weight:700; }
    @media (max-width: 760px) { .service-grid { grid-template-columns:repeat(2,minmax(0,1fr)); } }
    @media (max-width: 480px) {
      .service-grid { grid-template-columns:minmax(0,1fr); }
      .pagination { gap:4px; }
      .pagination > button { min-inline-size:0; padding-inline:10px; }
      .tools { align-items:stretch; }
      .add { flex:1 1 auto; }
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
  protected readonly currentPage = signal(1);
  private readonly pageSize = 3;

  protected readonly visible = computed(() => {
    const q = this.q().trim().toLowerCase();
    return q
      ? this.services().filter((s) => `${s.name} ${s.description}`.toLowerCase().includes(q))
      : this.services();
  });
  protected readonly pageCount = computed(() => Math.max(1, Math.ceil(this.visible().length / this.pageSize)));
  protected readonly pages = computed(() => Array.from({ length: this.pageCount() }, (_, index) => index + 1));
  protected readonly pagedServices = computed(() => {
    const page = Math.min(this.currentPage(), this.pageCount());
    const start = (page - 1) * this.pageSize;
    return this.visible().slice(start, start + this.pageSize);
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
          this.currentPage.set(1);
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

  protected search(query: string): void {
    this.q.set(query);
    this.currentPage.set(1);
  }

  protected goToPage(page: number): void {
    this.currentPage.set(Math.min(Math.max(1, page), this.pageCount()));
  }
}
