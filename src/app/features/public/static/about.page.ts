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
      font-size: var(--fs-lg);
      color: var(--muted);
      max-width: 70ch;
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr));
      gap: var(--space-4);
      margin: var(--space-6) 0;
    }
    article {
      padding: var(--space-5);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--surface);
    }
    article mat-icon {
      color: var(--primary);
    }
    h2 {
      font-size: var(--fs-lg);
      margin: var(--space-2) 0 var(--space-1);
    }
    article p {
      margin: 0;
      color: var(--muted);
    }
    .cta {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-3);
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
