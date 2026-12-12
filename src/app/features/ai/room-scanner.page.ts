import { AiToolWorkspaceComponent } from './ai-tool-workspace.component';
import { Component, inject, signal } from '@angular/core';
import { VoiceFillDirective } from '../../shared/components/voice-fill/voice-fill.directive';
import { VoiceFillComponent } from '../../shared/components/voice-fill/voice-fill.component';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ReportDoc } from '../../core/utils/report.utils';
import {
  ReportDownloadComponent,
  reportMeta,
} from '../../shared/components/report-download/report-download.component';
import { Observable, of, Subscription, switchMap, tap } from 'rxjs';
import { Product } from '../../core/models';
import { aiErrorKey, stripDataUrl } from '../../core/services/ai.service';
import { AiToolsService } from '../../core/services/ai-tools.service';
import { Catalog, CatalogService } from '../../core/services/catalog.service';
import { framesForModel, RoomPlacement, RoomPlan } from '../../core/utils/ai-room.utils';
import { inferCategoryIds, rankProducts } from '../../core/utils/ai-shopping.utils';
import { MoneyPipe } from '../../shared/pipes/money.pipe';
import { loadAndDownscale } from './image-load';
import { renderAfterImage } from './room-render';
import { extractVideoFrames, MAX_VIDEO_BYTES } from './video-frames';
import { rentDisplay } from '../../core/utils/rent-price.utils';

interface PlacementView extends RoomPlacement {
  products: Product[];
}

/**
 * ماسح القاعة (الميزة 9). [الدليل: /ai/room-scanner]
 * يقبل صورة أو فيديو: من الفيديو تُستخرج إطارات على الجهاز، ويختار المستخدم المشهد الرئيسي.
 * النتيجة تُعرض قبل/بعد/مقارنة بشريط، وصورة «بعد» قابلة للتنزيل.
 * الصورة تُصغَّر على Canvas قبل الإرسال لنموذج الرؤية. النموذج يعطي مواضع نسبية،
 * والكود يرسم العلامات فوق الصورة ويجلب منتجات حقيقية لكل قطعة.
 */
@Component({
  selector: 'app-room-scanner-page',
  imports: [
    AiToolWorkspaceComponent,
    VoiceFillDirective,
    VoiceFillComponent,
    FormsModule,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressSpinnerModule,
    TranslatePipe,
    ReportDownloadComponent,
    MoneyPipe,
  ],
  template: `
    <section class="container page workspace-page" appVoiceFill>
      <app-ai-tool-workspace tool="roomScanner">
        <app-voice-fill />

        <div class="fields-grid">
          <label class="upload">
            <input
              type="file"
              accept="image/*,video/*"
              (change)="pick($event)"
              class="file-input"
            />
            <mat-icon>{{ reading() ? 'hourglass_top' : 'add_a_photo' }}</mat-icon>
            {{ (image() ? 'ai.room.change' : 'ai.room.upload') | translate }}
          </label>
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>{{ 'ai.room.eventType' | translate }}</mat-label>
            <input matInput [(ngModel)]="eventType" name="eventType" maxlength="60" />
          </mat-form-field>
          <mat-form-field appearance="outline" subscriptSizing="dynamic" class="small">
            <mat-label>{{ 'booking.guests' | translate }}</mat-label>
            <input matInput type="number" min="1" [(ngModel)]="guests" name="guests" />
          </mat-form-field>
          @if (busy()) {
            <span class="busy">
              <mat-spinner diameter="20" />
              {{ 'ai.room.analyzing' | translate }}
              <button mat-button (click)="cancel()">{{ 'ai.cancel' | translate }}</button>
            </span>
          } @else {
            <button mat-flat-button [disabled]="!image() || reading()" (click)="analyze()">
              <mat-icon>auto_awesome</mat-icon>
              {{ 'ai.room.analyze' | translate }}
            </button>
          }
        </div>
      </app-ai-tool-workspace>

      @if (error()) {
        <p class="error">{{ error()! | translate }}</p>
      }
      @if (reading()) {
        <p class="busy"><mat-spinner diameter="20" />{{ 'ai.room.readingVideo' | translate }}</p>
      }

      <!-- إطارات الفيديو: الرئيسي تُحسب عليه المواضع، والباقي زوايا للسياق -->
      @if (frames().length > 1) {
        <div class="frames" role="group" [attr.aria-label]="'ai.room.frames' | translate">
          <span class="muted small-text">{{ 'ai.room.pickFrame' | translate }}</span>
          <div class="frame-row">
            @for (f of frames(); track $index) {
              <button
                type="button"
                class="frame"
                [class.on]="$index === mainFrame()"
                [attr.aria-pressed]="$index === mainFrame()"
                [attr.aria-label]="'ai.room.frameN' | translate: { n: $index + 1 }"
                (click)="chooseFrame($index)"
              >
                <img [src]="f" alt="" />
              </button>
            }
          </div>
        </div>
      }

      @if (image(); as src) {
        <div class="result">
          <div class="photo-wrap">
            @if (placements().length) {
              <div class="compare" role="group" [attr.aria-label]="'ai.room.compare' | translate">
                @for (m of views; track m) {
                  <button
                    type="button"
                    [class.on]="view() === m"
                    [attr.aria-pressed]="view() === m"
                    (click)="view.set(m)"
                  >
                    {{ 'ai.room.view.' + m | translate }}
                  </button>
                }
              </div>
            }
            <!-- الإحداثيات من النموذج بالنسبة للصورة نفسها (يسار ← يمين) في كل اللغات -->
            <div class="photo" dir="ltr">
              <img [src]="src" [alt]="'ai.room.photoAlt' | translate" />
              @if (view() !== 'before' && placements().length) {
                <div
                  class="after"
                  [style.clip-path]="view() === 'compare' ? 'inset(0 0 0 ' + split() + '%)' : null"
                  [attr.aria-label]="'ai.room.view.after' | translate"
                >
                  <img [src]="src" alt="" />
                  <div class="tint"></div>
                  @for (p of placements(); track $index) {
                    <span class="pin" [style.left.%]="p.x * 100" [style.top.%]="p.y * 100">
                      <span class="marker">{{ $index + 1 }}</span>
                      <span class="tag" dir="auto">{{ p.item }} × {{ p.quantity }}</span>
                    </span>
                  }
                </div>
                @if (view() === 'compare') {
                  <span class="divider" [style.left.%]="split()" aria-hidden="true"></span>
                }
              }
            </div>
            @if (view() === 'compare' && placements().length) {
              <!-- بنفس اتجاه الصورة: «قبل» يساراً و«بعد» يميناً، فيطابق نصفي الصورة -->
              <label class="slider" dir="ltr">
                <span class="muted small-text">{{ 'ai.room.view.before' | translate }}</span>
                <input
                  type="range"
                  min="0"
                  max="100"
                  dir="ltr"
                  [value]="split()"
                  (input)="split.set(+$any($event.target).value)"
                  [attr.aria-label]="'ai.room.slider' | translate"
                />
                <span class="muted small-text">{{ 'ai.room.view.after' | translate }}</span>
              </label>
            }
            @if (placements().length) {
              <button mat-stroked-button type="button" class="download" (click)="download()">
                <mat-icon>download</mat-icon>{{ 'ai.room.download' | translate }}
              </button>
            }
          </div>

          @if (plan(); as pl) {
            <div class="plan">
              @if (pl.summary) {
                <p class="summary">{{ pl.summary }}</p>
              }
              @if (!placements().length) {
                <p class="muted">{{ 'ai.room.nothing' | translate }}</p>
              }
              <ol>
                @for (p of placements(); track $index) {
                  <li>
                    <div class="line-head">
                      <strong>{{ p.item }}</strong>
                      <span class="qty">× {{ p.quantity }}</span>
                    </div>
                    <p class="muted reason">{{ p.reason }}</p>
                    @if (p.products.length) {
                      <ul class="products">
                        @for (prod of p.products; track prod.id) {
                          <li>
                            <a [routerLink]="['/products', prod.id]">{{ prod.name }}</a>
                            <span class="muted">
                              @if (rentOf(prod); as rp) {
                                {{ rp.amount | money }} {{ rp.unit | translate }}
                              } @else if (prod.salePrice) {
                                {{ prod.salePrice | money }}
                              }
                            </span>
                          </li>
                        }
                      </ul>
                    } @else {
                      <p class="muted small-text">{{ 'ai.room.noProducts' | translate }}</p>
                    }
                  </li>
                }
              </ol>
              @if (placements().length) {
                <app-report-download [build]="buildReport" />
              }
            </div>
          }
        </div>
      }
    </section>
  `,
  styleUrls: ['./ai-tool.scss', './ai-workspace-fields.scss'],
  styles: `
    /* قبل/بعد/مقارنة */
    .photo-wrap {
      display: grid;
      gap: var(--space-2);
      min-width: 0;
    }
    .compare {
      justify-self: start;
      display: inline-flex;
      gap: 2px;
      padding: 3px;
      border-radius: 999px;
      background: var(--surface-strong);
      backdrop-filter: var(--glass);
      -webkit-backdrop-filter: var(--glass);
      box-shadow: var(--shadow-sm);
    }
    .compare button {
      height: 28px;
      padding-inline: var(--space-3);
      border: 0;
      border-radius: 999px;
      background: none;
      color: var(--muted);
      font: inherit;
      font-size: var(--fs-xs);
      font-weight: 700;
      cursor: pointer;
    }
    .compare button.on {
      background: var(--accent-grad);
      color: var(--on-accent);
    }
    .back {
      display: inline-flex;
      align-items: center;
      gap: var(--space-1);
      color: var(--primary);
      text-decoration: none;
    }
    .muted {
      color: var(--muted);
    }
    .controls {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-3);
      margin: var(--space-4) 0;
    }
    .small {
      width: 120px;
    }
    .upload {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2);
      padding: var(--space-3) var(--space-4);
      border: 1px dashed var(--primary);
      border-radius: var(--radius);
      color: var(--primary);
      cursor: pointer;
    }
    .busy {
      display: inline-flex;
      align-items: center;
      gap: var(--space-2);
      color: var(--muted);
    }
    .error {
      color: var(--danger);
    }
    .result {
      display: grid;
      grid-template-columns: minmax(0, 3fr) minmax(260px, 2fr);
      gap: var(--space-4);
      align-items: start;
    }
    @media (max-width: 800px) {
      .result {
        grid-template-columns: 1fr;
      }
    }
    .photo {
      position: relative;
      border-radius: var(--radius);
      overflow: hidden;
      border: 1px solid var(--border);
    }
    .photo img {
      display: block;
      width: 100%;
    }
    .after {
      position: absolute;
      inset: 0;
    }
    .after img {
      position: absolute;
      inset: 0;
      height: 100%;
      object-fit: cover;
    }
    .tint {
      position: absolute;
      inset: 0;
      background: color-mix(in srgb, var(--primary) 12%, transparent);
    }
    .pin {
      position: absolute;
      display: grid;
      justify-items: center;
      gap: 4px;
      transform: translate(-50%, -14px);
      max-width: 40%;
    }
    .tag {
      max-width: 100%;
      overflow: hidden;
      padding: 2px 8px;
      border-radius: 8px;
      background: rgba(20, 20, 20, 0.72);
      color: #fff;
      font-size: var(--fs-xs);
      font-weight: 600;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
    .divider {
      position: absolute;
      inset-block: 0;
      width: 3px;
      transform: translateX(-50%);
      background: var(--surface);
      box-shadow: 0 0 6px rgba(0, 0, 0, 0.4);
      pointer-events: none;
    }
    .slider {
      display: flex;
      align-items: center;
      gap: var(--space-2);
    }
    .slider input {
      flex: 1;
      min-height: 32px;
      accent-color: var(--primary);
    }
    .download {
      justify-self: start;
    }
    .frames {
      display: grid;
      gap: var(--space-2);
      margin-block-end: var(--space-4);
    }
    .frame-row {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
    }
    .frame {
      width: 112px;
      padding: 0;
      border: 2px solid var(--border);
      border-radius: var(--radius-sm);
      overflow: hidden;
      background: none;
      cursor: pointer;
    }
    .frame.on {
      border-color: var(--primary);
      box-shadow: 0 0 0 3px var(--primary-soft);
    }
    .frame img {
      display: block;
      width: 100%;
      aspect-ratio: 16 / 10;
      object-fit: cover;
    }
    /* الإحداثيات من النموذج بالنسبة للصورة نفسها (يسار ← يمين) في كل اللغات */
    .marker {
      width: 28px;
      height: 28px;
      border-radius: 50%;
      display: grid;
      place-items: center;
      background: var(--primary);
      color: var(--on-primary);
      font-weight: 700;
      box-shadow: 0 0 0 3px var(--surface);
      flex: 0 0 auto;
    }
    .plan {
      display: grid;
      gap: var(--space-3);
    }
    .summary {
      margin: 0;
      padding: var(--space-4);
      border-inline-start: 4px solid var(--accent);
      border-radius: var(--radius);
      background: linear-gradient(
        135deg,
        var(--accent-soft),
        color-mix(in srgb, var(--accent-soft) 35%, transparent)
      );
      font-weight: 600;
      line-height: 1.8;
    }
    li p {
      margin: 2px 0;
    }
    .reason {
      line-height: 1.7;
    }
    .small-text {
      font-size: var(--fs-sm);
    }
  `,
})
export class RoomScannerPage {
  protected readonly rentOf = rentDisplay;
  private readonly i18n = inject(TranslateService);
  private readonly ai = inject(AiToolsService);
  private readonly catalogService = inject(CatalogService);

  protected readonly image = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly plan = signal<RoomPlan | null>(null);
  protected readonly placements = signal<PlacementView[]>([]);
  /** قبل: الصورة كما هي. بعد: مع التجهيزات المقترحة في مواضعها. مقارنة: شريط يفصل بينهما. */
  protected readonly views = ['before', 'after', 'compare'] as const;
  protected readonly view = signal<'before' | 'after' | 'compare'>('compare');
  protected readonly split = signal(50);
  /** إطارات الفيديو (فارغة لصورة واحدة) والإطار الرئيسي. */
  protected readonly frames = signal<string[]>([]);
  protected readonly mainFrame = signal(0);
  protected readonly reading = signal(false);
  protected eventType = '';
  protected guests: number | null = null;

  private catalog: Catalog<Product> | null = null;
  private running?: Subscription;

  protected async pick(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = ''; // نفس الملف مرة أخرى يطلق change
    if (!file) return;
    this.reset();
    this.frames.set([]);
    this.image.set(null);
    if (file.type.startsWith('video/')) {
      if (file.size > MAX_VIDEO_BYTES) {
        this.error.set('ai.room.videoTooBig');
        return;
      }
      this.reading.set(true);
      try {
        const frames = await extractVideoFrames(file);
        if (!frames.length) throw new Error('VIDEO');
        this.frames.set(frames);
        this.chooseFrame(Math.floor((frames.length - 1) / 2));
      } catch {
        this.error.set('ai.room.notVideo');
      } finally {
        this.reading.set(false);
      }
      return;
    }
    if (!file.type.startsWith('image/')) {
      this.error.set('ai.room.notImage');
      return;
    }
    try {
      this.image.set(await loadAndDownscale(file));
    } catch {
      this.error.set('ai.room.notImage');
    }
  }

  /** اختيار الإطار الرئيسي يلغي التحليل السابق (المواضع محسوبة على إطار آخر). */
  protected chooseFrame(i: number): void {
    const f = this.frames()[i];
    if (!f) return;
    if (i !== this.mainFrame() || this.image() !== f) this.reset();
    this.mainFrame.set(i);
    this.image.set(f);
  }

  private reset(): void {
    this.cancel();
    this.error.set(null);
    this.plan.set(null);
    this.placements.set([]);
    this.view.set('compare');
    this.split.set(50);
  }

  /** تقرير PDF: صورة «بعد» بالعلامات، الملخص، وكل قطعة مقترحة مع منتجاتها الحقيقية. */
  protected readonly buildReport = async (): Promise<ReportDoc | null> => {
    const pl = this.plan();
    const src = this.image();
    if (!pl || !src || !this.placements().length) return null;
    const t = (k: string) => this.i18n.instant(k) as string;
    const blocks: ReportDoc['blocks'] = [];
    if (pl.summary) blocks.push({ type: 'text', text: pl.summary });
    try {
      blocks.push({
        type: 'image',
        title: t('ai.room.view.after'),
        src: await renderAfterImage(src, this.placements()),
      });
    } catch {
      // التقرير يبقى مفيداً بقائمة القطع حتى لو تعذّر رسم الصورة.
    }
    blocks.push({
      type: 'table',
      head: [
        t('ai.room.col.item'),
        t('ai.room.col.qty'),
        t('ai.room.col.why'),
        t('ai.room.col.products'),
      ],
      rows: this.placements().map((p) => [
        p.item,
        String(p.quantity),
        p.reason,
        p.products.length
          ? p.products
              .map((prod) => {
                const rp = rentDisplay(prod);
                return `${prod.name} (${rp ? `${rp.amount} ${this.i18n.instant(rp.unit)}` : (prod.salePrice ?? '—')})`;
              })
              .join('، ')
          : t('ai.room.noProducts'),
      ]),
    });
    return {
      fileName: t('ai.tools.roomScanner.title'),
      title: t('ai.tools.roomScanner.title'),
      subtitle: this.eventType.trim() || undefined,
      ...reportMeta(this.i18n),
      blocks,
    };
  };

  /** صورة «بعد» بالعلامات وأسماء القطع، للتنزيل. */
  protected async download(): Promise<void> {
    const src = this.image();
    if (!src || !this.placements().length) return;
    try {
      const url = await renderAfterImage(src, this.placements());
      const a = document.createElement('a');
      a.href = url;
      a.download = 'room-after.jpg';
      a.click();
    } catch {
      this.error.set('ai.room.notImage');
    }
  }

  protected analyze(): void {
    const src = this.image();
    if (!src) return;
    this.busy.set(true);
    this.error.set(null);
    const guests = this.guests && this.guests > 0 ? Math.round(this.guests) : null;
    const frames = this.frames();
    const images = frames.length
      ? framesForModel(frames, this.mainFrame()).map(stripDataUrl)
      : stripDataUrl(src);
    this.running = this.ai
      .roomPlan(images, this.eventType.trim(), guests)
      .pipe(
        switchMap((plan) =>
          this.loadCatalog().pipe(
            tap((catalog) => {
              this.plan.set(plan);
              this.view.set('compare');
              this.placements.set(
                plan.placements.map((p) => ({
                  ...p,
                  products: rankProducts(
                    catalog.items,
                    {
                      reply: '',
                      keywords: p.keywords,
                      categoryIds: inferCategoryIds(p.keywords, catalog.categories),
                      maxPrice: null,
                      offer: 'any',
                      quantity: null,
                    },
                    3,
                  ),
                })),
              );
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

  private loadCatalog(): Observable<Catalog<Product>> {
    if (this.catalog) return of(this.catalog);
    return this.catalogService.products().pipe(tap((c) => (this.catalog = c)));
  }
}
