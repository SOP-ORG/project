import { Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { LanguageService } from '../../../core/services/language.service';
import { matchesText } from '../../../core/services/catalog.service';
import { ownerOf, businessNames, StatsService } from '../../../core/services/stats.service';
import { localDayOf } from '../../../core/utils/date.utils';
import {
  effectiveStatus,
  netAmount,
  StatusBucket,
  statusBucket,
} from '../../../core/utils/stats.utils';
import {
  KitHeroComponent,
  KitKpi,
  KitOption,
  KitPagerComponent,
  KitSegmentedComponent,
  KitToolbarComponent,
} from '../../../shared/admin-kit';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';

export type AdminRequestsKind = 'orders' | 'bookings';
type BucketFilter = StatusBucket | 'all';

interface Row {
  id: string;
  kind: string;
  kindLabel: string;
  customer: string;
  owner: string;
  statusLabel: string;
  bucket: StatusBucket;
  total: number;
  date: string;
}

const PAGE = 8;
const BUCKETS: BucketFilter[] = [
  'all',
  'pending',
  'active',
  'completed',
  'rejected',
  'expired',
  'cancelled',
];
const BUCKET_TONE: Record<StatusBucket, string> = {
  pending: 'kit-t-warn',
  active: 'kit-t-info',
  completed: 'kit-t-success',
  rejected: 'kit-t-danger',
  expired: 'kit-t-ink',
  cancelled: 'kit-t-ink',
};
/**
 * الطلبات والتأجيرات، أو الحجوزات، للأدمن (قراءة فقط): أرقام، تبديل بالحالة، بحث، وجدول مرقّم.
 * صفحة واحدة تقرأ النوع من data.kind في المسار. [الدليل: صفحات الأدمن 54–58]
 */
@Component({
  selector: 'app-admin-requests-page',
  imports: [
    TranslatePipe,
    MoneyPipe,
    EmptyStateComponent,
    KitHeroComponent,
    KitToolbarComponent,
    KitSegmentedComponent,
    KitPagerComponent,
  ],
  template: `
    <app-kit-hero
      [title]="'sidebar.' + kind() | translate"
      [subtitle]="'adminLists.subtitle.' + kind() | translate"
      [kpis]="kpis()"
    />

    <div class="bar">
      <app-kit-segmented
        [options]="options()"
        [value]="bucket()"
        (valueChange)="setBucket($event)"
      />
    </div>
    <app-kit-toolbar
      [placeholder]="'adminRequests.search' | translate"
      [q]="q()"
      (qChange)="setQuery($event)"
    />

    @if (loaded()) {
      <section
        class="kit-table kit-glass"
        role="table"
        style="--cols: 0.8fr 1.2fr 1.6fr 1.6fr 1.4fr 1.1fr 1.1fr"
      >
        <div class="kit-row head" role="row">
          <span role="columnheader">#</span>
          <span role="columnheader">{{ 'reports.colKind' | translate }}</span>
          <span role="columnheader">{{ 'adminLists.customer' | translate }}</span>
          <span role="columnheader">{{ 'reports.colBusiness' | translate }}</span>
          <span role="columnheader">{{ 'reports.colStatus' | translate }}</span>
          <span role="columnheader">{{ 'reports.colTotal' | translate }}</span>
          <span role="columnheader">{{ 'reports.colDate' | translate }}</span>
        </div>

        @for (r of visible(); track r.id + r.kind) {
          <div class="kit-row" role="row">
            <span class="kit-cell id" role="cell">{{ shortId(r.id) }}</span>
            <span class="kit-cell" role="cell">
              <span class="kit-pill">{{ r.kindLabel }}</span>
            </span>
            <span class="kit-cell" role="cell">
              <span class="kit-avatar kit-tint kit-t-info mini">{{ initials(r.customer) }}</span>
              {{ r.customer }}
            </span>
            <span class="kit-cell" role="cell">{{ r.owner }}</span>
            <span class="kit-cell" role="cell">
              <span class="kit-pill tone" [class]="tone(r.bucket)">
                <span class="dot"></span>{{ r.statusLabel }}
              </span>
            </span>
            <span class="kit-cell total" role="cell">{{ r.total | money }}</span>
            <span class="kit-cell" role="cell"><bdi dir="ltr">{{ r.date }}</bdi></span>
          </div>
        } @empty {
          <app-empty-state icon="receipt_long" />
        }
      </section>

      <app-kit-pager [total]="filtered().length" [pageSize]="pageSize" [(page)]="current" />
    } @else if (failed()) {
      <app-empty-state icon="cloud_off" message="errors.generic" />
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: 18px;
    }
    .id {
      color: var(--muted);
      font-variant-numeric: tabular-nums;
    }
    .mini {
      width: 32px;
      height: 32px;
      border-radius: 50%;
      font-size: 0.75rem;
    }
    .total {
      font-weight: 700;
      font-variant-numeric: tabular-nums;
    }
    .dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: var(--c);
    }
  `,
})
export class AdminRequestsPage implements OnInit {
  private readonly stats = inject(StatsService);
  private readonly translate = inject(TranslateService);
  private readonly language = inject(LanguageService);

  /** من data.kind في المسار. */
  readonly kind = input.required<AdminRequestsKind>();

  protected readonly pageSize = PAGE;
  private readonly rows = signal<Row[]>([]);
  protected readonly loaded = signal(false);
  protected readonly failed = signal(false);

  protected readonly bucket = signal<BucketFilter>('all');
  protected readonly q = signal('');
  protected readonly current = signal(1);

  protected readonly filtered = computed(() =>
    this.rows()
      .filter((r) => this.bucket() === 'all' || r.bucket === this.bucket())
      .filter((r) => matchesText(this.q(), r.id, r.customer, r.owner, r.kindLabel, r.statusLabel)),
  );

  protected readonly visible = computed(() => {
    const start = (this.current() - 1) * PAGE;
    return this.filtered().slice(start, start + PAGE);
  });

  protected readonly options = computed<KitOption[]>(() => {
    this.language.lang();
    return BUCKETS.map((b) => ({
      value: b,
      label: this.translate.instant(b === 'all' ? 'common.all' : 'reports.bucket.' + b),
      badge: b === 'all' ? null : this.rows().filter((r) => r.bucket === b).length,
    }));
  });

  protected readonly kpis = computed<KitKpi[]>(() => {
    this.language.lang();
    const t = (k: string) => this.translate.instant(k);
    const all = this.rows();
    const count = (b: StatusBucket) => all.filter((r) => r.bucket === b).length;
    return [
      {
        label: t('adminLists.kpiTotal'),
        icon: 'receipt_long',
        tone: 'kit-t-accent',
        value: all.length,
      },
      {
        label: t('reports.bucket.pending'),
        icon: 'hourglass_top',
        tone: 'kit-t-warn',
        value: count('pending'),
      },
      {
        label: t('reports.bucket.active'),
        icon: 'sync',
        tone: 'kit-t-info',
        value: count('active'),
      },
      {
        label: t('reports.bucket.completed'),
        icon: 'check_circle',
        tone: 'kit-t-success',
        value: count('completed'),
      },
    ];
  });

  ngOnInit(): void {
    const kind = this.kind();
    this.stats.platformData().subscribe({
      next: ({ users, requests }) => {
        const owners = businessNames(users);
        const people = new Map(users.map((u) => [u.id, u.fullName]));
        this.rows.set(
          requests
            .filter((x) => (kind === 'bookings' ? x.kind === 'booking' : x.kind !== 'booking'))
            .map((x): Row => {
              const status = effectiveStatus(x.r);
              const ownerId = ownerOf(x);
              return {
                id: x.r.id,
                kind: x.kind,
                kindLabel: this.translate.instant(`events.kind.${x.kind}`),
                customer: people.get(x.r.customerId) ?? x.r.customerId,
                owner: owners.get(ownerId) ?? ownerId,
                statusLabel: this.translate.instant(`status.${status}`),
                bucket: statusBucket(status),
                total: netAmount(x),
                date: localDayOf(x.r.createdAt),
              };
            })
            .sort((a, b) => b.date.localeCompare(a.date)),
        );
        this.loaded.set(true);
      },
      error: () => this.failed.set(true),
    });
  }

  protected setBucket(b: string): void {
    this.bucket.set(b as BucketFilter);
    this.current.set(1);
  }

  protected setQuery(value: string): void {
    this.q.set(value);
    this.current.set(1);
  }

  protected tone(b: StatusBucket): string {
    return BUCKET_TONE[b];
  }

  protected shortId(id: string): string {
    return '#' + id.slice(-4);
  }

  protected initials(name: string): string {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    return (parts.length > 1 ? parts[0][0] + parts[1][0] : name.trim().slice(0, 2)).toUpperCase();
  }
}
