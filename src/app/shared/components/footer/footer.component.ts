import { DOCUMENT } from '@angular/common';
import { Component, computed, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { AuthService, homeRouteFor } from '../../../core/services/auth.service';
import { CONTACT_EMAIL } from '../../../core/utils/contact';
import { PUBLIC_NAV_LINKS } from '../navbar/navbar.component';

/**
 * الفوتر العام: شريط دعوة حسب حالة الزائر، ثم الهوية والروابط، ثم الحقوق.
 * الزائر يُدعى للانضمام كشريك، والعميل المسجَّل لتخطيط فعالية، والأدوار التجارية لا ترى الشريط.
 */
@Component({
  selector: 'app-footer',
  imports: [RouterLink, TranslatePipe, MatButtonModule, MatIconModule],
  template: `
    <footer class="footer">
      <div class="container">
        @if (cta(); as c) {
          <section class="cta">
            <span class="cta-icon"
              ><mat-icon>{{ c.icon }}</mat-icon></span
            >
            <div class="cta-text">
              <h2>{{ c.title | translate }}</h2>
              <p>{{ c.text | translate }}</p>
            </div>
            <div class="cta-actions">
              <a mat-flat-button [routerLink]="c.primary.link">{{ c.primary.label | translate }}</a>
              <a mat-stroked-button [routerLink]="c.secondary.link">{{
                c.secondary.label | translate
              }}</a>
            </div>
          </section>
        }

        <div class="grid">
          <div class="about">
            <a routerLink="/" class="brand">
              <span class="logo"><mat-icon>celebration</mat-icon></span>
              {{ 'app.name' | translate }}
            </a>
            <p>{{ 'app.tagline' | translate }}</p>
            <ul class="trust">
              <li><mat-icon>verified_user</mat-icon>{{ 'footer.trust.verified' | translate }}</li>
              <li><mat-icon>lock</mat-icon>{{ 'footer.trust.secure' | translate }}</li>
              <li><mat-icon>local_shipping</mat-icon>{{ 'footer.trust.tracking' | translate }}</li>
            </ul>
          </div>

          <nav [attr.aria-label]="'footer.explore' | translate">
            <h3>{{ 'footer.explore' | translate }}</h3>
            @for (link of links; track link.path) {
              <a [routerLink]="link.path">{{ link.label | translate }}</a>
            }
          </nav>

          <nav [attr.aria-label]="'footer.plan' | translate">
            <h3>{{ 'footer.plan' | translate }}</h3>
            <a routerLink="/events">{{ 'nav.myEvents' | translate }}</a>
            <a routerLink="/me/rfqs/new">{{ 'footer.requestQuote' | translate }}</a>
            <a routerLink="/ai">{{ 'ai.hub.title' | translate }}</a>
            <a routerLink="/search">{{ 'footer.search' | translate }}</a>
          </nav>

          <nav [attr.aria-label]="'footer.company' | translate">
            <h3>{{ 'footer.company' | translate }}</h3>
            <a routerLink="/about">{{ 'nav.about' | translate }}</a>
            <a routerLink="/contact">{{ 'nav.contact' | translate }}</a>
            @if (home(); as h) {
              <a [routerLink]="h">{{ 'nav.dashboard' | translate }}</a>
            } @else {
              <a routerLink="/register">{{ 'nav.register' | translate }}</a>
              <a routerLink="/login">{{ 'nav.login' | translate }}</a>
            }
            <a class="mail" [href]="'mailto:' + email"><mat-icon>mail</mat-icon>{{ email }}</a>
          </nav>
        </div>

        <div class="bottom">
          <p>© {{ year }} {{ 'app.name' | translate }} · {{ 'footer.rights' | translate }}</p>
          <button type="button" class="top" (click)="toTop()">
            {{ 'footer.backToTop' | translate }}<mat-icon>arrow_upward</mat-icon>
          </button>
        </div>
      </div>
    </footer>
  `,
  styleUrl: './footer.component.scss',
})
export class FooterComponent {
  private readonly auth = inject(AuthService);
  private readonly doc = inject(DOCUMENT);

  protected readonly links = PUBLIC_NAV_LINKS;
  protected readonly year = new Date().getFullYear();
  protected readonly email = CONTACT_EMAIL;

  /** لوحة التحكم للأدوار التجارية؛ العميل يصل لحسابه من القائمة العلوية. */
  protected readonly home = computed(() => {
    const role = this.auth.role();
    return role && role !== 'Customer' ? homeRouteFor(role) : null;
  });

  protected readonly cta = computed(() => {
    const role = this.auth.role();
    if (!role)
      return {
        icon: 'storefront',
        title: 'footer.join.title',
        text: 'footer.join.text',
        primary: { link: '/register', label: 'nav.register' },
        secondary: { link: '/contact', label: 'nav.contact' },
      };
    if (role === 'Customer')
      return {
        icon: 'celebration',
        title: 'footer.planCta.title',
        text: 'footer.planCta.text',
        primary: { link: '/events/new', label: 'footer.planCta.start' },
        secondary: { link: '/ai', label: 'ai.hub.title' },
      };
    return null;
  });

  protected toTop(): void {
    this.doc.defaultView?.scrollTo({ top: 0, behavior: 'smooth' });
  }
}
