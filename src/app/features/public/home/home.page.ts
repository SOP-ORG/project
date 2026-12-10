import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';

interface Category {
  key: string;
  icon: string;
  link: string;
}

/** الرئيسية: بطل مع بحث، التصنيفات، كيف يعمل، التوصيل، ودعوة للشركات. هوية Rattiva. */
@Component({
  selector: 'app-home-page',
  imports: [FormsModule, MatButtonModule, MatIconModule, RouterLink, TranslatePipe],
  template: `
    <section class="hero">
      <div class="container hero-grid">
        <div class="copy">
          <span class="eyebrow">{{ 'home.eyebrow' | translate }}</span>
          <h1>{{ 'home.title' | translate }}</h1>
          <p class="lead">{{ 'home.subtitle' | translate }}</p>
          <form class="search" (ngSubmit)="search()">
            <mat-icon aria-hidden="true">search</mat-icon>
            <input
              name="q"
              [(ngModel)]="query"
              [placeholder]="'home.searchPlaceholder' | translate"
              [attr.aria-label]="'home.searchPlaceholder' | translate"
            />
            <button mat-flat-button type="submit">{{ 'home.search' | translate }}</button>
          </form>
          <div class="actions">
            <a mat-stroked-button routerLink="/products">{{ 'home.browseProducts' | translate }}</a>
            <a mat-stroked-button routerLink="/services">{{ 'home.browseServices' | translate }}</a>
          </div>
        </div>
        <aside class="event-card" aria-hidden="true">
          <span class="chip">{{ 'home.cardChip' | translate }}</span>
          <h2>{{ 'home.cardTitle' | translate }}</h2>
          <p><mat-icon>event</mat-icon>{{ 'home.cardDate' | translate }}</p>
          <p><mat-icon>location_on</mat-icon>{{ 'home.cardPlace' | translate }}</p>
          <div class="bar"><span></span></div>
          <small>{{ 'home.cardBudget' | translate }}</small>
        </aside>
      </div>
    </section>

    <section class="container block">
      <h2>{{ 'home.categoriesTitle' | translate }}</h2>
      <div class="cats">
        @for (c of categories; track c.key) {
          <a class="cat" [routerLink]="c.link">
            <mat-icon>{{ c.icon }}</mat-icon>
            <b>{{ 'home.cat_' + c.key | translate }}</b>
            <span class="muted">{{ 'home.cat_' + c.key + '_d' | translate }}</span>
          </a>
        }
      </div>
    </section>

    <section class="steps-wrap">
      <div class="container block">
        <h2>{{ 'home.howTitle' | translate }}</h2>
        <ol class="steps">
          @for (n of [1, 2, 3, 4]; track n) {
            <li>
              <span class="num">{{ n }}</span>
              <b>{{ 'home.step' + n | translate }}</b>
              <span class="muted">{{ 'home.step' + n + '_d' | translate }}</span>
            </li>
          }
        </ol>
      </div>
    </section>

    <section class="container block trust">
      <div class="panel">
        <mat-icon>local_shipping</mat-icon>
        <h3>{{ 'home.deliveryTitle' | translate }}</h3>
        <p class="muted">{{ 'home.deliveryText' | translate }}</p>
      </div>
      <div class="panel">
        <mat-icon>verified_user</mat-icon>
        <h3>{{ 'home.trustTitle' | translate }}</h3>
        <p class="muted">{{ 'home.trustText' | translate }}</p>
      </div>
    </section>

    <section class="container block">
      <div class="cta">
        <div>
          <h2>{{ 'home.ctaTitle' | translate }}</h2>
          <p>{{ 'home.ctaText' | translate }}</p>
        </div>
        <a mat-flat-button class="gold" routerLink="/register">{{
          'home.ctaButton' | translate
        }}</a>
      </div>
    </section>
  `,
  styles: `
    .hero {
      padding-block: 64px;
      background: linear-gradient(180deg, var(--primary-soft), var(--bg));
    }
    .hero-grid {
      display: grid;
      grid-template-columns: 1.2fr 1fr;
      gap: 40px;
      align-items: center;
    }
    .eyebrow {
      color: var(--accent-ink);
      font-weight: 600;
    }
    h1 {
      margin: 8px 0 16px;
      font-size: clamp(1.9rem, 4vw, 2.8rem);
      line-height: 1.25;
      font-weight: 600;
    }
    .lead {
      max-width: 560px;
      margin: 0;
      color: var(--muted);
      font-size: 1.1rem;
      line-height: 1.7;
    }
    .search {
      display: flex;
      align-items: center;
      gap: 8px;
      max-width: 560px;
      margin-block-start: 24px;
      padding: 6px 12px;
      background: var(--surface);
      border: 1px solid var(--field-border);
      border-radius: var(--radius);
    }
    .search input {
      flex: 1;
      min-width: 0;
      border: 0;
      outline: 0;
      background: transparent;
      color: var(--text);
      font: inherit;
      padding-block: 10px;
    }
    .search:focus-within {
      outline: 2px solid var(--primary);
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
      margin-block-start: 16px;
    }
    .event-card {
      display: grid;
      gap: 8px;
      padding: 24px;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-lg);
      box-shadow: 0 12px 32px color-mix(in srgb, var(--on-plate) 12%, transparent);
    }
    .event-card h2 {
      margin: 0;
      font-size: 1.4rem;
    }
    .event-card p {
      display: flex;
      align-items: center;
      gap: 8px;
      margin: 0;
      color: var(--muted);
    }
    .chip {
      justify-self: start;
      padding: 2px 12px;
      border-radius: 999px;
      background: var(--primary-soft);
      color: var(--primary);
      font-size: 0.85rem;
      font-weight: 600;
    }
    .bar {
      height: 8px;
      margin-block-start: 8px;
      border-radius: 999px;
      background: var(--neutral-soft);
      overflow: hidden;
    }
    .bar span {
      display: block;
      width: 62%;
      height: 100%;
      background: var(--accent);
    }
    .block {
      padding-block: 48px;
    }
    .block h2 {
      margin: 0 0 24px;
      font-size: 1.6rem;
      font-weight: 600;
    }
    .cats {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
      gap: 16px;
    }
    .cat {
      display: grid;
      gap: 6px;
      padding: 20px;
      color: var(--text);
      text-decoration: none;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-lg);
      transition:
        border-color 0.15s,
        transform 0.15s;
    }
    .cat:hover,
    .cat:focus-visible {
      border-color: var(--primary);
      transform: translateY(-2px);
    }
    .cat mat-icon {
      color: var(--primary);
    }
    .steps-wrap {
      background: var(--surface);
      border-block: 1px solid var(--border);
    }
    .steps {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 24px;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .steps li {
      display: grid;
      gap: 6px;
      align-content: start;
    }
    .num {
      display: grid;
      place-items: center;
      width: 36px;
      height: 36px;
      border-radius: 50%;
      background: var(--primary);
      color: var(--on-primary);
      font-weight: 600;
    }
    .trust {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
      gap: 16px;
    }
    .panel {
      padding: 24px;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius-lg);
    }
    .panel mat-icon {
      color: var(--accent-ink);
    }
    .panel h3 {
      margin: 8px 0;
    }
    .panel p {
      margin: 0;
      line-height: 1.7;
    }
    .cta {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      padding: 32px;
      background: var(--primary);
      color: var(--on-primary);
      border-radius: var(--radius-lg);
    }
    .cta h2 {
      margin: 0 0 6px;
    }
    .cta p {
      margin: 0;
      opacity: 0.9;
    }
    .gold {
      --mat-button-filled-container-color: var(--accent);
      --mat-button-filled-label-text-color: var(--on-accent);
    }
    @media (max-width: 800px) {
      .hero-grid {
        grid-template-columns: 1fr;
      }
    }
  `,
})
export class HomePage {
  private readonly router = inject(Router);
  protected readonly query = signal('');
  protected readonly categories: Category[] = [
    { key: 'products', icon: 'inventory_2', link: '/products' },
    { key: 'services', icon: 'business_center', link: '/services' },
    { key: 'venues', icon: 'apartment', link: '/venues' },
    { key: 'catering', icon: 'restaurant', link: '/catering' },
    { key: 'packages', icon: 'redeem', link: '/packages' },
  ];

  protected search(): void {
    const q = this.query().trim();
    void this.router.navigate(['/search'], q ? { queryParams: { q } } : {});
  }
}
