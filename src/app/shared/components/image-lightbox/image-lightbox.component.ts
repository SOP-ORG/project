import { Directionality } from '@angular/cdk/bidi';
import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';

export interface ImageLightboxData {
  images: string[];
  index: number;
  alt: string;
  /** Called whenever the viewed image changes, so the page gallery can follow. */
  onIndex?: (index: number) => void;
}

/** Full-screen image viewer: fit-to-screen or original (1:1) size, with the image's real dimensions. */
@Component({
  selector: 'app-image-lightbox',
  imports: [MatDialogModule, MatButtonModule, MatIconModule, TranslatePipe],
  host: {
    '(document:keydown)': 'onKey($event)',
  },
  template: `
    <div class="viewer" role="group" [attr.aria-label]="data.alt">
      <header class="bar">
        <span class="counter">
          @if (data.images.length > 1) {
            {{ 'catalog.imageCounter' | translate: { n: index() + 1, total: data.images.length } }}
          }
        </span>
        @if (size(); as s) {
          <span class="dims" dir="ltr">{{
            'catalog.dimensions' | translate: { w: s.w, h: s.h }
          }}</span>
        }
        <span class="spacer"></span>
        <button
          mat-stroked-button
          type="button"
          class="mode"
          [attr.aria-pressed]="original()"
          (click)="original.set(!original())"
        >
          <mat-icon>{{ original() ? 'fit_screen' : 'zoom_in' }}</mat-icon>
          {{ (original() ? 'catalog.fitToScreen' : 'catalog.originalSize') | translate }}
        </button>
        <button
          mat-icon-button
          type="button"
          mat-dialog-close
          [attr.aria-label]="'catalog.closeViewer' | translate"
        >
          <mat-icon>close</mat-icon>
        </button>
      </header>

      <div class="stage" [class.original]="original()">
        @if (data.images.length > 1) {
          <button
            type="button"
            class="nav prev"
            (click)="step(-1)"
            [attr.aria-label]="'catalog.prevImage' | translate"
          >
            <mat-icon>chevron_left</mat-icon>
          </button>
        }
        <div class="scroller">
          <img
            [src]="current()"
            [alt]="data.alt"
            [style.width.px]="original() ? size()?.w : null"
            [style.height.px]="original() ? size()?.h : null"
            (load)="onLoad($event)"
            (click)="original.set(!original())"
          />
        </div>
        @if (data.images.length > 1) {
          <button
            type="button"
            class="nav next"
            (click)="step(1)"
            [attr.aria-label]="'catalog.nextImage' | translate"
          >
            <mat-icon>chevron_right</mat-icon>
          </button>
        }
      </div>

      @if (data.images.length > 1) {
        <div class="strip">
          @for (img of data.images; track $index) {
            <button
              type="button"
              [class.active]="$index === index()"
              [attr.aria-pressed]="$index === index()"
              [attr.aria-label]="'catalog.image' | translate: { n: $index + 1 }"
              (click)="go($index)"
            >
              <img [src]="img" alt="" />
            </button>
          }
        </div>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
      height: 100%;
      color: #fff;
    }
    .viewer {
      display: flex;
      flex-direction: column;
      height: 100%;
      background: rgb(12 12 14 / 0.96);
    }
    .bar {
      display: flex;
      align-items: center;
      gap: 14px;
      padding: 10px 14px;
      font-size: 14px;
    }
    .bar button {
      color: #fff;
    }
    .mode {
      --mat-button-outlined-outline-color: rgb(255 255 255 / 0.35);
      --mat-button-outlined-label-text-color: #fff;
    }
    .counter,
    .dims {
      font-variant-numeric: tabular-nums;
      opacity: 0.85;
    }
    .dims {
      padding: 4px 10px;
      border-radius: 999px;
      background: rgb(255 255 255 / 0.12);
    }
    .spacer {
      flex: 1;
    }
    .stage {
      position: relative;
      flex: 1;
      min-height: 0;
    }
    .scroller {
      display: flex;
      height: 100%;
      overflow: auto;
      padding: 8px 64px;
      box-sizing: border-box;
    }
    .scroller img {
      margin: auto;
      max-width: 100%;
      max-height: 100%;
      object-fit: contain;
      cursor: zoom-in;
      border-radius: 6px;
      user-select: none;
    }
    .original .scroller img {
      max-width: none;
      max-height: none;
      cursor: zoom-out;
    }
    .nav {
      position: absolute;
      z-index: 1;
      top: 50%;
      display: grid;
      place-items: center;
      width: 44px;
      height: 44px;
      border: 0;
      border-radius: 50%;
      background: rgb(255 255 255 / 0.14);
      color: #fff;
      cursor: pointer;
      transform: translateY(-50%);
      transition: background 150ms ease;
    }
    .nav:hover {
      background: rgb(255 255 255 / 0.26);
    }
    .nav:focus-visible,
    .strip button:focus-visible {
      outline: 2px solid #fff;
      outline-offset: 2px;
    }
    .prev {
      inset-inline-start: 12px;
    }
    .next {
      inset-inline-end: 12px;
    }
    :host-context([dir='rtl']) .nav mat-icon {
      transform: scaleX(-1);
    }
    .strip {
      display: flex;
      justify-content: center;
      gap: 8px;
      padding: 10px 14px 14px;
      overflow-x: auto;
    }
    .strip button {
      flex: 0 0 auto;
      padding: 0;
      border: 2px solid transparent;
      border-radius: 6px;
      background: none;
      cursor: pointer;
      opacity: 0.55;
      transition: opacity 150ms ease;
    }
    .strip button.active,
    .strip button:hover {
      opacity: 1;
    }
    .strip button.active {
      border-color: #fff;
    }
    .strip img {
      display: block;
      width: 64px;
      height: 48px;
      object-fit: cover;
      border-radius: 4px;
    }
    @media (max-width: 600px) {
      .scroller {
        padding: 8px;
      }
      .nav {
        top: auto;
        bottom: 12px;
        transform: none;
      }
      .mode {
        display: none;
      }
    }
  `,
})
export class ImageLightboxComponent {
  protected readonly data = inject<ImageLightboxData>(MAT_DIALOG_DATA);
  private readonly dir = inject(Directionality);

  protected readonly index = signal(this.data.index);
  protected readonly current = computed(() => this.data.images[this.index()]);
  /** Natural (original) pixel size of the image on screen. */
  protected readonly size = signal<{ w: number; h: number } | null>(null);
  protected readonly original = signal(false);

  protected onLoad(e: Event): void {
    const img = e.target as HTMLImageElement;
    this.size.set({ w: img.naturalWidth, h: img.naturalHeight });
  }

  protected go(i: number): void {
    if (i === this.index()) return;
    this.size.set(null);
    this.original.set(false);
    this.index.set(i);
    this.data.onIndex?.(i);
  }

  protected step(delta: number): void {
    const n = this.data.images.length;
    this.go((this.index() + delta + n) % n);
  }

  protected onKey(e: KeyboardEvent): void {
    if (this.data.images.length < 2) return;
    const rtl = this.dir.value === 'rtl';
    if (e.key === 'ArrowRight') this.step(rtl ? -1 : 1);
    else if (e.key === 'ArrowLeft') this.step(rtl ? 1 : -1);
    else return;
    e.preventDefault();
  }
}

/** Opens the full-screen image viewer. */
export function openImageLightbox(dialog: MatDialog, data: ImageLightboxData) {
  return dialog.open<ImageLightboxComponent, ImageLightboxData>(ImageLightboxComponent, {
    data,
    width: '100vw',
    height: '100dvh',
    maxWidth: '100vw',
    maxHeight: '100dvh',
    panelClass: 'image-lightbox-panel',
    autoFocus: 'dialog',
    restoreFocus: true,
  });
}
