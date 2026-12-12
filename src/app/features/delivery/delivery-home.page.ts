import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { forkJoin } from 'rxjs';
import { Delivery, User } from '../../core/models';
import { AuthService } from '../../core/services/auth.service';
import { DeliveryService } from '../../core/services/delivery.service';
import { WorkerService } from '../../core/services/worker.service';
import { LanguageService } from '../../core/services/language.service';
import { cityLabel } from '../../core/utils/delivery.utils';
import { QuickAccessComponent } from '../../shared/components/quick-access/quick-access.component';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { RecordListComponent, RecordRow } from '../../shared/components/record-list/record-list.component';
import { StatCardComponent } from '../../shared/components/stat-card/stat-card.component';

/** رئيسية شركة التوصيل: أعداد المهام والعمال، وتنبيه إن لم تحدد مناطق خدمتها. */
@Component({
  selector: 'app-delivery-home-page',
  imports: [RouterLink, MatButtonModule, TranslatePipe, StatCardComponent, RecordListComponent, QuickAccessComponent],
  template: `
    <header class="head">
      <h2>{{ 'delivery.homeTitle' | translate }}</h2>
    </header>

    <app-quick-access role="DeliveryCompany" />

    @if (!hasZones()) {
      <p class="error" role="alert">
        {{ 'delivery.noZonesWarning' | translate }}
        <a mat-button routerLink="/delivery/zones">{{ 'delivery.setZones' | translate }}</a>
      </p>
    }

    <div class="stats">
      <app-stat-card
        icon="mark_email_unread"
        [label]="'delivery.statNew' | translate"
        [value]="count().requested"
        color="var(--warning)"
      />
      <app-stat-card
        icon="local_shipping"
        [label]="'delivery.statActive' | translate"
        [value]="count().active"
        color="var(--info)"
      />
      <app-stat-card
        icon="task_alt"
        [label]="'delivery.statDelivered' | translate"
        [value]="count().delivered"
        color="var(--success)"
      />
      <app-stat-card
        icon="badge"
        [label]="'delivery.statWorkers' | translate"
        [value]="count().workers"
      />
    </div>

    <app-record-list title="activity.deliveries" [rows]="rows()" viewAll="/delivery/requests" />
  `,
  styleUrl: './delivery.scss',
})
export class DeliveryHomePage {
  private readonly auth = inject(AuthService);
  private readonly deliveries = inject(DeliveryService);
  private readonly workers = inject(WorkerService);

  private readonly language = inject(LanguageService);
  private readonly money = new MoneyPipe();

  private readonly list = signal<Delivery[]>([]);
  private readonly team = signal<User[]>([]);

  protected readonly hasZones = computed(
    () => (this.auth.currentUser()?.business?.deliveryZones?.length ?? 0) > 0,
  );
  protected readonly count = computed(() => ({
    requested: this.list().filter((d) => d.status === 'Requested').length,
    active: this.list().filter((d) =>
      ['Accepted', 'Assigned', 'PickedUp', 'OnTheWay'].includes(d.status),
    ).length,
    delivered: this.list().filter((d) => d.status === 'Delivered').length,
    workers: this.team().filter((w) => w.worker?.active).length,
  }));

  protected readonly rows = computed<RecordRow[]>(() => {
    const day = new Intl.DateTimeFormat(this.language.locale(), { dateStyle: 'medium' });
    const team = new Map(this.team().map((w) => [w.id, w.fullName]));
    return [...this.list()]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((d) => ({
        id: d.id,
        group: d.status,
        groupLabel: `delivery.status_${d.status}`,
        title: `activity.kind.${d.kind}`,
        status: `delivery.status_${d.status}`,
        date: day.format(new Date(d.createdAt)),
        amount: this.money.transform(d.fee),
        details: [
          { label: 'activity.number', value: `#${d.id}` },
          { label: 'activity.city', value: cityLabel(d.city), translate: true },
          { label: 'activity.worker', value: team.get(d.workerId ?? '') ?? '—' },
          {
            label: 'activity.setup',
            value: d.setupRequired ? 'activity.yes' : 'activity.no',
            translate: true,
          },
          ...(d.deliveredAt
            ? [{ label: 'activity.deliveredAt', value: day.format(new Date(d.deliveredAt)) }]
            : []),
          ...(d.note ? [{ label: 'activity.note', value: d.note }] : []),
        ],
      }));
  });

  constructor() {
    const id = this.auth.currentUser()?.id;
    if (!id) return;
    forkJoin([this.deliveries.forCompany(id), this.workers.forCompany(id)]).subscribe(
      ([list, team]) => {
        this.list.set(list);
        this.team.set(team);
      },
    );
  }
}
