import {
  AfterViewInit,
  Component,
  ElementRef,
  OnDestroy,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import SignaturePad from 'signature_pad';

/**
 * لوحة توقيع (signature_pad). تُخرج التوقيع Data URL (PNG)، أو null عند المسح.
 * يُحفظ التوقيع في العقد كما هو (صورة صغيرة). [ملحق §7.1]
 */
@Component({
  selector: 'app-signature-pad',
  imports: [MatButtonModule, MatIconModule, TranslatePipe],
  template: `
    <canvas #canvas [attr.aria-label]="'contract.signHere' | translate" role="img"></canvas>
    <div class="row">
      <span class="muted small">{{ 'contract.signHere' | translate }}</span>
      <button mat-button type="button" [disabled]="empty()" (click)="clear()">
        <mat-icon>backspace</mat-icon>{{ 'contract.clear' | translate }}
      </button>
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    canvas {
      width: 100%;
      height: 160px;
      border: 1px dashed var(--border);
      border-radius: var(--radius-sm);
      background: #fff;
      touch-action: none;
    }
    .row {
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
  `,
})
export class SignaturePadComponent implements AfterViewInit, OnDestroy {
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private pad?: SignaturePad;

  readonly signed = output<string | null>();
  protected readonly empty = signal(true);

  ngAfterViewInit(): void {
    const el = this.canvas().nativeElement;
    // مقاس اللوحة الفعلي بدقة الشاشة، وإلا يظهر التوقيع مزاحاً أو ضبابياً.
    const ratio = Math.max(window.devicePixelRatio || 1, 1);
    el.width = el.offsetWidth * ratio;
    el.height = el.offsetHeight * ratio;
    el.getContext('2d')?.scale(ratio, ratio);
    this.pad = new SignaturePad(el, { penColor: '#26232b' });
    this.pad.addEventListener('endStroke', () => {
      this.empty.set(false);
      this.signed.emit(this.pad!.toDataURL('image/png'));
    });
  }

  clear(): void {
    this.pad?.clear();
    this.empty.set(true);
    this.signed.emit(null);
  }

  ngOnDestroy(): void {
    this.pad?.off();
  }
}
