import { Component } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';

@Component({
  selector: 'app-not-found-page',
  imports: [MatButtonModule, RouterLink, TranslatePipe],
  template: `
    <section class="container page">
      <p class="code">404</p>
      <h1>{{ 'notFound.title' | translate }}</h1>
      <p class="muted">{{ 'notFound.body' | translate }}</p>
      <a mat-flat-button routerLink="/">{{ 'common.backHome' | translate }}</a>
    </section>
  `,
  styles: `
    .page {
      padding-block: 72px;
      text-align: center;
    }
    .code {
      margin: 0;
      font-size: 4rem;
      font-weight: 800;
      color: var(--primary);
    }
  `,
})
export class NotFoundPage {}
