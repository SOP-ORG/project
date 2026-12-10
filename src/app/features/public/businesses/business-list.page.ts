import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { areaLabel } from '../../../core/utils/governorates';
import { MarketCardComponent } from '../../../shared/components/market-card/market-card.component';
import { User } from '../../../core/models';
import { CatalogService, matchesText } from '../../../core/services/catalog.service';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';

type RoleFilter = 'all' | 'Company' | 'ServiceProvider';

/** الشركات والمزوّدون المعتمدون فقط. [الدليل: /businesses + ملحق §3.1] */
@Component({
  selector: 'app-business-list-page',
  imports: [
    FormsModule,
    MatButtonToggleModule,
    TranslatePipe,
    MarketCardComponent,
    EmptyStateComponent,
  ],
  templateUrl: './business-list.page.html',
  styleUrl: '../market-list.scss',
})
export class BusinessListPage implements OnInit {
  private readonly catalog = inject(CatalogService);
  private readonly i18n = inject(TranslateService);

  protected readonly q = signal('');
  protected readonly role = signal<RoleFilter>('all');
  private readonly all = signal<User[]>([]);
  protected readonly loaded = signal(false);
  protected readonly failed = signal(false);

  protected readonly filtered = computed(() =>
    this.all()
      .filter((u) => this.role() === 'all' || u.role === this.role())
      .filter((u) =>
        matchesText(
          this.q(),
          u.business?.name,
          u.business?.description,
          u.business?.city,
          u.business?.coveredAreas?.map((a) => this.i18n.instant(areaLabel(a)) as string),
        ),
      ),
  );

  ngOnInit(): void {
    this.catalog.approvedOwners().subscribe({
      next: (owners) => {
        this.all.set(
          [...owners.values()]
            .filter((u) => u.business?.name)
            .sort((a, b) => a.business!.name.localeCompare(b.business!.name)),
        );
        this.loaded.set(true);
      },
      error: () => this.failed.set(true),
    });
  }
}
