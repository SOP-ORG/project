import { CityNamePipe } from '../../shared/pipes/city-name.pipe';
import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { forkJoin, Observable, of } from 'rxjs';
import { Address, Delivery } from '../../core/models';
import { AuthService } from '../../core/services/auth.service';
import { DeliveryDetails, DeliveryService } from '../../core/services/delivery.service';
import { ToastService } from '../../core/services/toast.service';
import { LanguageService } from '../../core/services/language.service';
import { cityLabel } from '../../core/utils/delivery.utils';
import { RecordListComponent, RecordRow } from '../../shared/components/record-list/record-list.component';
import { flowErrorKey } from '../../core/utils/request.utils';
import { EmptyStateComponent } from '../../shared/components/empty-state/empty-state.component';
import { LocalDatePipe } from '../../shared/pipes/local-date.pipe';
import { openWorkerDeliverDialog } from './worker-deliver.dialog';
import { liveRefresh } from '../../core/utils/live-refresh';
import { silentContext } from '../../core/http/http-context';
interface Row {
  d: Delivery;
  det: DeliveryDetails | undefined;
}

/** مهام العامل: الحالية أو السجل. كل خطوة تغيّر حالة المهمة ويصل الإشعار للطرف المعني. */
@Component({
  selector: 'app-worker-jobs-page',
  imports: [
    CityNamePipe,
    MatButtonModule,
    MatIconModule,
    RouterLink,
    TranslatePipe,
    LocalDatePipe,
    EmptyStateComponent,
    RecordListComponent,
  ],
  template: `
    <header class="hero">
      <div>
        <p class="hello">{{ 'workerHome.hello' | translate: { name: user()?.fullName ?? '' } }}</p>
        <h2>{{ (history() ? 'sidebar.deliveryHistory' : 'sidebar.myDeliveries') | translate }}</h2>
        <div class="tags">
          @if (user()?.worker; as w) {
            <span>
              <mat-icon aria-hidden="true">local_shipping</mat-icon>
              {{ 'delivery.vehicle_' + w.vehicleType | translate }}
              @if (w.plateNumber) {
                · <bdi>{{ w.plateNumber }}</bdi>
              }
            </span>
            <span>
              <mat-icon aria-hidden="true">{{ w.active ? 'check_circle' : 'pause_circle' }}</mat-icon>
              {{ (w.active ? 'workerHome.active' : 'workerHome.inactive') | translate }}
            </span>
          }
        </div>
      </div>
      <button type="button" class="refresh" (click)="refresh()">
        <mat-icon aria-hidden="true">refresh</mat-icon>
        {{ 'workerHome.refresh' | translate }}
      </button>
    </header>

    @if (loaded()) {
      <dl class="stats">
        @for (s of stats(); track s.label) {
          <div>
            <mat-icon aria-hidden="true">{{ s.icon }}</mat-icon>
            <dt>{{ s.label | translate }}</dt>
            <dd>{{ s.value }}</dd>
          </div>
        }
      </dl>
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
                  {{ r.det?.customer?.fullName }} · {{ r.d.city | cityName | translate }} ·
                  {{ r.det?.address?.street }} ·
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
                  {{ r.det?.customer?.fullName }} · {{ r.d.city | cityName | translate }} ·
                  {{ r.det?.address?.street }}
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

          <div class="chips">
            @if (r.d.status === 'Accepted') {
              <span class="chip ok">{{ 'delivery.availableJob' | translate }}</span>
            }
            @if (r.d.requiredSize) {
              <span class="chip">{{ 'delivery.size_' + r.d.requiredSize | translate }}</span>
            }
            @if (r.det?.address?.lat != null) {
              <a class="chip" target="_blank" rel="noopener" [href]="mapLink(r.det!.address!)">{{
                'delivery.openMap' | translate
              }}</a>
            }
          </div>
          @if (r.d.setupRequired && r.d.purpose === 'delivery') {
            <p class="chips">
              <span class="chip warn">{{ 'delivery.setupRequiredChip' | translate }}</span>
            </p>
          }

          <div class="actions">
            @switch (r.d.status) {
              @case ('Accepted') {
                <button mat-flat-button [disabled]="busyId() === r.d.id" (click)="claim(r.d)">
                  {{ 'delivery.claim' | translate }}
                </button>
              }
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

      @if (!history()) {
        @if (!visible().length) {
          <section class="how">
            <h3>{{ 'workerHome.howTitle' | translate }}</h3>
            <p>{{ 'workerHome.howHint' | translate }}</p>
            <ol>
              @for (step of steps; track step.id) {
                <li>
                  <mat-icon aria-hidden="true">{{ step.icon }}</mat-icon>
                  <span>{{ 'workerHome.step_' + step.id | translate }}</span>
                </li>
              }
            </ol>
          </section>
        }
        @if (recent().length) {
          <app-record-list title="workerHome.recent" [rows]="recent()" viewAll="/worker/history" />
        } @else {
          <a class="history-link" routerLink="/worker/history">
            {{ 'sidebar.deliveryHistory' | translate }}
          </a>
        }
      }
    }
  `,
  styleUrl: './delivery.scss',
  styles: `
    :host {
      display: grid;
      gap: 16px;
    }
    .hero {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      padding: clamp(20px, 3vw, 30px);
      border-radius: calc(var(--radius-lg) + 8px);
      color: var(--brand-white);
      background: linear-gradient(135deg, var(--brand-wine), var(--brand-rose));
    }
    .hello {
      margin: 0 0 4px;
      opacity: 0.85;
    }
    .hero h2 {
      margin: 0;
      font-size: clamp(1.6rem, 3vw, 2.2rem);
    }
    .tags {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-block-start: 12px;
    }
    .tags span,
    .refresh {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 12px;
      border: 1px solid color-mix(in srgb, var(--brand-white) 35%, transparent);
      border-radius: 999px;
      font-size: 0.85rem;
    }
    .tags mat-icon,
    .refresh mat-icon {
      width: 18px;
      height: 18px;
      font-size: 18px;
    }
    .refresh {
      min-block-size: 40px;
      background: transparent;
      color: inherit;
      font: inherit;
      cursor: pointer;
    }
    .refresh:is(:hover, :focus-visible) {
      background: color-mix(in srgb, var(--brand-white) 18%, transparent);
    }
    .stats {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 200px), 1fr));
      gap: 12px;
      margin: 0;
    }
    .stats div,
    .how {
      padding: 18px 20px;
      border: 1px solid var(--border);
      border-radius: var(--radius-lg);
      background: var(--surface);
    }
    .stats mat-icon,
    .how mat-icon {
      color: var(--accent-ink, var(--primary));
    }
    dt {
      margin-block-start: 8px;
      color: var(--muted);
      font-size: 0.85rem;
    }
    dd {
      margin: 2px 0 0;
      font-size: 1.8rem;
      font-weight: 700;
    }
    .how h3 {
      margin: 0 0 4px;
    }
    .how p {
      margin: 0 0 14px;
      color: var(--muted);
    }
    .how ol {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 170px), 1fr));
      gap: 10px;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .how li {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 12px 14px;
      border: 1px dashed var(--border);
      border-radius: var(--radius-sm);
      font-size: 0.9rem;
    }
    .history-link {
      justify-self: start;
      color: var(--accent-ink, var(--primary));
    }
  `,
})
export class WorkerJobsPage {
  private readonly auth = inject(AuthService);
  private readonly service = inject(DeliveryService);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(ToastService);
  private readonly route = inject(ActivatedRoute);

  private readonly language = inject(LanguageService);
  protected readonly user = this.auth.currentUser;
  protected readonly steps = [
    { id: 'claim', icon: 'front_hand' },
    { id: 'pickup', icon: 'inventory_2' },
    { id: 'route', icon: 'local_shipping' },
    { id: 'deliver', icon: 'task_alt' },
  ];

  private readonly data = toSignal(this.route.data, { requireSync: true });
  protected readonly history = computed(() => !!this.data()['history']);
  protected readonly loaded = signal(false);
  protected readonly busyId = signal<string | null>(null);
  private readonly rows = signal<Row[]>([]);

  protected readonly visible = computed(() =>
    this.rows().filter((r) =>
      this.history()
        ? ['Delivered', 'Cancelled'].includes(r.d.status)
        : ['Accepted', 'Assigned', 'PickedUp', 'OnTheWay'].includes(r.d.status),
    ),
  );

  private readonly done = computed(() =>
    this.rows()
      .map((r) => r.d)
      .filter((d) => d.status === 'Delivered')
      .sort((a, b) => (b.deliveredAt ?? b.createdAt).localeCompare(a.deliveredAt ?? a.createdAt)),
  );

  protected readonly stats = computed(() => {
    const jobs = this.rows().map((r) => r.d);
    const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const done = this.done();
    const week = done.filter((d) => Date.parse(d.deliveredAt ?? d.createdAt) >= weekAgo).length;
    const common = [
      { label: 'workerHome.delivered', icon: 'task_alt', value: done.length },
      { label: 'workerHome.week', icon: 'date_range', value: week },
      {
        label: 'workerHome.setups',
        icon: 'handyman',
        value: done.filter((d) => d.setupDone).length,
      },
    ];
    return this.history()
      ? common
      : [
          {
            label: 'workerHome.available',
            icon: 'notifications_active',
            value: jobs.filter((d) => d.status === 'Accepted').length,
          },
          {
            label: 'workerHome.inProgress',
            icon: 'pending_actions',
            value: jobs.filter((d) => ['Assigned', 'PickedUp', 'OnTheWay'].includes(d.status))
              .length,
          },
          ...common.slice(0, 2),
        ];
  });

  /** آخر خمس مهام سُلّمت. */
  protected readonly recent = computed<RecordRow[]>(() => {
    const day = new Intl.DateTimeFormat(this.language.locale(), { dateStyle: 'medium' });
    return this.done()
      .slice(0, 5)
      .map((d) => ({
        id: d.id,
        group: d.purpose,
        groupLabel: `delivery.purpose_${d.purpose}`,
        title: `delivery.purpose_${d.purpose}`,
        status: `delivery.status_${d.status}`,
        date: day.format(new Date(d.deliveredAt ?? d.createdAt)),
        amount: '',
        details: [
          { label: 'activity.number', value: `#${d.id}` },
          { label: 'activity.city', value: cityLabel(d.city), translate: true },
          ...(d.note ? [{ label: 'activity.note', value: d.note }] : []),
        ],
      }));
  });

  protected refresh(): void {
    this.reload();
  }

  constructor() {
    this.reload();
    // مهام جديدة وتغييرات من الشركة تظهر دون تحديث الصفحة.
    liveRefresh(() => {
      if (!this.busyId()) this.reload(true);
    });
  }

  protected claim(d: Delivery): void {
    const me = this.auth.currentUser();
    if (!me) return;
    this.run(d, this.service.claim(d.id, me), 'delivery.claimed');
  }

  protected mapLink(a: Address): string {
    return `https://www.openstreetmap.org/?mlat=${a.lat}&mlon=${a.lng}#map=17/${a.lat}/${a.lng}`;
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
        // قد تكون العملية تمّت جزئياً على الخادم: نعرض الحالة الحقيقية دون تحديث الصفحة.
        this.reload();
      },
    });
  }

  private reload(silent = false): void {
    const me = this.auth.currentUser();
    if (!me) return;
    const opts = silent ? { context: silentContext() } : {};
    forkJoin([
      this.service.forWorker(me.id, opts),
      this.history() ? of([] as Delivery[]) : this.service.available(me, opts),
    ]).subscribe(([mine, pool]) => {
      const list = [...pool, ...mine];
      this.service.details(list).subscribe((map) => {
        this.rows.set(list.map((d) => ({ d, det: map.get(d.id) })));
        this.loaded.set(true);
      });
    });
  }
}
