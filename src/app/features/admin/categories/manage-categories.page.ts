import { Component, computed, ElementRef, inject, OnInit, signal, viewChild } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { catchError, filter, forkJoin, of, switchMap } from 'rxjs';
import { Category } from '../../../core/models';
import {
  CategoriesApiService,
  ProductsApiService,
  ServicesApiService,
} from '../../../core/services/api';
import { matchesText } from '../../../core/services/catalog.service';
import { LanguageService } from '../../../core/services/language.service';
import { ToastService } from '../../../core/services/toast.service';
import { openConfirmDialog } from '../../../shared/components/confirm-dialog/confirm-dialog.component';
import {
  KitHeroComponent,
  KitKpi,
  KitOption,
  KitSegmentedComponent,
  KitToolbarComponent,
} from '../../../shared/admin-kit';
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
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    TranslatePipe,
    EmptyStateComponent,
    KitHeroComponent,
    KitSegmentedComponent,
    KitToolbarComponent,
  ],
  template: `
    <app-kit-hero
      [title]="'sidebar.categories' | translate"
      [subtitle]="'categoriesAdmin.subtitle' | translate"
      [kpis]="kpis()"
    />

    <app-kit-toolbar
      [searchLast]="true"
      [placeholder]="'categoriesAdmin.search' | translate"
      [q]="q()"
      (qChange)="q.set($event)"
    >
      <app-kit-segmented
        [options]="options()"
        [value]="kind()"
        (valueChange)="kind.set($any($event))"
      />
      <button type="button" class="kit-btn primary add" (click)="addNew()">
        <mat-icon>add</mat-icon>{{ 'categoriesAdmin.add' | translate }}
      </button>
    </app-kit-toolbar>

    <form class="form kit-glass" [formGroup]="form" (ngSubmit)="save()" novalidate>
      <h3>
        <mat-icon aria-hidden="true">{{ editingId() ? 'edit' : 'add_circle' }}</mat-icon>
        {{ (editingId() ? 'common.edit' : 'categoriesAdmin.quickAdd') | translate }}
      </h3>
      <div class="fields">
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>{{ 'categoriesAdmin.nameAr' | translate }}</mat-label>
          <input #nameAr matInput formControlName="nameAr" dir="rtl" />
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
          <button type="submit" class="kit-btn primary" [disabled]="form.invalid || busy()">
            {{ (editingId() ? 'common.save' : 'categoriesAdmin.add') | translate }}
          </button>
          @if (editingId()) {
            <button type="button" class="kit-btn" (click)="reset()">
              {{ 'common.cancel' | translate }}
            </button>
          }
        </div>
      </div>
    </form>

    @if (loaded()) {
      <div class="kit-grid">
        @for (c of visible(); track c.id) {
          <article class="kit-card kit-glass row">
            <span class="kit-tint soft kit-t-accent ico"
              ><mat-icon>{{ c.icon || 'category' }}</mat-icon></span
            >
            <div class="info">
              <h3>{{ c.nameAr }}</h3>
              <p class="en" dir="ltr">{{ c.nameEn }}</p>
              <span class="kit-pill">
                {{ 'categoriesAdmin.used' | translate: { n: usage().get(c.id) ?? 0 } }}
              </span>
            </div>
            <div class="btns">
              <button
                type="button"
                class="kit-more"
                (click)="edit(c)"
                [attr.aria-label]="'common.edit' | translate"
              >
                <mat-icon>edit</mat-icon>
              </button>
              <button
                type="button"
                class="kit-more del"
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
      </div>
    }
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 180px), 1fr));
      gap: var(--space-2);
      align-items: center;
      margin-bottom: var(--space-4);
    }
    .form {
      padding: 20px 22px;
      display: grid;
      gap: 14px;
    }
    .form h3 {
      display: flex;
      align-items: center;
      gap: 8px;
      margin: 0;
      font-size: 1.1rem;
    }
    .form h3 mat-icon {
      color: var(--accent);
    }
    .fields {
      display: grid;
      grid-template-columns: 1.3fr 1.3fr 1fr 1fr auto;
      gap: 12px;
      align-items: center;
    }
    .actions {
      display: flex;
      gap: 8px;
    }
    .add {
      order: 3;
    }
    @media (max-width: 1100px) {
      .fields {
        grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      }
    }
    .row {
      grid-template-columns: auto 1fr auto;
      align-items: center;
    }
    .ico {
      width: 56px;
      height: 56px;
    }
    .info {
      display: grid;
      gap: 6px;
      justify-items: start;
      min-width: 0;
    }
    .en {
      font-size: 0.9rem;
    }
    .btns {
      display: flex;
      gap: 8px;
    }
    .del:hover:not(:disabled) {
      border-color: var(--danger);
      color: var(--danger);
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

  private readonly translate = inject(TranslateService);
  private readonly language = inject(LanguageService);

  protected readonly q = signal('');
  private readonly nameAr = viewChild<ElementRef<HTMLInputElement>>('nameAr');

  protected readonly visible = computed(() =>
    this.categories()
      .filter((c) => c.appliesTo === this.kind())
      .filter((c) => matchesText(this.q(), c.nameAr, c.nameEn)),
  );

  /** زر "إضافة": يفرّغ النموذج ويضع المؤشر في أول حقل. */
  protected addNew(): void {
    this.reset();
    const input = this.nameAr()?.nativeElement;
    input?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    input?.focus({ preventScroll: true });
  }

  private count(kind: AppliesTo): number {
    return this.categories().filter((c) => c.appliesTo === kind).length;
  }

  protected readonly options = computed<KitOption[]>(() => {
    this.language.lang();
    return this.kinds.map((k) => ({
      value: k,
      label: this.translate.instant('categoriesAdmin.kind.' + k),
      badge: this.count(k),
    }));
  });

  protected readonly kpis = computed<KitKpi[]>(() => {
    this.language.lang();
    const icons: Record<AppliesTo, [string, string]> = {
      product: ['inventory_2', 'kit-t-accent'],
      service: ['design_services', 'kit-t-info'],
      venue: ['apartment', 'kit-t-success'],
      catering: ['restaurant', 'kit-t-warn'],
    };
    return this.kinds.map((k) => ({
      label: this.translate.instant('categoriesAdmin.kind.' + k),
      icon: icons[k][0],
      tone: icons[k][1],
      value: this.count(k),
    }));
  });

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
