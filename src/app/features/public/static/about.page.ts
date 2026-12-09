import { Component } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';

/** من نحن: فكرة المنصّة وما تقدّمه لكل دور. [الدليل: /about] */
@Component({
  selector: 'app-about-page',
  imports: [RouterLink, MatButtonModule, MatIconModule, TranslatePipe],
  template: `
    <section class="container page">
      <h1>{{ 'about.title' | translate }}</h1>
      <p class="lead">{{ 'about.lead' | translate }}</p>
      <div class="grid">
        @for (b of blocks; track b.key) {
          <article>
            <mat-icon>{{ b.icon }}</mat-icon>
            <h2>{{ 'about.' + b.key + '.title' | translate }}</h2>
            <p>{{ 'about.' + b.key + '.text' | translate }}</p>
          </article>
        }
      </div>
      <div class="cta">
        <a mat-flat-button routerLink="/products">{{ 'about.browse' | translate }}</a>
        <a mat-stroked-button routerLink="/register">{{ 'nav.register' | translate }}</a>
        <a mat-button routerLink="/contact">{{ 'nav.contact' | translate }}</a>
      </div>
    </section>
  `,
  styles: `
    .lead {
      font-size: 1.1rem;
      color: var(--muted);
      max-width: 70ch;
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
      gap: 16px;
      margin: 24px 0;
    }
    article {
      padding: 18px;
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--surface);
    }
    article mat-icon {
      color: var(--primary);
    }
    h2 {
      font-size: 1.1rem;
      margin: 8px 0 4px;
    }
    article p {
      margin: 0;
      color: var(--muted);
    }
    .cta {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
    }
  `,
})
export class AboutPage {
  protected readonly blocks = [
    { key: 'customers', icon: 'celebration' },
    { key: 'companies', icon: 'inventory_2' },
    { key: 'providers', icon: 'room_service' },
    { key: 'ai', icon: 'auto_awesome' },
  ];
}
