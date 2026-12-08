import { Component } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';

/** الرئيسية: نسخة أولية. يبنيها العضو 5 كاملة (المرحلة 3). */
@Component({
  selector: 'app-home-page',
  imports: [MatButtonModule, RouterLink, TranslatePipe],
  template: `
    <section class="hero">
      <div class="container">
        <h1>{{ 'home.title' | translate }}</h1>
        <p class="muted">{{ 'home.subtitle' | translate }}</p>
        <div class="actions">
          <a mat-flat-button routerLink="/products">{{ 'home.browseProducts' | translate }}</a>
          <a mat-stroked-button routerLink="/services">{{ 'home.browseServices' | translate }}</a>
        </div>
      </div>
    </section>
  `,
  styles: `
    .hero {
      padding-block: 80px;
      background: var(--surface);
      border-block-end: 1px solid var(--border);
    }
    h1 {
      max-width: 720px;
      margin: 0 0 16px;
      font-size: clamp(1.8rem, 4vw, 2.6rem);
      line-height: 1.25;
    }
    p {
      max-width: 640px;
      font-size: 1.1rem;
      line-height: 1.7;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
      margin-block-start: 24px;
    }
  `,
})
export class HomePage {}
