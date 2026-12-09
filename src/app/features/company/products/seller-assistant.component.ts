import { Component, computed, DestroyRef, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { TranslatePipe } from '@ngx-translate/core';
import { catchError, of, Subscription } from 'rxjs';
import { Category } from '../../../core/models';
import { aiErrorKey, stripDataUrl } from '../../../core/services/ai.service';
import { loadAndDownscale } from '../../ai/image-load';
import { AiFeaturesService } from '../../../core/services/ai-features.service';
import { ProductsApiService } from '../../../core/services/api';
import { silentContext } from '../../../core/http/http-context';
import { PriceHint, priceHint, SellerDraft } from '../../../core/utils/ai-seller.utils';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';

/**
 * مساعد البائع (الميزة 5): من اسم المنتج وملاحظات قصيرة يقترح وصفاً وكلمات مفتاحية
 * وتصنيفاً ومواصفات، ونطاق سعر محسوباً من منتجات حقيقية في التصنيف نفسه.
 * لا يكتب في النموذج إلا عند الضغط على «تطبيق».
 */
@Component({
  selector: 'app-seller-assistant',
  imports: [
    FormsModule,
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule,
    TranslatePipe,
    MoneyPipe,
  ],
  template: `
    <section class="assist">
      <header>
        <mat-icon>auto_awesome</mat-icon>
        <strong>{{ 'ai.seller.title' | translate }}</strong>
      </header>
      <p class="muted">{{ 'ai.seller.intro' | translate }}</p>
      <label class="actions">
        {{ 'ai.seller.photo' | translate }}
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          [disabled]="busy()"
          (change)="pickPhoto($event)"
        />
      </label>
      @if (photo(); as src) {
        <div class="actions">
          <img
            [src]="src"
            [alt]="'ai.seller.photo' | translate"
            width="96"
            height="72"
            style="object-fit:contain"
          /><button
            mat-button
            type="button"
            (click)="photo.set(null); draft.set(null)"
            [disabled]="busy()"
          >
            {{ 'common.remove' | translate }}
          </button>
        </div>
      }
      <textarea
        rows="2"
        [(ngModel)]="notes"
        name="sellerNotes"
        [ngModelOptions]="{ standalone: true }"
        [placeholder]="'ai.seller.notesPlaceholder' | translate"
        maxlength="500"
      ></textarea>
      <div class="actions">
        @if (busy()) {
          <mat-spinner diameter="18" />
          <span class="muted">{{ 'ai.thinking' | translate }}</span>
          <button mat-button type="button" (click)="cancel()">{{ 'ai.cancel' | translate }}</button>
        } @else {
          <button
            mat-stroked-button
            type="button"
            [disabled]="!name().trim() && !photo()"
            (click)="suggest()"
          >
            <mat-icon>auto_awesome</mat-icon>
            {{ 'ai.seller.suggest' | translate }}
          </button>
          @if (!name().trim() && !photo()) {
            <span class="muted">{{ 'ai.seller.needName' | translate }}</span>
          }
        }
      </div>

      @if (error()) {
        <p class="error">{{ error()! | translate }}</p>
      }

      @if (draft(); as d) {
        <div class="draft">
          @if (d.name) {
            <strong>{{ d.name }}</strong>
          }
          <p>{{ d.description }}</p>
          @if (categoryName(); as c) {
            <p>
              <strong>{{ 'listing.category' | translate }}:</strong> {{ c }}
            </p>
          }
          @if (d.keywords.length) {
            <p>
              <strong>{{ 'listing.keywords' | translate }}:</strong> {{ d.keywords.join('، ') }}
            </p>
          }
          @if (d.specifications.length) {
            <ul>
              @for (s of d.specifications; track $index) {
                <li>{{ s.key }}: {{ s.value }}</li>
              }
            </ul>
          }
          <button mat-flat-button type="button" (click)="applyDraft(d)">
            {{ 'ai.seller.apply' | translate }}
          </button>
        </div>
      }

      @if (hint(); as h) {
        <div class="hint">
          <strong>{{ 'ai.seller.priceTitle' | translate: { n: h.basedOn } }}</strong>
          @if (h.sale; as s) {
            <span
              >{{ 'ai.seller.sale' | translate }}: {{ s.low | money }} – {{ s.high | money }} ({{
                'ai.seller.median' | translate
              }}
              {{ s.median | money }})</span
            >
          }
          @if (h.daily; as s) {
            <span
              >{{ 'ai.seller.daily' | translate }}: {{ s.low | money }} – {{ s.high | money }} ({{
                'ai.seller.median' | translate
              }}
              {{ s.median | money }})</span
            >
          }
        </div>
      } @else if (hintChecked()) {
        <p class="muted">{{ 'ai.seller.noPrice' | translate }}</p>
      }
    </section>
  `,
  styles: `
    .assist {
      display: grid;
      gap: var(--space-2);
      padding: var(--space-3) var(--space-4);
      margin-block-end: var(--space-4);
      border: 1px dashed var(--primary);
      border-radius: var(--radius);
      background: var(--primary-soft);
    }
    header {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      color: var(--primary);
    }
    p {
      margin: 0;
    }
    .muted {
      color: var(--muted);
      font-size: var(--fs-md);
    }
    textarea {
      width: 100%;
      box-sizing: border-box;
      padding: var(--space-2) var(--space-3);
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      background: var(--surface);
      color: var(--text);
      font: inherit;
      resize: vertical;
    }
    .actions {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      flex-wrap: wrap;
    }
    .error {
      color: var(--danger);
    }
    .draft,
    .hint {
      display: grid;
      gap: var(--space-2);
      padding: var(--space-3);
      border-radius: var(--radius-sm);
      background: var(--surface);
      justify-items: start;
    }
    ul {
      margin: 0;
      padding-inline-start: var(--space-5);
    }
  `,
})
export class SellerAssistantComponent {
  private readonly ai = inject(AiFeaturesService);
  private readonly productsApi = inject(ProductsApiService);

  readonly name = input.required<string>();
  readonly categories = input.required<Category[]>();
  /** التصنيف المختار حالياً في النموذج (لنطاق السعر). */
  readonly categoryId = input<string>('');
  /** المنتج الجاري تعديله، حتى لا يدخل في حساب السعر. */
  readonly productId = input<string>();
  readonly apply = output<SellerDraft>();

  protected notes = '';
  protected readonly photo = signal<string | null>(null);
  private photoVersion = 0;
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly draft = signal<SellerDraft | null>(null);
  protected readonly hint = signal<PriceHint | null>(null);
  protected readonly hintChecked = signal(false);
  private running?: Subscription;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.running?.unsubscribe();
      this.photoVersion++;
    });
  }

  protected async pickPhoto(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    const version = ++this.photoVersion;
    this.photo.set(null);
    this.draft.set(null);
    this.error.set(null);
    if (!file) return;
    if (
      !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
      file.size > 5 * 1024 * 1024
    ) {
      this.error.set('ai.seller.badPhoto');
      return;
    }
    try {
      const image = await loadAndDownscale(file);
      if (version === this.photoVersion) this.photo.set(image);
    } catch {
      if (version === this.photoVersion) this.error.set('ai.seller.badPhoto');
    }
  }

  protected readonly categoryName = computed(() => {
    const id = this.draft()?.categoryId;
    const c = id ? this.categories().find((x) => x.id === id) : null;
    return c ? `${c.nameAr} / ${c.nameEn}` : null;
  });

  protected suggest(): void {
    if (this.busy() || (!this.name().trim() && !this.photo())) return;
    this.busy.set(true);
    this.error.set(null);
    this.running = this.ai
      .sellerDraft(
        this.name().trim(),
        this.notes.trim(),
        this.categories(),
        this.photo() ? stripDataUrl(this.photo()!) : undefined,
      )
      .subscribe({
        next: (d) => {
          this.busy.set(false);
          this.draft.set(d);
          const cat = d.categoryId || this.categoryId();
          if (cat) this.loadHint(cat);
        },
        error: (err: unknown) => {
          this.busy.set(false);
          this.error.set(aiErrorKey(err));
        },
      });
  }

  protected cancel(): void {
    this.running?.unsubscribe();
    this.busy.set(false);
  }

  protected applyDraft(d: SellerDraft): void {
    this.apply.emit(d);
    this.draft.set(null);
  }

  private loadHint(categoryId: string): void {
    this.productsApi
      .getAll({ categoryId }, { context: silentContext() })
      .pipe(catchError(() => of([])))
      .subscribe((list) => {
        this.hint.set(priceHint(list, categoryId, this.productId()));
        this.hintChecked.set(true);
      });
  }
}
