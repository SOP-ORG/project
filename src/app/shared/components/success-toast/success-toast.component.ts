import { Component, inject } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MAT_SNACK_BAR_DATA, MatSnackBarRef } from '@angular/material/snack-bar';
import { TranslatePipe } from '@ngx-translate/core';

export interface SuccessToastData {
  message: string; // نص مترجم
  duration: number;
}

/** إشعار النجاح: علامة صح تُرسم، عنوان ورسالة، وشريط يبيّن الوقت الباقي. */
@Component({
  selector: 'app-success-toast',
  imports: [MatIconModule, TranslatePipe],
  template: `
    <svg viewBox="0 0 52 52" aria-hidden="true">
      <circle cx="26" cy="26" r="23" pathLength="1" />
      <path d="M15 27 l8 8 l15 -17" pathLength="1" />
    </svg>
    <div class="text" role="status">
      <strong>{{ 'common.successTitle' | translate }}</strong>
      <span>{{ data.message }}</span>
    </div>
    <button type="button" (click)="ref.dismiss()" [attr.aria-label]="'common.close' | translate">
      <mat-icon aria-hidden="true">close</mat-icon>
    </button>
    <i class="timer" aria-hidden="true" [style.animation-duration.ms]="data.duration"></i>
  `,
  styles: `
    :host {
      position: relative;
      display: flex;
      align-items: center;
      gap: 14px;
      overflow: hidden;
      inline-size: min(420px, calc(100vw - 32px));
      box-sizing: border-box;
      padding-block: 16px 18px;
      padding-inline: 18px 12px;
      border: 1px solid color-mix(in srgb, var(--success) 40%, var(--border));
      border-radius: 18px;
      background: var(--surface-solid);
      color: var(--text);
      box-shadow: 0 18px 44px rgb(0 0 0 / 0.18);
      animation: pop 0.45s cubic-bezier(0.34, 1.56, 0.64, 1);
    }
    svg {
      flex-shrink: 0;
      width: 46px;
      height: 46px;
      fill: none;
      stroke: var(--success);
      stroke-width: 3.5;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    circle {
      fill: color-mix(in srgb, var(--success) 12%, transparent);
    }
    circle,
    path {
      stroke-dasharray: 1;
      animation: draw 0.5s ease-out both;
    }
    path {
      animation-delay: 0.35s;
    }
    .text {
      display: grid;
      flex: 1;
      gap: 2px;
      min-inline-size: 0;
    }
    strong {
      font-size: 1rem;
    }
    span {
      color: var(--muted);
      font-size: 0.9rem;
      overflow-wrap: anywhere;
    }
    button {
      display: grid;
      place-items: center;
      flex-shrink: 0;
      width: 36px;
      height: 36px;
      padding: 0;
      border: 0;
      border-radius: 50%;
      background: transparent;
      color: var(--muted);
      cursor: pointer;
    }
    button:hover {
      background: color-mix(in srgb, var(--success) 12%, transparent);
    }
    button:focus-visible {
      outline: 2px solid var(--accent);
    }
    .timer {
      position: absolute;
      inset-inline: 0;
      inset-block-end: 0;
      block-size: 4px;
      background: var(--success);
      transform-origin: left;
      animation: shrink linear both;
    }
    :host-context([dir='rtl']) .timer {
      transform-origin: right;
    }
    @keyframes pop {
      from {
        transform: translateY(-16px) scale(0.92);
        opacity: 0;
      }
    }
    @keyframes draw {
      from {
        stroke-dashoffset: 1;
      }
    }
    @keyframes shrink {
      to {
        transform: scaleX(0);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      :host,
      circle,
      path,
      .timer {
        animation: none;
      }
    }
  `,
})
export class SuccessToastComponent {
  protected readonly data = inject<SuccessToastData>(MAT_SNACK_BAR_DATA);
  protected readonly ref = inject(MatSnackBarRef);
}
