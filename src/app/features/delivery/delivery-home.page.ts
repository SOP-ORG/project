import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { forkJoin } from 'rxjs';
import { Delivery, User } from '../../core/models';
import { AuthService } from '../../core/services/auth.service';
import { DeliveryService } from '../../core/services/delivery.service';
import { WorkerService } from '../../core/services/worker.service';
import { StatCardComponent } from '../../shared/components/stat-card/stat-card.component';

/** رئيسية شركة التوصيل: أعداد المهام والعمال، وتنبيه إن لم تحدد مناطق خدمتها. */
@Component({
  selector: 'app-delivery-home-page',
  imports: [RouterLink, MatButtonModule, TranslatePipe, StatCardComponent],
  template: `
    <header class="head">
      <h2>{{ 'delivery.homeTitle' | translate }}</h2>
    </header>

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

    <div class="actions">
      <a mat-flat-button routerLink="/delivery/requests">{{
        'sidebar.deliveryRequests' | translate
      }}</a>
      <a mat-stroked-button routerLink="/delivery/workers">{{ 'sidebar.workers' | translate }}</a>
      <a mat-stroked-button routerLink="/delivery/zones">{{ 'sidebar.zones' | translate }}</a>
    </div>
  `,
  styleUrl: './delivery.scss',
})
export class DeliveryHomePage {
  private readonly auth = inject(AuthService);
  private readonly deliveries = inject(DeliveryService);
  private readonly workers = inject(WorkerService);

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
