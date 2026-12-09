import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { TranslatePipe } from '@ngx-translate/core';
import { catchError, filter, forkJoin, of, switchMap } from 'rxjs';
import { Category } from '../../../core/models';
import {
  CategoriesApiService,
  ProductsApiService,
  ServicesApiService,
} from '../../../core/services/api';
import { ToastService } from '../../../core/services/toast.service';
import { openConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';

type AppliesTo = Category['appliesTo'];
const KINDS: AppliesTo[] = ['product', 'service', 'venue', 'catering'];
const name = () =>
  new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.pattern(/\S/), Validators.maxLength(60)],
  });

/**
 * التصنيفات: إضافة وتعديل وحذف. لا يُحذف تصنيف مستخدَم في منتجات أو خدمات
 * (حتى لا تبقى عناصر بلا تصنيف). [الدليل: ManageCategoriesPage]
 */
@Component({
  selector: 'app-manage-categories-page',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatButtonToggleModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    TranslatePipe,
    EmptyStateComponent,
  ],
  template: `
    <header class="head">
      <h2>{{ 'sidebar.categories' | translate }}</h2>
      <mat-button-toggle-group [value]="kind()" (change)="kind.set($event.value)">
        @for (k of kinds; track k) {
          <mat-button-toggle [value]="k">{{
            'categoriesAdmin.kind.' + k | translate
          }}</mat-button-toggle>
        }
      </mat-button-toggle-group>
    </header>

    <form class="card form" [formGroup]="form" (ngSubmit)="save()" novalidate>
      <mat-form-field appearance="outline" subscriptSizing="dynamic">
        <mat-label>{{ 'categoriesAdmin.nameAr' | translate }}</mat-label>
        <input matInput formControlName="nameAr" dir="rtl" />
      </mat-form-field>
      <mat-form-field appearance="outline" subscriptSizing="dynamic">
        <mat-label>{{ 'categoriesAdmin.nameEn' | translate }}</mat-label>
        <input matInput formControlName="nameEn" dir="ltr" />
      </mat-form-field>
      <mat-form-field appearance="outline" subscriptSizing="dynamic">
        <mat-label>{{ 'categoriesAdmin.appliesTo' | translate }}</mat-label>
        <mat-select formControlName="appliesTo">
          @for (k of kinds; track k) {
            <mat-option [value]="k">{{ 'categoriesAdmin.kind.' + k | translate }}</mat-option>
          }
        </mat-select>
      </mat-form-field>
      <mat-form-field appearance="outline" subscriptSizing="dynamic">
        <mat-label>{{ 'categoriesAdmin.icon' | translate }}</mat-label>
        <input matInput formControlName="icon" dir="ltr" placeholder="chair" />
        <mat-icon matSuffix>{{ form.controls.icon.value || 'category' }}</mat-icon>
      </mat-form-field>
      <div class="actions">
        <button mat-flat-button type="submit" [disabled]="form.invalid || busy()">
          {{ (editingId() ? 'common.save' : 'categoriesAdmin.add') | translate }}
        </button>
        @if (editingId()) {
          <button mat-button type="button" (click)="reset()">
            {{ 'common.cancel' | translate }}
          </button>
        }
      </div>
    </form>

    @if (loaded()) {
      @for (c of visible(); track c.id) {
        <article class="card">
          <mat-icon class="icon">{{ c.icon || 'category' }}</mat-icon>
          <div class="info">
            <h3>{{ c.nameAr }} / {{ c.nameEn }}</h3>
            <p class="muted small">
              {{ 'categoriesAdmin.used' | translate: { n: usage().get(c.id) ?? 0 } }}
            </p>
          </div>
          <div class="side actions">
            <button mat-icon-button (click)="edit(c)" [attr.aria-label]="'common.edit' | translate">
              <mat-icon>edit</mat-icon>
            </button>
            <button
              mat-icon-button
              (click)="remove(c)"
              [disabled]="busy() || (usage().get(c.id) ?? 0) > 0"
              [attr.aria-label]="'common.remove' | translate"
            >
              <mat-icon>delete</mat-icon>
            </button>
          </div>
        </article>
      } @empty {
        <app-empty-state icon="category" />
      }
    }
  `,
  styleUrl: '../../owner/owner-list.scss',
  styles: `
    .form {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 180px), 1fr));
      gap: var(--space-2);
      align-items: center;
      margin-bottom: var(--space-4);
    }
    .icon {
      color: var(--primary);
    }
  `,
})
export class ManageCategoriesPage implements OnInit {
  private readonly categoriesApi = inject(CategoriesApiService);
  private readonly productsApi = inject(ProductsApiService);
  private readonly servicesApi = inject(ServicesApiService);
  private readonly dialog = inject(MatDialog);
  private readonly toast = inject(ToastService);

  protected readonly kinds = KINDS;
  protected readonly kind = signal<AppliesTo>('product');
  protected readonly categories = signal<Category[]>([]);
  /** عدد العناصر في كل تصنيف. */
  protected readonly usage = signal(new Map<string, number>());
  protected readonly loaded = signal(false);
  protected readonly busy = signal(false);
  protected readonly editingId = signal<string | null>(null);

  protected readonly visible = computed(() =>
    this.categories().filter((c) => c.appliesTo === this.kind()),
  );

  protected readonly form = new FormGroup({
    nameAr: name(),
    nameEn: name(),
    appliesTo: new FormControl<AppliesTo>('product', { nonNullable: true }),
    icon: new FormControl('', {
      nonNullable: true,
      validators: [Validators.pattern(/^[a-z_0-9]*$/)],
    }),
  });

  ngOnInit(): void {
    forkJoin({
      categories: this.categoriesApi.getAll(),
      products: this.productsApi.getAll().pipe(catchError(() => of([]))),
      services: this.servicesApi.getAll().pipe(catchError(() => of([]))),
    }).subscribe(({ categories, products, services }) => {
      const usage = new Map<string, number>();
      for (const x of [...products, ...services]) {
        usage.set(x.categoryId, (usage.get(x.categoryId) ?? 0) + 1);
      }
      this.usage.set(usage);
      this.categories.set(categories);
      this.loaded.set(true);
    });
  }

  protected edit(c: Category): void {
    this.editingId.set(c.id);
    this.form.reset({
      nameAr: c.nameAr,
      nameEn: c.nameEn,
      appliesTo: c.appliesTo,
      icon: c.icon ?? '',
    });
  }

  protected reset(): void {
    this.editingId.set(null);
    this.form.reset({ nameAr: '', nameEn: '', appliesTo: this.kind(), icon: '' });
  }

  protected save(): void {
    if (this.form.invalid) return;
    const v = this.form.getRawValue();
    const data = {
      nameAr: v.nameAr.trim(),
      nameEn: v.nameEn.trim(),
      appliesTo: v.appliesTo,
      // نص فارغ (لا undefined) حتى يمسح الأيقونة القديمة عند الدمج في patch
      icon: v.icon.trim(),
    };
    const id = this.editingId();
    this.busy.set(true);
    const save$ = id ? this.categoriesApi.patch(id, data) : this.categoriesApi.create(data);
    save$.subscribe({
      next: (saved) => {
        this.categories.update((list) =>
          id ? list.map((c) => (c.id === saved.id ? saved : c)) : [...list, saved],
        );
        this.kind.set(saved.appliesTo);
        this.busy.set(false);
        this.reset();
        this.toast.success('me.saved');
      },
      error: () => {
        this.busy.set(false);
        this.toast.error('errors.generic');
      },
    });
  }

  protected remove(c: Category): void {
    openConfirmDialog(this.dialog, {
      title: 'categoriesAdmin.deleteTitle',
      message: 'categoriesAdmin.deleteMsg',
      params: { name: c.nameAr },
      confirmText: 'common.remove',
      danger: true,
    })
      .pipe(
        filter(Boolean),
        switchMap(() => {
          this.busy.set(true);
          return this.categoriesApi.delete(c.id);
        }),
      )
      .subscribe({
        next: () => {
          this.categories.update((list) => list.filter((x) => x.id !== c.id));
          this.busy.set(false);
          this.toast.success('moderation.deleted');
        },
        error: () => {
          this.busy.set(false);
          this.toast.error('errors.generic');
        },
      });
  }
}
