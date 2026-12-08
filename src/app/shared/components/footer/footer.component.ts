import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { PUBLIC_NAV_LINKS } from '../navbar/navbar.component';

/** الروابط ومعلومات التواصل. */
@Component({
  selector: 'app-footer',
  imports: [RouterLink, TranslatePipe],
  template: `
    <footer class="footer">
      <div class="container grid">
        <div>
          <strong class="brand">{{ 'app.name' | translate }}</strong>
          <p class="muted">{{ 'app.tagline' | translate }}</p>
        </div>
        <nav>
          <h3>{{ 'footer.explore' | translate }}</h3>
          @for (link of links; track link.path) {
            <a [routerLink]="link.path">{{ link.label | translate }}</a>
          }
        </nav>
        <nav>
          <h3>{{ 'footer.company' | translate }}</h3>
          <a routerLink="/about">{{ 'nav.about' | translate }}</a>
          <a routerLink="/contact">{{ 'nav.contact' | translate }}</a>
        </nav>
      </div>
      <p class="container rights muted">© {{ year }} · {{ 'footer.rights' | translate }}</p>
    </footer>
  `,
  styles: `
    .footer {
      margin-block-start: 48px;
      padding-block: 32px 16px;
      background: var(--surface);
      border-block-start: 1px solid var(--border);
    }
    .grid {
      display: grid;
      grid-template-columns: 2fr 1fr 1fr;
      gap: 24px;
    }
    .brand {
      color: var(--primary);
      font-size: 1.1rem;
    }
    h3 {
      margin: 0 0 8px;
      font-size: 0.95rem;
    }
    nav {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    nav a {
      color: var(--text);
      text-decoration: none;
    }
    nav a:hover {
      color: var(--primary);
    }
    .rights {
      margin-block: 24px 0;
      font-size: 0.85rem;
    }
    @media (max-width: 700px) {
      .grid {
        grid-template-columns: 1fr;
      }
    }
  `,
})
export class FooterComponent {
  protected readonly links = PUBLIC_NAV_LINKS;
  protected readonly year = new Date().getFullYear();
}
