import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatSelectModule } from '@angular/material/select';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { switchMap } from 'rxjs';
import { Category, EventRequirement } from '../../../core/models';
import { CategoriesApiService } from '../../../core/services/api';
import {
  EventPlanningService,
  newLocalId,
  splitRequirement,
  titleKey,
} from '../../../core/services/event-planning.service';
import { ToastService } from '../../../core/services/toast.service';
import { flowErrorKey } from '../../../core/utils/request.utils';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { CategoryNamePipe } from '../../../shared/pipes/category-name.pipe';
import { EventContext } from '../event-context';
import { openLinkDialog } from './link-request-dialog.component';

/** احتياجات الفعالية وربطها بالطلبات. [الدليل: EventRequirementsTab + ملحق §11.2] */
@Component({
  selector: 'app-event-requirements-tab',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatMenuModule,
    MatSelectModule,
    MatTooltipModule,
    TranslatePipe,
    CategoryNamePipe,
    EmptyStateComponent,
  ],
  template: `
    @if (ctx.event(); as e) {
      @if (ctx.can('edit')) {
        <a mat-stroked-button routerLink="/ai/designer" [queryParams]="{ event: e.id }"
          ><mat-icon>auto_awesome</mat-icon>{{ 'ai.requirementsDraft.suggest' | translate }}</a
        >
      }
      <div class="summary">
        <span>{{
          'events.reqDone' | translate: { done: counts().done, total: e.requirements.length }
        }}</span>
        <span class="muted">{{ 'events.reqLinked' | translate: { n: counts().linked } }}</span>
      </div>

      @for (q of e.requirements; track q.id) {
        <article class="row" [attr.data-status]="q.status">
          <span class="chip">{{ 'events.reqStatus.' + q.status | translate }}</span>
          <div class="info">
            <h3>
              {{ q.title }} <span class="muted">× {{ q.quantity }}</span>
            </h3>
            <p class="muted small">
              {{ categoryOf(q.categoryId) | categoryName }}
              @if (q.linkedId) {
                · {{ 'events.kind.' + q.linkedType | translate }}:
                {{ ctx.titleOf(q.linkedType, q.linkedId) || '#' + q.linkedId }}
              }
            </p>
            @if (q.item && !q.linkedId) {
              <p class="small suggested">
                <mat-icon aria-hidden="true">auto_awesome</mat-icon>
                {{ 'events.suggestedItem' | translate }}
                <a [routerLink]="itemLink(q.item)">{{ q.item.name }}</a>
              </p>
            }
          </div>
          <div class="actions">
            @if (!q.linkedId) {
              <a mat-button [routerLink]="browseLink(q)" [queryParams]="{ category: q.categoryId }">
                <mat-icon>search</mat-icon>{{ 'events.browse' | translate }}
              </a>
              @if (ctx.can('link')) {
                <button mat-stroked-button (click)="link(q)" [disabled]="ctx.busy()">
                  <mat-icon>link</mat-icon>{{ 'events.link' | translate }}
                </button>
              }
            }
            @if (ctx.can('edit')) {
              <button
                mat-icon-button
                [matMenuTriggerFor]="menu"
                [attr.aria-label]="'events.more' | translate"
              >
                <mat-icon>more_vert</mat-icon>
              </button>
              <mat-menu #menu="matMenu">
                @if (q.linkedId && ctx.can('link')) {
                  <button mat-menu-item (click)="unlink(q)">
                    <mat-icon>link_off</mat-icon>{{ 'events.unlink' | translate }}
                  </button>
                }
                @if (!q.linkedId && q.quantity > 1) {
                  <button mat-menu-item (click)="startSplit(q)">
                    <mat-icon>call_split</mat-icon>{{ 'events.split' | translate }}
                  </button>
                }
                @if (!q.linkedId) {
                  <button mat-menu-item class="danger" (click)="remove(q)">
                    <mat-icon>delete</mat-icon>{{ 'listing.delete' | translate }}
                  </button>
                }
              </mat-menu>
            }
          </div>
          @if (splitting() === q.id) {
            <div class="split">
              <mat-form-field appearance="outline" subscriptSizing="dynamic">
                <mat-label>{{
                  'events.splitFirst' | translate: { max: q.quantity - 1 }
                }}</mat-label>
                <input
                  matInput
                  type="number"
                  min="1"
                  [max]="q.quantity - 1"
                  step="1"
                  [formControl]="splitQty"
                />
              </mat-form-field>
              <button
                mat-flat-button
                (click)="split(q)"
                [disabled]="splitQty.invalid || ctx.busy()"
              >
                {{ 'events.split' | translate }}
              </button>
              <button mat-button (click)="splitting.set(null)">
                {{ 'common.cancel' | translate }}
              </button>
            </div>
          }
        </article>
      } @empty {
        <app-empty-state icon="checklist" message="events.noRequirements" />
      }

      @if (ctx.can('edit')) {
        <form class="add" [formGroup]="form" (ngSubmit)="add()" novalidate>
          <h3>{{ 'events.addRequirement' | translate }}</h3>
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>{{ 'events.reqTitle' | translate }}</mat-label>
            <input matInput formControlName="title" maxlength="100" />
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>{{ 'listing.category' | translate }}</mat-label>
            <mat-select formControlName="categoryId">
              @for (c of categories(); track c.id) {
                <mat-option [value]="c.id">{{ c | categoryName }}</mat-option>
              }
            </mat-select>
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="qty">
            <mat-label>{{ 'catalog.quantity' | translate }}</mat-label>
            <input matInput type="number" min="1" step="1" formControlName="quantity" />
          </mat-form-field>
          <button mat-flat-button type="submit" [disabled]="form.invalid || ctx.busy()">
            <mat-icon>add</mat-icon>{{ 'events.add' | translate }}
          </button>
        </form>
      } @else if (ctx.role() === 'Editor') {
        <p class="muted small">{{ 'events.editorLinkHint' | translate }}</p>
      }
    }
  `,
  styleUrl: './tabs.scss',
})
export class RequirementsTab implements OnInit {
  protected readonly ctx = inject(EventContext);
  private readonly planning = inject(EventPlanningService);
  private readonly categoriesApi = inject(CategoriesApiService);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(ToastService);

  protected readonly categories = signal<Category[]>([]);
  /** الاحتياج الذي يُقسَّم الآن، وكمية الجزء الأول. */
  protected readonly splitting = signal<string | null>(null);
  protected readonly splitQty = new FormControl(1, { nonNullable: true });

  protected readonly counts = computed(() => {
    const list = this.ctx.event()?.requirements ?? [];
    return {
      done: list.filter((q) => q.status === 'Done').length,
      linked: list.filter((q) => q.status === 'Linked').length,
    };
  });

  protected readonly form = new FormGroup({
    title: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.pattern(/\S/)],
    }),
    categoryId: new FormControl('', { nonNullable: true, validators: Validators.required }),
    quantity: new FormControl(1, {
      nonNullable: true,
      validators: [Validators.required, Validators.min(1), Validators.pattern(/^\d+$/)],
    }),
  });

  ngOnInit(): void {
    this.categoriesApi.getAll().subscribe((list) => this.categories.set(list));
  }

  protected categoryOf(id: string): Category | undefined {
    return this.categories().find((c) => c.id === id);
  }

  /** صفحة العنصر الحقيقي الذي اقترحه الذكاء الاصطناعي. */
  protected itemLink(item: NonNullable<EventRequirement['item']>): string {
    const root = { product: '/products', service: '/services', venue: '/venues', catering: '/catering' }[
      item.type
    ];
    return `${root}/${item.id}`;
  }

  /** صفحة التصفح المناسبة لتصنيف الاحتياج. */
  protected browseLink(q: EventRequirement): string {
    const applies = this.categoryOf(q.categoryId)?.appliesTo ?? 'product';
    return { product: '/products', service: '/services', venue: '/venues', catering: '/catering' }[
      applies
    ];
  }

  protected add(): void {
    if (this.form.invalid) return;
    const v = this.form.getRawValue();
    const item: EventRequirement = {
      id: newLocalId('q'),
      title: v.title.trim(),
      categoryId: v.categoryId,
      quantity: Number(v.quantity),
      status: 'Needed',
    };
    this.ctx
      .save('edit', (current) => ({ requirements: [...current.requirements, item] }))
      .subscribe(() => this.form.reset({ title: '', categoryId: v.categoryId, quantity: 1 }));
  }

  protected remove(q: EventRequirement): void {
    this.ctx
      .save('edit', (current) => ({
        requirements: current.requirements.filter((x) => x.id !== q.id),
      }))
      .subscribe();
  }

  protected startSplit(q: EventRequirement): void {
    this.splitting.set(q.id);
    this.splitQty.setValidators([
      Validators.required,
      Validators.min(1),
      Validators.max(q.quantity - 1),
      Validators.pattern(/^\d+$/),
    ]);
    this.splitQty.setValue(Math.floor(q.quantity / 2));
  }

  protected split(q: EventRequirement): void {
    if (this.splitQty.invalid) return;
    const qty = Number(this.splitQty.value);
    this.ctx
      .save('edit', (current) => ({
        requirements: splitRequirement(current.requirements, q.id, qty, newLocalId('q')),
      }))
      .subscribe(() => this.splitting.set(null));
  }

  protected link(q: EventRequirement): void {
    const e = this.ctx.event();
    const user = this.ctx.user;
    if (!e || !user) return;
    this.planning
      .linkCandidates(e)
      .pipe(
        switchMap((list) =>
          this.planning.titlesOf(list).pipe(
            switchMap((titles) =>
              openLinkDialog(this.dialog, {
                title: q.title,
                candidates: list.map((req) => ({
                  req,
                  label: titles.get(titleKey(req.kind, req.r.id)) ?? '#' + req.r.id,
                })),
              }),
            ),
          ),
        ),
      )
      .subscribe({
        next: (picked) => {
          if (!picked) return;
          // بعد الربط يظهر الطلب في الميزانية والتقرير.
          this.ctx.run(
            this.planning.link(e, user, q.id, picked.kind, picked.r.id),
            'events.linked',
            () => this.ctx.reloadRequests(),
          );
        },
        error: (err: unknown) => this.toast.error(flowErrorKey(err)),
      });
  }

  protected unlink(q: EventRequirement): void {
    const e = this.ctx.event();
    const user = this.ctx.user;
    if (e && user) this.ctx.run(this.planning.unlink(e, user, q.id));
  }
}
