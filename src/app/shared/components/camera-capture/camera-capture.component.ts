import { Component, ElementRef, input, OnDestroy, output, signal, viewChild } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';

/**
 * التقاط صورة من الكاميرا (للوجه وماسح القاعة).
 * يُخرج الصورة بصيغة Data URL (JPEG). يطفئ الكاميرا عند الالتقاط وعند الخروج من الصفحة.
 */
@Component({
  selector: 'app-camera-capture',
  imports: [MatButtonModule, MatIconModule, TranslatePipe],
  template: `
    <div class="frame">
      <video
        #video
        autoplay
        playsinline
        muted
        [hidden]="!streaming()"
        [class.mirror]="facing() === 'user'"
      ></video>
      @if (photo(); as p) {
        <img [src]="p" [class.mirror]="facing() === 'user'" [alt]="'camera.preview' | translate" />
      } @else if (!streaming()) {
        <div class="placeholder">
          <mat-icon>{{ error() ? 'videocam_off' : 'photo_camera' }}</mat-icon>
          @if (error()) {
            <p>{{ 'camera.' + error() | translate }}</p>
          }
        </div>
      }
    </div>
    <div class="actions">
      @if (streaming()) {
        <button mat-flat-button type="button" (click)="capture()">
          <mat-icon>camera</mat-icon>{{ 'camera.capture' | translate }}
        </button>
      } @else {
        <button mat-stroked-button type="button" (click)="start()">
          <mat-icon>{{ photo() ? 'refresh' : 'videocam' }}</mat-icon>
          {{ (photo() ? 'camera.retake' : 'camera.start') | translate }}
        </button>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .frame {
      position: relative;
      aspect-ratio: 4 / 3;
      max-width: 360px;
      margin-inline: auto;
      overflow: hidden;
      border-radius: var(--radius);
      background: var(--surface);
      border: 1px solid var(--border);
    }
    video,
    img {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    .mirror {
      transform: scaleX(-1);
    }
    .placeholder {
      display: grid;
      place-content: center;
      justify-items: center;
      height: 100%;
      padding: var(--space-4);
      color: var(--muted);
      text-align: center;
    }
    .actions {
      display: flex;
      justify-content: center;
      margin-block-start: var(--space-3);
    }
  `,
})
export class CameraCaptureComponent implements OnDestroy {
  readonly captured = output<string>();
  /** user: كاميرا أمامية (الوجه)، environment: خلفية (إثبات التسليم والتركيب). */
  readonly facing = input<'user' | 'environment'>('user');
  /** أقصى عرض للصورة الملتقطة. */
  readonly maxWidth = input(640);

  private readonly video = viewChild.required<ElementRef<HTMLVideoElement>>('video');
  protected readonly streaming = signal(false);
  /** Read-only camera lifecycle for decorative consumers; no image data is exposed. */
  readonly active = this.streaming.asReadonly();
  protected readonly photo = signal<string | null>(null);
  protected readonly error = signal<'denied' | 'unavailable' | null>(null);
  private stream: MediaStream | null = null;

  async start(): Promise<void> {
    this.error.set(null);
    this.photo.set(null);
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: this.facing() },
      });
      this.video().nativeElement.srcObject = this.stream;
      this.streaming.set(true);
    } catch (e) {
      this.error.set((e as DOMException)?.name === 'NotAllowedError' ? 'denied' : 'unavailable');
    }
  }

  protected capture(): void {
    const video = this.video().nativeElement;
    const canvas = document.createElement('canvas');
    // Face++ يقبل حتى 2MB؛ 640px تكفي للوجه.
    const scale = Math.min(1, this.maxWidth() / (video.videoWidth || 640));
    canvas.width = (video.videoWidth || 640) * scale;
    canvas.height = (video.videoHeight || 480) * scale;
    canvas.getContext('2d')!.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    this.stop();
    this.photo.set(dataUrl);
    this.captured.emit(dataUrl);
  }

  stop(): void {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.streaming.set(false);
  }

  ngOnDestroy(): void {
    this.stop();
  }
}
