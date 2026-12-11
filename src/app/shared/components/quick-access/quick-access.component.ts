import { Component, computed, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { Role } from '../../../core/models';
import { SIDEBAR_ITEMS } from '../sidebar/sidebar.component';

/** وصول سريع لصفحات الدور من داخل لوحته. الروابط نفسها في القائمة الجانبية، فلا قائمة ثانية. */
@Component({
  selector: 'app-quick-access',
  imports: [RouterLink, MatIconModule, TranslatePipe],
  template: `
    <h3 id="quick-access-title">{{ 'activity.quickAccess' | translate }}</h3>
    <nav aria-labelledby="quick-access-title">
      @for (item of items(); track item.path) {
        <a [routerLink]="item.path">
          <span class="tile"><mat-icon aria-hidden="true">{{ item.icon }}</mat-icon></span>
          <span>{{ item.label | translate }}</span>
        </a>
      }
    </nav>
  `,
  styles: `
    /* بطاقة واحدة، وأعمدة متساوية حتى تصطف الأيقونات والأسماء. */
    :host {
      display: grid;
      gap: 12px;
      min-inline-size: 0;
      padding: 16px 18px 18px;
      border: 1px solid var(--border);
      border-radius: var(--radius-lg);
      background: var(--surface);
    }
    h3 {
      margin: 0;
      font-size: 1rem;
      font-weight: 650;
    }
    nav {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 190px), 1fr));
      gap: 10px;
    }
    a {
      display: flex;
      align-items: center;
      gap: 10px;
      min-block-size: 48px;
      padding-block: 6px;
      padding-inline: 8px 12px;
      box-sizing: border-box;
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      background: transparent;
      color: var(--text);
      font-size: 0.86rem;
      text-decoration: none;
      transition:
        transform 0.25s,
        border-color 0.25s,
        box-shadow 0.25s;
    }
    .tile {
      display: grid;
      place-items: center;
      flex-shrink: 0;
      width: 34px;
      height: 34px;
      border-radius: 10px;
      color: var(--brand-white);
      background: var(--brand-wine);
      transition: transform 0.3s cubic-bezier(0.34, 1.56, 0.64, 1);
    }
    .tile mat-icon {
      width: 17px;
      height: 17px;
      font-size: 17px;
    }
    :host-context(html.dark) .tile {
      background: var(--brand-rose);
    }
    a:is(:hover, :focus-visible) {
      transform: translateY(-2px);
      border-color: var(--brand-rose);
      box-shadow: 0 6px 14px color-mix(in srgb, var(--brand-wine) 18%, transparent);
    }
    a:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 2px;
    }
    a:is(:hover, :focus-visible) .tile {
      transform: scale(1.12) rotate(-6deg);
    }
    @media (prefers-reduced-motion: reduce) {
      a,
      .tile {
        transition: none;
      }
    }
  `,
})
export class QuickAccessComponent {
  readonly role = input.required<Role>();
  /** بلا رابط اللوحة نفسها. */
  protected readonly items = computed(() => (SIDEBAR_ITEMS[this.role()] ?? []).slice(1));
}
