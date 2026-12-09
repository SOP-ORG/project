import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { Observable } from 'rxjs';
import { Delivery } from '../../core/models';
import { AuthService } from '../../core/services/auth.service';
import { DeliveryDetails, DeliveryService } from '../../core/services/delivery.service';
import { ToastService } from '../../core/services/toast.service';
import { flowErrorKey } from '../../core/utils/request.utils';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { LocalDatePipe } from '../../shared/pipes/local-date.pipe';
import { openWorkerDeliverDialog } from './worker-deliver.dialog';

interface Row {
  d: Delivery;
  det: DeliveryDetails | undefined;
}

/** مهام العامل: الحالية أو السجل. كل خطوة تغيّر حالة المهمة ويصل الإشعار للطرف المعني. */
@Component({
  selector: 'app-worker-jobs-page',
  imports: [MatButtonModule, TranslatePipe, LocalDatePipe, EmptyStateComponent],
  template: `
    <header class="head">
      <h2>{{ (history() ? 'sidebar.deliveryHistory' : 'sidebar.myDeliveries') | translate }}</h2>
    </header>

    @if (loaded()) {
      @for (r of visible(); track r.d.id) {
        <article class="card">
          <div class="row">
            <h3>
              {{ 'delivery.purpose_' + r.d.purpose | translate }} · {{ r.d.createdAt | localDate }}
            </h3>
            <span class="chip" [class.ok]="r.d.status === 'Delivered'">
              {{ 'delivery.status_' + r.d.status | translate }}
            </span>
          </div>

          <div class="grid">
            <div>
              <b>{{
                (r.d.purpose === 'delivery' ? 'delivery.pickupPoint' : 'delivery.customerPoint')
                  | translate
              }}</b>
              <p class="muted small">
                @if (r.d.purpose === 'delivery') {
                  {{ r.det?.owner?.business?.name ?? r.det?.owner?.fullName }} ·
                  {{ r.det?.owner?.business?.location }}
                  · <span dir="ltr">{{ r.det?.owner?.phone }}</span>
                } @else {
                  {{ r.det?.customer?.fullName }} · {{ r.d.city }} · {{ r.det?.address?.street }} ·
                  <span dir="ltr">{{ r.det?.customer?.phone }}</span>
                }
              </p>
            </div>
            <div>
              <b>{{
                (r.d.purpose === 'delivery' ? 'delivery.customerPoint' : 'delivery.pickupPoint')
                  | translate
              }}</b>
              <p class="muted small">
                @if (r.d.purpose === 'delivery') {
                  {{ r.det?.customer?.fullName }} · {{ r.d.city }} · {{ r.det?.address?.street }}
                  @if (r.det?.address?.details) {
                    · {{ r.det?.address?.details }}
                  }
                  · <span dir="ltr">{{ r.det?.customer?.phone }}</span>
                } @else {
                  {{ r.det?.owner?.business?.name ?? r.det?.owner?.fullName }} ·
                  {{ r.det?.owner?.business?.location }}
                  · <span dir="ltr">{{ r.det?.owner?.phone }}</span>
                }
              </p>
            </div>
            <div>
              <b>{{ 'delivery.items' | translate }}</b>
              <p class="muted small">{{ r.det?.items?.join('، ') }}</p>
            </div>
          </div>

          @if (r.d.setupRequired && r.d.purpose === 'delivery') {
            <p class="chips">
              <span class="chip warn">{{ 'delivery.setupRequiredChip' | translate }}</span>
            </p>
          }

          <div class="actions">
            @switch (r.d.status) {
              @case ('Assigned') {
                <button mat-flat-button [disabled]="busyId() === r.d.id" (click)="pickUp(r.d)">
                  {{ 'delivery.act_pickup_' + r.d.purpose | translate }}
                </button>
              }
              @case ('PickedUp') {
                <button mat-flat-button [disabled]="busyId() === r.d.id" (click)="startRoute(r.d)">
                  {{ 'delivery.act_route' | translate }}
                </button>
              }
              @case ('OnTheWay') {
                <button mat-flat-button [disabled]="busyId() === r.d.id" (click)="complete(r.d)">
                  {{ 'delivery.act_complete_' + r.d.purpose | translate }}
                </button>
              }
            }
          </div>
        </article>
      } @empty {
        <app-empty-state icon="local_shipping" message="delivery.noJobs" />
      }
    }
  `,
  styleUrl: './delivery.scss',
})
export class WorkerJobsPage {
  private readonly auth = inject(AuthService);
  private readonly service = inject(DeliveryService);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(ToastService);
  private readonly route = inject(ActivatedRoute);

  private readonly data = toSignal(this.route.data, { requireSync: true });
  protected readonly history = computed(() => !!this.data()['history']);
  protected readonly loaded = signal(false);
  protected readonly busyId = signal<string | null>(null);
  private readonly rows = signal<Row[]>([]);

  protected readonly visible = computed(() =>
    this.rows().filter((r) =>
      this.history()
        ? ['Delivered', 'Cancelled'].includes(r.d.status)
        : ['Assigned', 'PickedUp', 'OnTheWay'].includes(r.d.status),
    ),
  );

  constructor() {
    this.reload();
  }

  protected pickUp(d: Delivery): void {
    this.run(d, this.service.pickUp(d.id, this.workerId()), 'delivery.pickedUp');
  }

  protected startRoute(d: Delivery): void {
    this.run(d, this.service.startRoute(d.id, this.workerId()), 'delivery.onTheWay');
  }

  protected complete(d: Delivery): void {
    openWorkerDeliverDialog(this.dialog, d).subscribe((proof) => {
      if (proof) {
        this.run(d, this.service.complete(d.id, this.workerId(), proof), 'delivery.completed');
      }
    });
  }

  private workerId(): string {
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
      },
    });
  }

  private reload(): void {
    const id = this.workerId();
    if (!id) return;
    this.service.forWorker(id).subscribe((list) => {
      this.service.details(list).subscribe((map) => {
        this.rows.set(list.map((d) => ({ d, det: map.get(d.id) })));
        this.loaded.set(true);
      });
    });
  }
}
