import { Component, computed, inject } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { AuthService } from '../../core/services/auth.service';
import { AssistantAvatarComponent } from '../../shared/components/ai-assistant/assistant-avatar.component';

export interface AiTool {
  id: string;
  icon: string;
  /** أين تعمل الأداة: نموذج أو قائمة داخل اللوحة. */
  path: string;
  /** مفتاح اسم المكان داخل aiPage.where. */
  where: 'product' | 'service' | 'package' | 'rentals';
}

/** أدوات الذكاء الموجودة فعلاً داخل لوحة كل دور. الأدوات تبقى في أماكنها، وهذه الصفحة تجمعها. */
export function aiTools(role: string | undefined): AiTool[] {
  if (role === 'Company') {
    return [
      { id: 'seller', icon: 'edit_note', path: '/company/products/new', where: 'product' },
      { id: 'images', icon: 'add_photo_alternate', path: '/company/products/new', where: 'product' },
      { id: 'pricing', icon: 'price_check', path: '/company/products/new', where: 'product' },
      { id: 'packages', icon: 'redeem', path: '/company/packages/new', where: 'package' },
      { id: 'inspection', icon: 'fact_check', path: '/company/rentals', where: 'rentals' },
    ];
  }
  if (role === 'ServiceProvider') {
    return [
      { id: 'pricing', icon: 'price_check', path: '/provider/services/new', where: 'service' },
      { id: 'packages', icon: 'redeem', path: '/provider/packages/new', where: 'package' },
    ];
  }
  return [];
}

@Component({
  selector: 'app-ai-tools-page',
  imports: [RouterLink, MatIconModule, TranslatePipe, AssistantAvatarComponent],
  template: `
    <header class="hero">
      <div>
        <span class="eyebrow">
          <mat-icon aria-hidden="true">auto_awesome</mat-icon>
          {{ 'aiPage.count' | translate: { n: tools().length } }}
        </span>
        <h2>{{ 'aiPage.title' | translate }}</h2>
        <p>{{ 'aiPage.subtitle' | translate }}</p>
      </div>
      <span class="avatar" aria-hidden="true"><app-assistant-avatar /></span>
    </header>

    <ul>
      @for (tool of tools(); track tool.id) {
        <li [style.--i]="$index">
          <div class="top">
            <span class="tile"><mat-icon aria-hidden="true">{{ tool.icon }}</mat-icon></span>
            <span class="where">{{ 'aiPage.where.' + tool.where | translate }}</span>
          </div>
          <h3>{{ 'aiPage.' + tool.id + '.name' | translate }}</h3>
          <p>{{ 'aiPage.' + tool.id + '.text' | translate }}</p>
          <!-- الرابط يغطي البطاقة كلها، فالضغط في أي مكان يفتح الأداة. -->
          <a [routerLink]="tool.path">
            {{ 'aiPage.' + tool.id + '.action' | translate }}
            <mat-icon class="flip" aria-hidden="true">arrow_forward</mat-icon>
          </a>
        </li>
      }
    </ul>
  `,
  styles: `
    :host {
      display: grid;
      gap: 20px;
      max-inline-size: 1200px;
      inline-size: 100%;
      margin-inline: auto;
    }
    .hero {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 20px;
      overflow: hidden;
      padding: clamp(22px, 4vw, 36px);
      border-radius: calc(var(--radius-lg) + 8px);
      color: var(--brand-white);
      background:
        radial-gradient(
          circle at 85% 20%,
          color-mix(in srgb, var(--brand-silver) 30%, transparent),
          transparent 45%
        ),
        linear-gradient(135deg, var(--brand-wine), var(--brand-rose));
    }
    .eyebrow {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 12px;
      border: 1px solid color-mix(in srgb, var(--brand-white) 35%, transparent);
      border-radius: 999px;
      font-size: 0.8rem;
    }
    .eyebrow mat-icon {
      width: 16px;
      height: 16px;
      font-size: 16px;
    }
    h2 {
      margin: 12px 0 0;
      font-size: clamp(1.7rem, 3.4vw, 2.4rem);
    }
    .hero p {
      max-inline-size: 46ch;
      margin: 8px 0 0;
      opacity: 0.85;
      line-height: 1.7;
    }
    .avatar {
      flex-shrink: 0;
      width: clamp(90px, 14vw, 150px);
    }
    app-assistant-avatar {
      display: block;
      inline-size: 100%;
    }
    ul {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 300px), 1fr));
      gap: 16px;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    li {
      position: relative;
      display: grid;
      grid-template-rows: auto auto 1fr auto;
      gap: 10px;
      overflow: hidden;
      padding: 22px;
      border: 1px solid var(--border);
      border-radius: var(--radius-lg);
      background: var(--surface);
      transition:
        border-color 0.3s,
        transform 0.3s,
        box-shadow 0.3s;
      animation: rise 0.45s ease-out backwards;
      animation-delay: calc(var(--i) * 70ms);
    }
    /* خط علوي بلون العلامة يمتد عند المرور. */
    li::before {
      content: '';
      position: absolute;
      inset: 0 0 auto;
      block-size: 4px;
      background: linear-gradient(90deg, var(--brand-wine), var(--brand-rose));
      transform: scaleX(0.18);
      transform-origin: left;
      transition: transform 0.35s ease;
    }
    :host-context([dir='rtl']) li::before {
      transform-origin: right;
    }
    li:is(:hover, :focus-within) {
      border-color: var(--brand-rose);
      transform: translateY(-4px);
      box-shadow: 0 16px 34px color-mix(in srgb, var(--brand-wine) 18%, transparent);
    }
    li:is(:hover, :focus-within)::before {
      transform: scaleX(1);
    }
    @keyframes rise {
      from {
        opacity: 0;
        translate: 0 14px;
      }
    }
    .top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }
    .tile {
      display: grid;
      place-items: center;
      width: 52px;
      height: 52px;
      border-radius: 16px;
      color: var(--brand-white);
      background: linear-gradient(135deg, var(--brand-wine), var(--brand-rose));
      transition: transform 0.35s cubic-bezier(0.34, 1.56, 0.64, 1);
    }
    li:is(:hover, :focus-within) .tile {
      transform: scale(1.1) rotate(-6deg);
    }
    .where {
      padding: 3px 10px;
      border: 1px solid var(--border);
      border-radius: 999px;
      color: var(--muted);
      font-size: 0.75rem;
    }
    h3 {
      margin: 4px 0 0;
      font-size: 1.15rem;
    }
    li p {
      margin: 0;
      color: var(--muted);
      font-size: 0.9rem;
      line-height: 1.7;
    }
    a {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      margin-block-start: 6px;
      padding-block-start: 14px;
      border-block-start: 1px solid var(--border);
      color: var(--accent-ink, var(--primary));
      font-weight: 600;
      text-decoration: none;
    }
    a::after {
      content: '';
      position: absolute;
      inset: 0;
    }
    a mat-icon {
      transition: transform 0.25s;
    }
    li:hover a mat-icon {
      transform: translateX(4px);
    }
    :host-context([dir='rtl']) li:hover a mat-icon {
      transform: translateX(-4px) scaleX(-1);
    }
    a:focus-visible {
      outline: none;
    }
    li:has(a:focus-visible) {
      outline: 2px solid var(--accent);
      outline-offset: 2px;
    }
    @media (max-width: 560px) {
      .avatar {
        display: none;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      li,
      li::before,
      .tile,
      a mat-icon {
        animation: none;
        transition: none;
      }
    }
  `,
})
export class AiToolsPage {
  private readonly auth = inject(AuthService);
  protected readonly tools = computed(() => aiTools(this.auth.currentUser()?.role));
}
