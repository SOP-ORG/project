import { Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { Observable, of, Subscription, switchMap, tap } from 'rxjs';
import { Product } from '../../core/models';
import { aiErrorKey, stripDataUrl } from '../../core/services/ai.service';
import { AiToolsService } from '../../core/services/ai-tools.service';
import { Catalog, CatalogService } from '../../core/services/catalog.service';
import { rankProducts, ShoppingIntent } from '../../core/utils/ai-shopping.utils';
import {
  ItemCardComponent,
  ItemCardPrice,
} from '../../shared/components/item-card/item-card.component';
import { loadAndDownscale } from './image-load';
import { rentDisplay } from '../../core/utils/rent-price.utils';

/**
 * البحث بالصورة (الميزة 11): نموذج الرؤية يصف الصورة ويعطي كلمات بحث وتصنيفاً،
 * والكود يرتّب المنتجات الحقيقية. الصورة تُصغَّر قبل الإرسال ولا تُحفظ. [الدليل: /ai/visual-search]
 */
@Component({
  selector: 'app-visual-search-page',
  imports: [
    RouterLink,
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule,
    TranslatePipe,
    ItemCardComponent,
  ],
  template: `
    <section class="container page">
      <a class="back" routerLink="/ai"
        ><mat-icon class="flip">arrow_forward</mat-icon> {{ 'ai.hub.title' | translate }}</a
      >
      <h1>{{ 'ai.tools.visualSearch.title' | translate }}</h1>
      <p class="muted">{{ 'ai.visual.intro' | translate }}</p>

      <div class="controls">
        <label
          class="upload"
          [class.drop]="!image()"
          [class.dragging]="dragging()"
          (dragover)="$event.preventDefault(); dragging.set(true)"
          (dragleave)="dragging.set(false)"
          (drop)="drop($event)"
        >
          <input type="file" accept="image/*" (change)="pick($event)" class="file-input" />
          <mat-icon>image_search</mat-icon>
          @if (image()) {
            {{ 'ai.visual.change' | translate }}
          } @else {
            <strong>{{ 'ai.visual.upload' | translate }}</strong>
            <span class="muted small">{{ 'ai.visual.dropHint' | translate }}</span>
          }
        </label>
        @if (busy()) {
          <span class="busy">
            <mat-spinner diameter="20" />{{ 'ai.room.analyzing' | translate }}
            <button mat-button (click)="cancel()">{{ 'ai.cancel' | translate }}</button>
          </span>
        }
      </div>

      @if (error()) {
        <p class="error">{{ error()! | translate }}</p>
      }

      @if (image(); as src) {
        <div class="grid2">
          <img class="preview" [src]="src" alt="" />
          @if (intent(); as i) {
            <div class="panel">
              <h2>{{ 'ai.visual.seen' | translate }}</h2>
              <p class="highlight">{{ i.reply }}</p>
              <div class="chips">
                @for (k of i.keywords; track k) {
                  <span class="chip">{{ k }}</span>
                }
              </div>
            </div>
          }
        </div>
      }

      @if (intent()) {
        <h2>{{ 'ai.visual.results' | translate: { n: results().length } }}</h2>
        @if (results().length) {
          <div class="items">
            @for (p of results(); track p.id) {
              <app-item-card
                [link]="['/products', p.id]"
                [title]="p.name"
                [image]="p.images[0]"
                [prices]="prices(p)"
                [rating]="p.ratingAvg"
                [ratingCount]="p.ratingCount"
              />
            }
          </div>
        } @else {
          <p class="muted">{{ 'ai.assistant.noMatch' | translate }}</p>
        }
      }
    </section>
  `,
  styleUrl: './ai-tool.scss',
  styles: `
    .preview {
      width: 100%;
      max-height: 320px;
      object-fit: contain;
      border-radius: var(--radius);
      border: 1px solid var(--border);
      background: var(--surface);
    }
    .items {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 220px), 1fr));
      gap: var(--space-4);
    }
  `,
})
export class VisualSearchPage {
  private readonly ai = inject(AiToolsService);
  private readonly catalogService = inject(CatalogService);

  protected readonly image = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly intent = signal<ShoppingIntent | null>(null);
  protected readonly results = signal<Product[]>([]);
  private catalog: Catalog<Product> | null = null;
  private running?: Subscription;

  protected readonly dragging = signal(false);

  protected pick(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    // نفس الصورة مرة أخرى تُطلق change من جديد.
    input.value = '';
    if (file) void this.pickFile(file);
  }

  protected drop(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(false);
    const file = event.dataTransfer?.files?.[0];
    if (file && !this.busy()) void this.pickFile(file);
  }

  private async pickFile(file: File): Promise<void> {
    this.error.set(null);
    this.intent.set(null);
    this.results.set([]);
    if (!file.type.startsWith('image/')) {
      this.error.set('ai.room.notImage');
      return;
    }
    let src: string;
    try {
      src = await loadAndDownscale(file, 768);
    } catch {
      this.error.set('ai.room.notImage');
      return;
    }
    this.image.set(src);
    this.busy.set(true);
    this.running = this.loadCatalog()
      .pipe(
        switchMap((catalog) =>
          this.ai.visualSearch(stripDataUrl(src), catalog.categories).pipe(
            tap((intent) => {
              this.intent.set(intent);
              // لا كلمات ولا تصنيف = الصورة ليست معدات: لا نعرض «مشابهاً» عشوائياً
              const empty = !intent.keywords.length && !intent.categoryIds.length;
              this.results.set(empty ? [] : rankProducts(catalog.items, intent, 12));
            }),
          ),
        ),
      )
      .subscribe({
        error: (err: unknown) => {
          this.busy.set(false);
          this.error.set(aiErrorKey(err));
        },
        complete: () => this.busy.set(false),
      });
  }

  protected cancel(): void {
    this.running?.unsubscribe();
    this.busy.set(false);
  }

  protected prices(p: Product): ItemCardPrice[] {
    const prices: ItemCardPrice[] = [];
    if (p.offerType !== 'rent' && p.salePrice) prices.push({ amount: p.salePrice });
    const rent = rentDisplay(p);
    if (rent) prices.push(rent);
    return prices;
  }

  private loadCatalog(): Observable<Catalog<Product>> {
    if (this.catalog) return of(this.catalog);
    return this.catalogService.products().pipe(tap((c) => (this.catalog = c)));
  }
}
