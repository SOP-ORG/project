import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { TranslatePipe } from '@ngx-translate/core';
import { catchError, forkJoin, map, of } from 'rxjs';
import { EventType, Package, User } from '../../../core/models';
import { CatalogService } from '../../../core/services/catalog.service';
import { PackageService } from '../../../core/services/package.service';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import {
  ItemCardComponent,
  ItemCardPrice,
} from '../../../shared/components/item-card/item-card.component';

type KindFilter = 'all' | 'Company' | 'ServiceProvider';

/** الباقات المفعّلة من الحسابات المعتمدة فقط. [الدليل: PackageListPage + ملحق §9] */
@Component({
  selector: 'app-package-list-page',
  imports: [
    MatButtonToggleModule,
    MatFormFieldModule,
    MatSelectModule,
    TranslatePipe,
    ItemCardComponent,
    EmptyStateComponent,
  ],
  template: `
    <section class="container page">
      <header class="page-head">
        <h1>{{ 'packages.title' | translate }}</h1>
        <p class="muted">{{ 'packages.subtitle' | translate }}</p>
      </header>

      <div class="filters">
        <mat-button-toggle-group
          [value]="kind()"
          (change)="kind.set($event.value)"
          [hideSingleSelectionIndicator]="true"
        >
          <mat-button-toggle value="all">{{ 'common.all' | translate }}</mat-button-toggle>
          <mat-button-toggle value="Company">{{
            'packages.equipment' | translate
          }}</mat-button-toggle>
          <mat-button-toggle value="ServiceProvider">{{
            'packages.services' | translate
          }}</mat-button-toggle>
        </mat-button-toggle-group>
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>{{ 'packages.eventType' | translate }}</mat-label>
          <mat-select [value]="eventType()" (selectionChange)="eventType.set($event.value)">
            <mat-option value="">{{ 'common.all' | translate }}</mat-option>
            @for (t of eventTypes; track t) {
              <mat-option [value]="t">{{ 'eventType.' + t | translate }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
      </div>

      @if (data(); as d) {
        <div class="results-bar">
          <p class="result-count">
            {{ 'catalog.resultCount' | translate: { n: visible().length } }}
          </p>
        </div>
        <div class="grid">
          @for (p of visible(); track p.id) {
            <app-item-card
              [link]="['/packages', p.id]"
              [title]="p.name"
              [subtitle]="ownerName(d.owners, p.ownerId)"
              [image]="p.images[0]"
              [prices]="pricesOf(p)"
              [badge]="'eventType.' + p.eventType"
            />
          } @empty {
            <app-empty-state icon="redeem" message="packages.none" />
          }
        </div>
      }
    </section>
  `,
  styleUrl: '../catalog/catalog.scss',
})
export class PackageListPage {
  private readonly packages = inject(PackageService);
  private readonly catalog = inject(CatalogService);

  protected readonly eventTypes: EventType[] = [
    'Wedding',
    'Conference',
    'Exhibition',
    'Birthday',
    'Graduation',
    'Other',
  ];
  protected readonly kind = signal<KindFilter>('all');
  protected readonly eventType = signal<string>('');

  protected readonly data = toSignal(
    forkJoin({ list: this.packages.active(), owners: this.catalog.approvedOwners() }).pipe(
      // الباقة تظهر فقط إن كان مالكها معتمداً.
      map(({ list, owners }) => ({ list: list.filter((p) => owners.has(p.ownerId)), owners })),
      catchError(() => of({ list: [] as Package[], owners: new Map<string, User>() })),
    ),
  );

  protected readonly visible = computed(() =>
    (this.data()?.list ?? []).filter(
      (p) =>
        (this.kind() === 'all' || p.ownerRole === this.kind()) &&
        (!this.eventType() || p.eventType === this.eventType()),
    ),
  );

  protected ownerName(owners: Map<string, User>, id: string): string {
    const owner = owners.get(id);
    return owner?.business?.name ?? owner?.fullName ?? '';
  }

  protected pricesOf(p: Package): ItemCardPrice[] {
    return [{ amount: p.price, unit: p.offerType === 'rent' ? 'price.perDay' : undefined }];
  }
}
