import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatSelectModule } from '@angular/material/select';
import { TranslatePipe } from '@ngx-translate/core';
import { MarketCardComponent } from '../../../shared/components/market-card/market-card.component';
import { catchError, forkJoin, map, of } from 'rxjs';
import { EventType, Package, User } from '../../../core/models';
import { CatalogService } from '../../../core/services/catalog.service';
import { PackageService } from '../../../core/services/package.service';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { ItemCardPrice } from '../../../shared/components/item-card/item-card.component';

type KindFilter = 'all' | 'Company' | 'ServiceProvider';

/** الباقات المفعّلة من الحسابات المعتمدة فقط. [الدليل: PackageListPage + ملحق §9] */
@Component({
  selector: 'app-package-list-page',
  imports: [
    MatButtonToggleModule,
    MatSelectModule,
    TranslatePipe,
    MarketCardComponent,
    EmptyStateComponent,
  ],
  templateUrl: './package-list.page.html',
  styleUrl: '../market-list.scss',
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
