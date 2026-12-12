import { Component, inject, input, model, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { TranslatePipe } from '@ngx-translate/core';
import { concatMap, from } from 'rxjs';
import { ToastService } from '../../../core/services/toast.service';
import { UploadService } from '../../../core/services/upload.service';
import { ImageFallbackDirective } from '../../directives/image-fallback.directive';

/**
 * رفع عدة صور إلى Cloudinary، مع معاينة وحذف. [الدليل: ImageUploaderComponent]
 * القيمة: مصفوفة روابط، بربط ثنائي [(images)].
 */
@Component({
  selector: 'app-image-uploader',
  imports: [
    MatButtonModule,
    MatIconModule,
    MatProgressSpinnerModule,
    TranslatePipe,
    ImageFallbackDirective,
  ],
  template: `
    <div class="grid">
      @for (url of images(); track url; let i = $index) {
        <figure>
          <img appImageFallback [src]="url" [alt]="'upload.image' | translate: { n: i + 1 }" />
          <button
            mat-icon-button
            type="button"
            class="remove"
            [attr.aria-label]="'upload.remove' | translate"
            [title]="'upload.remove' | translate"
            (click)="remove(i)"
          >
            <mat-icon>delete</mat-icon>
          </button>
        </figure>
      }
      @if (uploading()) {
        <div class="tile"><mat-spinner diameter="28" /></div>
      }
      @if (images().length < max() && !uploading()) {
        @if (uploader.configured) {
          <label class="tile add">
            <mat-icon>add_photo_alternate</mat-icon>
            <span>{{ 'upload.add' | translate }}</span>
            <input type="file" accept="image/*" multiple hidden (change)="onFiles($event)" />
          </label>
        }
      }
    </div>
    @if (images().length < max() && allowLinks()) {
      <div class="link">
        <input
          type="url"
          dir="ltr"
          [placeholder]="'upload.linkPlaceholder' | translate"
          [attr.aria-label]="'upload.linkPlaceholder' | translate"
          #link
          (keydown.enter)="$event.preventDefault(); addLink(link)"
        />
        <button mat-stroked-button type="button" (click)="addLink(link)">
          {{ 'upload.addLink' | translate }}
        </button>
      </div>
    }
    @if (!uploader.configured) {
      <p class="muted small">{{ 'upload.notConfigured' | translate }}</p>
    }
  `,
  styles: `
    .grid {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
    }
    figure,
    .tile {
      position: relative;
      width: 88px;
      height: 88px;
      margin: 0;
      border-radius: var(--radius-sm);
      overflow: hidden;
      border: 1px dashed var(--border);
      display: grid;
      place-items: center;
    }
    img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    .remove {
      position: absolute;
      inset-block-start: 4px;
      inset-inline-end: 4px;
      --mat-icon-button-state-layer-size: 32px;
      width: 32px;
      height: 32px;
      padding: 4px;
      border-radius: 50%;
      background: var(--surface);
      color: var(--danger);
      box-shadow: 0 1px 4px color-mix(in srgb, var(--text) 25%, transparent);
    }
    .remove mat-icon {
      font-size: 20px;
      width: 20px;
      height: 20px;
    }
    /* الزر ينزل تحت الحقل بعرض كامل عندما يضيق المربع، بدل أن يخرج منه. */
    .link {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
      margin-block-start: var(--space-2);
    }
    .link button {
      flex: 1 0 auto;
      min-block-size: 40px;
    }
    .link input {
      flex: 999 1 200px;
      min-width: 0;
      min-height: 40px;
      box-sizing: border-box;
      padding: var(--space-2) var(--space-3);
      border-radius: var(--radius-sm);
      border: 1px solid var(--border);
      background: transparent;
      color: inherit;
      font: inherit;
    }
    .add {
      cursor: pointer;
      text-align: center;
      font-size: var(--fs-2xs);
      align-content: center;
    }
  `,
})
export class ImageUploaderComponent {
  protected readonly uploader = inject(UploadService);
  private readonly toast = inject(ToastService);

  readonly images = model<string[]>([]);
  readonly max = input(6);
  readonly folder = input('event-platform');
  /** يسمح بإضافة رابط صورة جاهز (مفيد إن لم يكن Cloudinary مُعداً). */
  readonly allowLinks = input(false);

  protected readonly uploading = signal(false);

  protected onFiles(event: Event): void {
    const el = event.target as HTMLInputElement;
    const files = Array.from(el.files ?? []).slice(0, this.max() - this.images().length);
    el.value = '';
    if (!files.length) return;
    this.uploading.set(true);
    from(files)
      .pipe(concatMap((f) => this.uploader.upload(f, this.folder())))
      .subscribe({
        next: (url) => this.images.update((list) => [...list, url]),
        error: (err: Error) => {
          this.uploading.set(false);
          this.toast.error(err.message === 'FILE_TOO_LARGE' ? 'upload.tooLarge' : 'upload.failed');
        },
        complete: () => this.uploading.set(false),
      });
  }

  protected addLink(el: HTMLInputElement): void {
    const url = el.value.trim();
    if (!/^https:\/\/\S+$/i.test(url)) {
      this.toast.error('upload.invalidLink');
      return;
    }
    if (!this.images().includes(url)) this.images.update((list) => [...list, url]);
    el.value = '';
  }

  /** يزيل الصورة من النموذج فقط (لا يحذفها من Cloudinary)، مع إمكانية التراجع. */
  protected remove(index: number): void {
    const url = this.images()[index];
    if (url === undefined) return;
    this.images.update((list) => list.filter((_, i) => i !== index));
    this.toast.undoable('upload.removed', () =>
      this.images.update((list) =>
        list.includes(url) ? list : [...list.slice(0, index), url, ...list.slice(index)],
      ),
    );
  }
}
