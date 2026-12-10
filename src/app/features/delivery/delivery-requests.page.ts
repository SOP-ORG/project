import { CityNamePipe } from '../../shared/pipes/city-name.pipe';
import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDialog } from '@angular/material/dialog';
import { TranslatePipe } from '@ngx-translate/core';
import { Observable } from 'rxjs';
import { Delivery } from '../../core/models';
import { AuthService } from '../../core/services/auth.service';
import { DeliveryDetails, DeliveryService } from '../../core/services/delivery.service';
import { ToastService } from '../../core/services/toast.service';
import { flowErrorKey } from '../../core/utils/request.utils';
import { openApproveDialog } from '../../shared/components/approve-dialog/approve-dialog.component';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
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
    TranslatePipe,
    LocalDatePipe,
    MoneyPipe,
    EmptyStateComponent,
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
      @for (r of visible(); track r.d.id) {
        <article class="card">
          <div class="row">
            <h3>
              {{ 'delivery.purpose_' + r.d.purpose | translate }} ·
              {{ r.d.createdAt | localDate }}
            </h3>
            <span
              class="chip"
              [class.ok]="r.d.status === 'Delivered'"
              [class.bad]="r.d.status === 'Cancelled'"
            >
              {{ 'delivery.status_' + r.d.status | translate }}
            </span>
          </div>

          <div class="grid">
            <div>
              <b>{{ 'delivery.from' | translate }}</b>
              <p class="muted small">
                @if (r.d.purpose === 'delivery') {
                  {{ r.det?.owner?.business?.name ?? r.det?.owner?.fullName }}
                  · {{ r.det?.owner?.business?.location }}
                } @else {
                  {{ r.det?.customer?.fullName }} · {{ r.det?.address?.street }}
                }
              </p>
            </div>
            <div>
              <b>{{ 'delivery.to' | translate }}</b>
              <p class="muted small">
                @if (r.d.purpose === 'delivery') {
                  {{ r.det?.customer?.fullName }} · {{ r.d.city | cityName | translate }} ·
                  {{ r.det?.address?.street }}
                } @else {
                  {{ r.det?.owner?.business?.name ?? r.det?.owner?.fullName }}
                }
              </p>
            </div>
            <div>
              <b>{{ 'delivery.items' | translate }}</b>
              <p class="muted small">{{ r.det?.items?.join('، ') }}</p>
            </div>
          </div>

          <div class="chips">
            @if (r.d.fee > 0) {
              <span class="chip">{{ 'cost.delivery' | translate }}: {{ r.d.fee | money }}</span>
            }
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

          <div class="actions">
            @switch (r.d.status) {
              @case ('Requested') {
                <button mat-flat-button [disabled]="busyId() === r.d.id" (click)="accept(r.d)">
                  {{ 'delivery.accept' | translate }}
                </button>
              }
            }
          </div>
        </article>
      } @empty {
        <app-empty-state icon="local_shipping" message="delivery.noRequests" />
      }
    }
  `,
  styleUrl: './delivery.scss',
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

  constructor() {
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
