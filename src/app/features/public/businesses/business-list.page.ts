import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { User } from '../../../core/models';
import { CatalogService, matchesText } from '../../../core/services/catalog.service';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';

type RoleFilter = 'all' | 'Company' | 'ServiceProvider';

/** الشركات والمزوّدون المعتمدون فقط. [الدليل: /businesses + ملحق §3.1] */
@Component({
  selector: 'app-business-list-page',
  imports: [
    FormsModule,
    RouterLink,
    MatButtonToggleModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    TranslatePipe,
    EmptyStateComponent,
  ],
  template: `
    <section class="container page">
      <h1>{{ 'nav.businesses' | translate }}</h1>
      <div class="filters">
        <mat-form-field appearance="outline" subscriptSizing="dynamic" class="grow">
          <mat-icon matPrefix>search</mat-icon>
          <mat-label>{{ 'common.search' | translate }}</mat-label>
          <input matInput [ngModel]="q()" (ngModelChange)="q.set($event)" name="q" />
        </mat-form-field>
        <mat-button-toggle-group
          [value]="role()"
          (change)="role.set($event.value)"
          hideSingleSelectionIndicator
        >
          <mat-button-toggle value="all">{{ 'common.all' | translate }}</mat-button-toggle>
          <mat-button-toggle value="Company">{{ 'role.Company' | translate }}</mat-button-toggle>
          <mat-button-toggle value="ServiceProvider">{{
            'role.ServiceProvider' | translate
          }}</mat-button-toggle>
        </mat-button-toggle-group>
      </div>

      @if (loaded()) {
        <div class="grid">
          @for (b of filtered(); track b.id) {
            <a class="card" [routerLink]="['/businesses', b.id]">
              <div
                class="cover"
                [style.background-image]="
                  b.business?.coverUrl ? 'url(' + b.business!.coverUrl + ')' : null
                "
              ></div>
              <div class="body">
                <img class="logo" [src]="b.business?.logoUrl || 'images/placeholder.svg'" alt="" />
                <div>
                  <strong>{{ b.business?.name }}</strong>
                  <span class="muted"
                    >{{ 'role.' + b.role | translate }} · {{ b.business?.city }}</span
                  >
                </div>
              </div>
              @if (b.business?.description) {
                <p class="desc">{{ b.business!.description }}</p>
              }
            </a>
          } @empty {
            <app-empty-state icon="storefront" message="catalog.noResults" />
          }
        </div>
      } @else if (failed()) {
        <app-empty-state icon="cloud_off" message="errors.generic" />
      }
    </section>
  `,
  styleUrl: './businesses.scss',
})
export class BusinessListPage implements OnInit {
  private readonly catalog = inject(CatalogService);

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
          u.business?.coveredAreas,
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
