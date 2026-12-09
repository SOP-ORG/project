import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { AiAssistantWidget } from '../../shared/components/ai-assistant/ai-assistant.widget';
import { FooterComponent } from '../../shared/components/footer/footer.component';
import { PublicNavbarComponent } from '../../shared/components/public-navbar/public-navbar.component';

/** قالب الصفحات العامة وحساب العميل: Navbar + المحتوى + Footer + المساعد العائم. */
@Component({
  selector: 'app-public-layout',
  imports: [RouterOutlet, PublicNavbarComponent, FooterComponent, AiAssistantWidget],
  template: `
    <app-public-navbar />
    <main class="content">
      <router-outlet />
    </main>
    <app-footer />
    <app-ai-assistant />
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
export class PublicLayout {}
