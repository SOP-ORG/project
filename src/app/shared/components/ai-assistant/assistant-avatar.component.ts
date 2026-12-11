import { DOCUMENT } from '@angular/common';
import { Component, DestroyRef, ElementRef, inject } from '@angular/core';

let nextId = 0;

/** إزاحة الملامح (بوحدات الرسم) وميلان الجسم نحو مؤشر يبعد (dx, dy) عن المركز. */
export function lookToward(dx: number, dy: number): { x: number; y: number; lean: number } {
  const distance = Math.hypot(dx, dy);
  if (!distance) return { x: 0, y: 0, lean: 0 };
  const strength = Math.min(distance / 220, 1);
  const unitX = dx / distance;
  return {
    x: unitX * strength * 26,
    y: (dy / distance) * strength * 18,
    lean: unitX * strength * 8,
  };
}

/** شخصية مساعد التسوق بخمري هوية Rattiva وحدّ أبيض، ليبقى واضحاً على أي خلفية. */
@Component({
  selector: 'app-assistant-avatar',
  host: { 'aria-hidden': 'true' },
  template: `
    <svg viewBox="-8 36 226 220" focusable="false">
      <defs>
        <radialGradient [attr.id]="id + 'body'" cx="30%" cy="22%" r="85%">
          <stop offset="0" class="body-light" />
          <stop offset="0.5" class="body-mid" />
          <stop offset="1" class="body-deep" />
        </radialGradient>
        <linearGradient [attr.id]="id + 'sheen'" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0.35" class="sheen" stop-opacity="0" />
          <stop offset="0.65" class="sheen" stop-opacity="0.6" />
          <stop offset="1" class="sheen" stop-opacity="0" />
        </linearGradient>
        <clipPath [attr.id]="id + 'clip'">
          <path [attr.d]="shape" />
        </clipPath>
      </defs>
      <path [attr.d]="shape" [attr.fill]="'url(#' + id + 'body)'" />
      <g [attr.clip-path]="'url(#' + id + 'clip)'">
        <path d="M0 105 C45 175 130 205 212 130 L212 252 L0 252 Z" [attr.fill]="'url(#' + id + 'sheen)'" />
        <path d="M55 50 C55 125 95 168 140 170 C180 171 200 135 188 80 C150 40 90 36 55 50 Z" class="cap" opacity="0.45" />
        <path d="M8 118 C40 158 62 196 118 212" fill="none" class="streak" stroke-opacity="0.35" stroke-width="2" />
      </g>
      <path class="rim" [attr.d]="shape" fill="none" stroke-width="9" />
      <g class="look">
        <g class="eyes face">
          <rect x="68" y="124" width="14" height="34" rx="7" />
          <rect x="126" y="124" width="14" height="34" rx="7" />
        </g>
        <rect class="face" x="82" y="176" width="44" height="12" rx="6" />
      </g>
    </svg>
  `,
  styles: `
    :host,
    svg {
      display: block;
      width: 100%;
      height: 100%;
    }
    :host {
      --blob-light: var(--brand-rose);
      --blob-mid: var(--brand-wine);
      --blob-deep: var(--brand-wine-hover);
      --blob-sheen: var(--brand-rose);
      --blob-cap: var(--brand-rose);
      --blob-rim: var(--brand-white);
      --blob-face: var(--brand-white);
    }
    .body-light {
      stop-color: var(--blob-light);
    }
    .body-mid {
      stop-color: var(--blob-mid);
    }
    .body-deep {
      stop-color: var(--blob-deep);
    }
    .sheen {
      stop-color: var(--blob-sheen);
    }
    .cap {
      fill: var(--blob-cap);
    }
    .streak {
      stroke: var(--blob-face);
    }
    .rim {
      stroke: var(--blob-rim);
    }
    .face {
      fill: var(--blob-face);
    }
    svg {
      rotate: var(--lean, 0deg);
      transition: rotate 0.25s ease-out;
    }
    .look {
      translate: var(--look-x, 0px) var(--look-y, 0px);
      transition: translate 0.15s ease-out;
    }
    .eyes {
      transform-box: fill-box;
      transform-origin: center;
      animation: blink 4.5s infinite;
    }
    @keyframes blink {
      0%,
      94%,
      100% {
        transform: scaleY(1);
      }
      97% {
        transform: scaleY(0.15);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .eyes {
        animation: none;
      }
      svg,
      .look {
        transition: none;
      }
    }
  `,
})
export class AssistantAvatarComponent {
  protected readonly id = `assistant-avatar-${nextId++}-`;
  protected readonly shape =
    'M93 47 C108 45 160 58 178 72 C194 86 212 122 208 142 C205 160 184 212 168 228 ' +
    'C154 242 118 247 98 245 C75 243 38 232 26 219 C12 204 -1 165 1 146 ' +
    'C3 128 22 105 36 88 C50 71 72 50 93 47 Z';

  constructor() {
    const doc = inject(DOCUMENT);
    const view = doc.defaultView;
    // لا حركة لمن طلب تقليلها.
    if (!view || view.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    // يكتب متغيرات CSS مباشرة، فلا حاجة لإعادة رسم المكوّن مع كل حركة.
    const follow = (event: PointerEvent) => {
      const box = host.getBoundingClientRect();
      const { x, y, lean } = lookToward(
        event.clientX - (box.left + box.width / 2),
        event.clientY - (box.top + box.height / 2),
      );
      host.style.setProperty('--look-x', `${x}px`);
      host.style.setProperty('--look-y', `${y}px`);
      host.style.setProperty('--lean', `${lean}deg`);
    };
    doc.addEventListener('pointermove', follow, { passive: true });
    inject(DestroyRef).onDestroy(() => doc.removeEventListener('pointermove', follow));
  }
}
