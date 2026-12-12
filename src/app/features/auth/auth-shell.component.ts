import { Component, contentChild } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import {
  LanguageSwitcherComponent,
  ThemeToggleComponent,
} from '../../shared/components/switchers/switchers';
import { TranslatePipe } from '@ngx-translate/core';
import { AuthSceneComponent } from './scene/auth-scene.component';
import { SceneSoundToggleComponent } from './scene/scene-sound-toggle.component';

@Component({
  selector: 'app-auth-shell',
  imports: [
    MatIconModule,
    TranslatePipe,
    RouterLink,
    LanguageSwitcherComponent,
    ThemeToggleComponent,
    SceneSoundToggleComponent,
  ],
  template: `
    <header class="masthead">
      <a class="brand" routerLink="/" [attr.aria-label]="'nav.brandAlt' | translate"
        ><img src="images/rattiva-logo.png" width="102" height="40" alt=""
      /></a>
      <div class="tools">
        <a class="home-link" routerLink="/"
          ><mat-icon class="flip">arrow_back</mat-icon>{{ 'authDesign.backHome' | translate }}</a
        >@if (scene()) {
          <app-scene-sound-toggle />
        }<app-language-switcher /><app-theme-toggle />
      </div>
    </header>
    <div class="spread" [class.with-scene]="scene()">
      <div class="form-pane">
        <div class="form-content"><ng-content /></div>
      </div>
      <aside
        class="showcase"
        [class.has-scene]="scene()"
        [attr.aria-labelledby]="scene() ? null : 'showcase-title'"
        [attr.aria-hidden]="scene() ? 'true' : null"
      >
        <ng-content select="[authScene]" />
        @if (!scene()) {
          <img class="venue" src="images/rattiva-courtyard.webp" alt="" fetchpriority="high" />
          <div class="caption">
            <h2 id="showcase-title">{{ 'authDesign.scene' | translate }}</h2>
            <p>{{ 'authDesign.services' | translate }}</p>
            <ul>
              <li><mat-icon>auto_awesome</mat-icon>{{ 'authDesign.ai' | translate }}</li>
              <li><mat-icon>location_city</mat-icon>{{ 'nav.venues' | translate }}</li>
              <li><mat-icon>speaker</mat-icon>{{ 'nav.products' | translate }}</li>
              <li><mat-icon>restaurant</mat-icon>{{ 'nav.catering' | translate }}</li>
            </ul>
          </div>
        }
      </aside>
    </div>
  `,
  styleUrls: ['./auth-shell.component.scss', './auth-utilities.scss'],
})
export class AuthShellComponent {
  protected readonly scene = contentChild(AuthSceneComponent);
}
