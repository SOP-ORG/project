import { Component, DestroyRef, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { TranslatePipe } from '@ngx-translate/core';
import { Subscription } from 'rxjs';
import { AiOwnerService } from '../../../core/services/ai-owner.service';
import { aiErrorKey, stripDataUrl } from '../../../core/services/ai.service';
import { MAX_IMAGE_BYTES, UploadService } from '../../../core/services/upload.service';
import { ConditionDraft } from '../../../core/utils/ai-condition.utils';
import { loadAndDownscale } from '../../../features/ai/image-load';

@Component({
  selector: 'app-image-tools',
  imports: [FormsModule, MatButtonModule, TranslatePipe],
  template: `
    <section class="tools">
      <h3>
        {{ (inspectionOnly() ? 'ai.imageTools.inspectTitle' : 'ai.imageTools.title') | translate }}
      </h3>
      <label
        >{{ 'ai.imageTools.select' | translate
        }}<input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          (change)="pick($event)"
          [disabled]="busy()"
      /></label>
      @if (original(); as src) {
        <div class="previews">
          <figure>
            <img [src]="src" [alt]="'ai.imageTools.original' | translate" />
            <figcaption>{{ 'ai.imageTools.original' | translate }}</figcaption>
          </figure>
          @if (preview(); as processed) {
            <figure>
              <img [src]="processed" [alt]="'ai.imageTools.result' | translate" />
              <figcaption>{{ 'ai.imageTools.result' | translate }}</figcaption>
            </figure>
          }
        </div>
        @if (!inspectionOnly()) {
          <div class="actions">
            <label
              >{{ 'ai.imageTools.brightness' | translate
              }}<input
                type="range"
                min="0.8"
                max="1.3"
                step="0.05"
                [(ngModel)]="brightness"
                [ngModelOptions]="{ standalone: true }"
                [disabled]="busy()" /></label
            ><label
              >{{ 'ai.imageTools.contrast' | translate
              }}<input
                type="range"
                min="0.8"
                max="1.3"
                step="0.05"
                [(ngModel)]="contrast"
                [ngModelOptions]="{ standalone: true }"
                [disabled]="busy()"
            /></label>
          </div>
          <div class="actions">
            <button mat-stroked-button type="button" [disabled]="busy()" (click)="enhance(false)">
              {{ 'ai.imageTools.enhance' | translate }}</button><button
              mat-stroked-button
              type="button"
              [disabled]="busy()"
              (click)="enhance(true)"
            >
              {{ 'ai.imageTools.removeBackground' | translate }}
            </button>
            @if (preview()) {
              <a mat-button [href]="preview()" download="rattiva-product.png">{{
                'ai.imageTools.download' | translate
              }}</a>
            }
          </div>
          <p class="small">{{ 'ai.imageTools.localHint' | translate }}</p>
        }
        <div class="actions">
          <button mat-stroked-button type="button" [disabled]="busy()" (click)="inspect()">
            {{ 'ai.imageTools.inspect' | translate }}</button><button
            mat-button
            type="button"
            [disabled]="busy() || !upload.configured"
            (click)="saveImage()"
          >
            {{ 'ai.imageTools.upload' | translate }}
          </button>
        </div>
        @if (!upload.configured) {
          <p class="small">{{ 'ai.imageTools.configureUpload' | translate }}</p>
        }
      }
      @if (busy()) {
        <div class="actions" role="status">
          <span>{{ 'ai.imageTools.processing' | translate }} {{ progress() }}</span
          ><button mat-button type="button" (click)="cancel()">
            {{ 'ai.cancel' | translate }}
          </button>
        </div>
      }
      @if (error()) {
        <p class="error" role="alert">{{ error()! | translate }}</p>
      }
      @if (check(); as c) {
        <div class="result">
          <p>{{ c.summary }}</p>
          <p>
            {{ 'ai.imageTools.confidence' | translate }}:
            {{ 'ai.imageTools.' + c.confidence | translate }}
          </p>
          @if (c.condition) {
            <strong>{{ 'condition.' + c.condition | translate }}</strong>
          }
          <ul>
            @for (d of c.defects; track $index) {
              <li>{{ d }}</li>
            }
          </ul>
          <p class="small">{{ 'ai.imageTools.reviewHint' | translate }}</p>
          <button
            mat-button
            type="button"
            [disabled]="busy() || (!inspectionOnly() && !c.condition)"
            (click)="conditionSuggested.emit(c)"
          >
            {{
              (inspectionOnly() ? 'ai.imageTools.copyNotes' : 'ai.imageTools.applyCondition')
                | translate
            }}
          </button>
        </div>
      }
      <ng-content />
    </section>
  `,
  styles: `
    .tools {
      padding: var(--space-4);
      margin-block: var(--space-4);
      background: var(--surface-subtle);
      border-radius: var(--radius);
    }
    label {
      display: grid;
      gap: var(--space-2);
    }
    input[type='file'] {
      max-width: 100%;
    }
    .previews,
    .actions {
      display: flex;
      gap: var(--space-3);
      flex-wrap: wrap;
      align-items: center;
      margin-block: var(--space-3);
    }
    figure {
      margin: 0;
      max-width: 220px;
    }
    img {
      width: 100%;
      max-height: 180px;
      object-fit: contain;
      border-radius: var(--radius-sm);
      background: var(--surface);
    }
    figcaption,
    .small {
      font-size: var(--fs-sm);
      color: var(--muted);
    }
    .error {
      color: var(--danger);
    }
    .result {
      padding: var(--space-3);
      background: var(--surface);
      border-radius: var(--radius-sm);
    }
  `,
})
export class ImageToolsComponent {
  private readonly ai = inject(AiOwnerService);
  protected readonly upload = inject(UploadService);
  readonly inspectionOnly = input(false);
  readonly conditionSuggested = output<ConditionDraft>();
  readonly uploaded = output<string>();
  readonly imageSelected = output<string | null>();
  protected readonly original = signal<string | null>(null);
  protected readonly preview = signal<string | null>(null);
  protected readonly check = signal<ConditionDraft | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly progress = signal('');
  protected brightness = 1;
  protected contrast = 1;
  private file?: File;
  private processed?: Blob;
  private version = 0;
  private controller?: AbortController;
  private running?: Subscription;
  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.cancel();
      this.release();
    });
  }
  private release(): void {
    const url = this.preview();
    if (url) URL.revokeObjectURL(url);
    this.preview.set(null);
  }
  protected async pick(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    this.cancel();
    this.release();
    this.file = undefined;
    this.processed = undefined;
    this.original.set(null);
    this.imageSelected.emit(null);
    this.check.set(null);
    this.error.set(null);
    this.brightness = 1;
    this.contrast = 1;
    if (!file) return;
    if (
      !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
      file.size > MAX_IMAGE_BYTES
    ) {
      this.error.set('ai.imageTools.badFile');
      return;
    }
    const version = this.version;
    try {
      const src = await loadAndDownscale(file);
      if (version === this.version) {
        this.file = file;
        this.original.set(src);
        this.imageSelected.emit(src);
      }
    } catch {
      this.error.set('ai.imageTools.badFile');
    }
  }
  protected async enhance(remove: boolean): Promise<void> {
    if (!this.file || this.busy()) return;
    const version = ++this.version;
    this.busy.set(true);
    this.error.set(null);
    this.progress.set('');
    this.controller = new AbortController();
    try {
      let blob: Blob = this.file;
      if (remove) {
        const { removeBackground } = await import('@imgly/background-removal');
        blob = await removeBackground(blob, {
          model: 'isnet_quint8',
          fetchArgs: { signal: this.controller.signal },
          progress: (_key, current, total) => {
            if (version === this.version && total > 0)
              this.progress.set(Math.round((current / total) * 100) + '%');
          },
        });
      }
      if (version !== this.version) return;
      const image = new Image();
      const url = URL.createObjectURL(blob);
      try {
        image.src = url;
        await image.decode();
        const scale = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('CANVAS');
        ctx.filter = `brightness(${Math.max(0.8, Math.min(1.3, this.brightness))}) contrast(${Math.max(0.8, Math.min(1.3, this.contrast))})`;
        ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
        const result = await new Promise<Blob>((resolve, reject) =>
          canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('CANVAS'))), 'image/png'),
        );
        if (version === this.version) {
          this.release();
          this.processed = result;
          this.preview.set(URL.createObjectURL(result));
        }
      } finally {
        URL.revokeObjectURL(url);
      }
    } catch {
      if (version === this.version) this.error.set('ai.imageTools.failed');
    } finally {
      if (version === this.version) {
        this.busy.set(false);
        this.progress.set('');
      }
    }
  }
  protected inspect(): void {
    const original = this.original();
    if (!original || this.busy()) return;
    this.error.set(null);
    this.check.set(null);
    this.busy.set(true);
    // افحص الأصل دائمًا، وليس الصورة المحسنة التي قد تخفي عيوبًا.
    this.running = this.ai.conditionDraft(stripDataUrl(original)).subscribe({
      next: (c) => {
        this.check.set(c);
        this.busy.set(false);
      },
      error: (e) => {
        this.error.set(aiErrorKey(e));
        this.busy.set(false);
      },
    });
  }
  protected saveImage(): void {
    if (!this.file || this.busy() || !this.upload.configured) return;
    const image = new File(
      [this.processed ?? this.file],
      this.processed ? 'product-enhanced.png' : this.file.name,
      { type: this.processed ? 'image/png' : this.file.type },
    );
    if (image.size > MAX_IMAGE_BYTES) {
      this.error.set('ai.imageTools.badFile');
      return;
    }
    this.busy.set(true);
    this.error.set(null);
    this.running = this.upload
      .upload(image, this.inspectionOnly() ? 'rentals/check-in' : 'products')
      .subscribe({
        next: (url) => {
          this.uploaded.emit(url);
          this.busy.set(false);
        },
        error: () => {
          this.error.set('ai.imageTools.uploadFailed');
          this.busy.set(false);
        },
      });
  }
  protected cancel(): void {
    this.version++;
    this.controller?.abort();
    this.running?.unsubscribe();
    this.busy.set(false);
    this.progress.set('');
  }
}
