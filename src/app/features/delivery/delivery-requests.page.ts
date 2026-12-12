import { CityNamePipe } from '../../shared/pipes/city-name.pipe';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import { Observable } from 'rxjs';
import { Delivery } from '../../core/models';
import { AuthService } from '../../core/services/auth.service';
import { DeliveryDetails, DeliveryService } from '../../core/services/delivery.service';
import { ToastService } from '../../core/services/toast.service';
import { flowErrorKey } from '../../core/utils/request.utils';
import { openApproveDialog } from '../../shared/components/approve-dialog/approve-dialog.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { KitPagerComponent } from '../../shared/admin-kit/kit-pager.component';
import { LocalDatePipe } from '../../shared/pipes/local-date.pipe';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { liveRefresh } from '../../core/utils/live-refresh';
import { silentContext } from '../../core/http/http-context';
type Tab = 'new' | 'active' | 'done';

interface Row {
  d: Delivery;
  det: DeliveryDetails | undefined;
}

/**
 * طلبات التوصيل الواردة لشركة التوصيل: قبول أو رفض بسبب، ثم تعيين عامل.
 * مهام الاستلام (إرجاع التأجير) تصل مقبولة وتحتاج تعيين عامل فقط.
 */
@Component({
  selector: 'app-delivery-requests-page',
  imports: [
    CityNamePipe,
    MatButtonModule,
    MatButtonToggleModule,
    MatIconModule,
    TranslatePipe,
    LocalDatePipe,
    MoneyPipe,
    EmptyStateComponent,
    KitPagerComponent,
  ],
  template: `
    <header class="head">
      <h2>{{ 'sidebar.deliveryRequests' | translate }}</h2>
      <mat-button-toggle-group [value]="tab()" (change)="tab.set($event.value)">
        @for (t of tabs; track t) {
          <mat-button-toggle [value]="t">
            {{ 'delivery.tab_' + t | translate }}
            @if (t === 'new' && counts().new) {
              <span class="chip warn">{{ counts().new }}</span>
            }
          </mat-button-toggle>
        }
      </mat-button-toggle-group>
    </header>

    @if (loaded()) {
      @if (visible().length) {
        <div class="jobs">
          @for (r of paged(); track r.d.id) {
            <article class="job">
              <header>
                <mat-icon class="kind" aria-hidden="true">{{
                  r.d.purpose === 'delivery' ? 'local_shipping' : 'assignment_return'
                }}</mat-icon>
                <div>
                  <h3>{{ 'delivery.purpose_' + r.d.purpose | translate }}</h3>
                  <small>{{ r.d.createdAt | localDate }}</small>
                </div>
                <span
                  class="chip"
                  [class.ok]="r.d.status === 'Delivered'"
                  [class.bad]="r.d.status === 'Cancelled'"
                >
                  {{ 'delivery.status_' + r.d.status | translate }}
                </span>
              </header>

              <dl class="route">
                <div>
                  <dt>{{ 'delivery.from' | translate }}</dt>
                  <dd>
                    @if (r.d.purpose === 'delivery') {
                      {{ r.det?.owner?.business?.name ?? r.det?.owner?.fullName }}
                      · {{ r.det?.owner?.business?.location }}
                    } @else {
                      {{ r.det?.customer?.fullName }} · {{ r.det?.address?.street }}
                    }
                  </dd>
                </div>
                <div>
                  <dt>{{ 'delivery.to' | translate }}</dt>
                  <dd>
                    @if (r.d.purpose === 'delivery') {
                      {{ r.det?.customer?.fullName }} · {{ r.d.city | cityName | translate }} ·
                      {{ r.det?.address?.street }}
                    } @else {
                      {{ r.det?.owner?.business?.name ?? r.det?.owner?.fullName }}
                    }
                  </dd>
                </div>
              </dl>

              <div class="items">
                <mat-icon aria-hidden="true">inventory_2</mat-icon>
                <span [attr.aria-label]="'delivery.items' | translate">{{
                  r.det?.items?.join('، ')
                }}</span>
              </div>

              @if (r.d.setupRequired || r.d.status === 'Accepted' || r.det?.worker) {
                <div class="chips">
                  @if (r.d.setupRequired) {
                    <span class="chip warn">{{ 'delivery.setupRequiredChip' | translate }}</span>
                  }
                  @if (r.d.status === 'Accepted') {
                    <span class="chip warn">{{ 'delivery.broadcastHint' | translate }}</span>
                  }
                  @if (r.det?.worker) {
                    <span class="chip ok">{{ r.det?.worker?.fullName }}</span>
                  }
                </div>
              }

              @if (r.d.fee > 0 || r.d.status === 'Requested') {
                <footer>
                  @if (r.d.fee > 0) {
                    <div class="fee">
                      <small>{{ 'cost.delivery' | translate }}</small>
                      <strong>{{ r.d.fee | money }}</strong>
                    </div>
                  }
                  @if (r.d.status === 'Requested') {
                    <button mat-flat-button [disabled]="busyId() === r.d.id" (click)="accept(r.d)">
                      <mat-icon>check</mat-icon>
                      {{ 'delivery.accept' | translate }}
                    </button>
                  }
                </footer>
              }
            </article>
          }
        </div>
        <app-kit-pager [total]="visible().length" [pageSize]="pageSize" [(page)]="page" />
      } @else {
        <app-empty-state icon="local_shipping" message="delivery.noRequests" />
      }
    }
  `,
  styleUrl: './delivery.scss',
  styles: `
    .jobs {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 340px), 1fr));
      gap: 14px;
    }
    .job {
      display: flex;
      flex-direction: column;
      gap: 14px;
      min-inline-size: 0;
      padding: 18px;
      border: 1px solid var(--border);
      border-radius: var(--radius-lg);
      background: var(--surface);
      transition:
        transform 0.2s,
        border-color 0.2s;
    }
    .job:hover {
      transform: translateY(-3px);
      border-color: var(--brand-rose);
    }
    .job header {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .job header div {
      flex: 1;
      min-inline-size: 0;
    }
    .job h3 {
      margin: 0;
      font-size: 1rem;
    }
    small,
    dt {
      color: var(--muted);
      font-size: 0.78rem;
    }
    .kind {
      flex-shrink: 0;
      box-sizing: content-box;
      padding: 9px;
      border-radius: 12px;
      color: var(--brand-white);
      background: linear-gradient(135deg, var(--brand-wine), var(--brand-rose));
    }
    .route {
      display: grid;
      gap: 10px;
      margin: 0;
    }
    .route div {
      position: relative;
      padding-inline-start: 24px;
    }
    .route div::before {
      content: '';
      position: absolute;
      inset-block-start: 3px;
      inset-inline-start: 2px;
      width: 12px;
      height: 12px;
      box-sizing: border-box;
      border: 3px solid var(--brand-rose);
      border-radius: 50%;
    }
    .route div + div::before {
      background: var(--brand-rose);
    }
    .route div:first-child::after {
      content: '';
      position: absolute;
      inset-block: 17px -11px;
      inset-inline-start: 7px;
      border-inline-start: 2px dashed var(--border);
    }
    dd {
      margin: 0;
      overflow-wrap: anywhere;
    }
    .items {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 10px 12px;
      border: 1px dashed var(--border);
      border-radius: var(--radius-sm);
      font-size: 0.9rem;
      overflow-wrap: anywhere;
    }
    .items mat-icon {
      flex-shrink: 0;
      color: var(--muted);
    }
    .job footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin-block-start: auto;
      padding-block-start: 12px;
      border-block-start: 1px solid var(--border);
    }
    .fee {
      display: grid;
    }
    .fee strong {
      font-size: 1.25rem;
    }
    .job footer button {
      margin-inline-start: auto;
    }
    @media (prefers-reduced-motion: reduce) {
      .job {
        transition: none;
      }
      .job:hover {
        transform: none;
      }
    }
  `,
})
export class DeliveryRequestsPage {
  private readonly auth = inject(AuthService);
  private readonly service = inject(DeliveryService);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(ToastService);

  protected readonly tabs: Tab[] = ['new', 'active', 'done'];
  protected readonly tab = signal<Tab>('new');
  protected readonly loaded = signal(false);
  protected readonly busyId = signal<string | null>(null);
  protected readonly pageSize = 6;
  protected readonly page = signal(1);

  private readonly rows = signal<Row[]>([]);

  protected readonly counts = computed(() => ({
    new: this.rows().filter((r) => r.d.status === 'Requested').length,
  }));
  protected readonly visible = computed(() =>
    this.rows().filter((r) => {
      const s = r.d.status;
      if (this.tab() === 'new') return s === 'Requested';
      if (this.tab() === 'done') return ['Delivered', 'Cancelled'].includes(s);
      return ['Accepted', 'Assigned', 'PickedUp', 'OnTheWay'].includes(s);
    }),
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
    this.reload();
    // طلبات توصيل جديدة وتقدّم العمال يظهران دون تحديث الصفحة.
    liveRefresh(() => {
      if (!this.busyId()) this.reload(true);
    });
  }

  protected accept(d: Delivery): void {
    this.run(d, this.service.accept(d.id, this.companyId()), 'delivery.accepted');
  }

  private companyId(): string {
    return this.auth.currentUser()?.id ?? '';
  }

  private run(d: Delivery, action$: Observable<unknown>, successKey: string): void {
    this.busyId.set(d.id);
    action$.subscribe({
      next: () => {
        this.busyId.set(null);
        this.toast.success(successKey);
        this.reload();
      },
      error: (err: unknown) => {
        this.busyId.set(null);
        this.toast.error(flowErrorKey(err));
        // قد تكون العملية تمّت جزئياً على الخادم: نعرض الحالة الحقيقية دون تحديث الصفحة.
        this.reload();
      },
    });
  }

  private reload(silent = false): void {
    const id = this.companyId();
    if (!id) return;
    const opts = silent ? { context: silentContext() } : {};
    this.service.forCompany(id, opts).subscribe((list) => {
      this.service.details(list).subscribe((map) => {
        this.rows.set(list.map((d) => ({ d, det: map.get(d.id) })));
        this.loaded.set(true);
      });
    });
  }
}
