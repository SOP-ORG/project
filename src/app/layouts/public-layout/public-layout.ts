import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { AiAssistantWidget } from '../../shared/components/ai-assistant/ai-assistant.widget';
import { FooterComponent } from '../../shared/components/footer/footer.component';
import { NavbarComponent } from '../../shared/components/navbar/navbar.component';

/** قالب الصفحات العامة وحساب العميل: Navbar + المحتوى + Footer + المساعد العائم. */
@Component({
  selector: 'app-public-layout',
  imports: [RouterOutlet, NavbarComponent, FooterComponent, AiAssistantWidget],
  template: `
    <app-navbar />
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
