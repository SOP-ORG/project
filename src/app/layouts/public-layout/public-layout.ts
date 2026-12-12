import { Component, inject } from '@angular/core';
import { isActive, Router, RouterOutlet } from '@angular/router';
import { AiAssistantWidget } from '../../shared/components/ai-assistant/ai-assistant.widget';
import { SharedCartBannerComponent } from '../../shared/components/shared-cart/shared-cart-banner.component';
import { FooterComponent } from '../../shared/components/footer/footer.component';
import { PublicNavbarComponent } from '../../shared/components/public-navbar/public-navbar.component';

/** قالب الصفحات العامة وحساب العميل: Navbar + المحتوى + Footer + المساعد العائم. */
@Component({
  selector: 'app-public-layout',
  imports: [
    RouterOutlet,
    PublicNavbarComponent,
    FooterComponent,
    AiAssistantWidget,
    SharedCartBannerComponent,
  ],
  template: `
    <app-shared-cart-banner />
    @if (!login() && !register() && !recovery()) {
      <app-public-navbar />
    }
    <main class="content">
      <router-outlet />
    </main>
    @if (!login() && !register() && !recovery()) {
      <app-footer />
      @defer (on idle) {
        <app-ai-assistant />
      }
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      min-height: 100vh;
    }
    .content {
      flex: 1;
    }
  `,
})
export class PublicLayout {
  private readonly router = inject(Router);
  private readonly match = {
    paths: 'exact',
    queryParams: 'ignored',
    fragment: 'ignored',
    matrixParams: 'ignored',
  } as const;
  protected readonly login = isActive('/login', this.router, this.match);
  protected readonly register = isActive('/register', this.router, this.match);
  protected readonly recovery = isActive('/forgot-password', this.router, this.match);
}
