import { Component } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import {
  LanguageSwitcherComponent,
  ThemeToggleComponent,
} from '../../shared/components/switchers/switchers';
import { TranslatePipe } from '@ngx-translate/core';

@Component({
  selector: 'app-auth-shell',
  imports: [
    MatIconModule,
    TranslatePipe,
    RouterLink,
    LanguageSwitcherComponent,
    ThemeToggleComponent,
  ],
  template: `
    <header class="masthead">
      <a class="brand" routerLink="/" [attr.aria-label]="'nav.brandAlt' | translate"
        ><img src="images/rattiva-logo.png" width="102" height="40" alt=""
      /></a>
      <div class="tools">
        <a class="home-link" routerLink="/"
          ><mat-icon class="flip">arrow_back</mat-icon>{{ 'authDesign.backHome' | translate }}</a
        ><app-language-switcher /><app-theme-toggle />
      </div>
    </header>
    <div class="spread">
      <div class="form-pane">
        <div class="form-content"><ng-content /></div>
      </div>
      <aside class="showcase" aria-labelledby="showcase-title">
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
      </aside>
    </div>
    <footer class="legal">
      <button type="button" (click)="privacy.showModal()">
        {{ 'authDesign.accountPrivacy' | translate }}
      </button>
      <button type="button" (click)="rights.showModal()">
        {{ 'authDesign.rights' | translate }}
      </button>
    </footer>
    <dialog #privacy aria-labelledby="privacy-title">
      <h2 id="privacy-title">{{ 'authDesign.accountPrivacy' | translate }}</h2>
      <p>{{ 'authDesign.privacyInfo' | translate }}</p>
      <button type="button" (click)="privacy.close()">{{ 'common.close' | translate }}</button>
    </dialog>
    <dialog #rights aria-labelledby="rights-title">
      <h2 id="rights-title">{{ 'authDesign.rights' | translate }}</h2>
      <p>© Rattiva · {{ 'footer.rights' | translate }}</p>
      <button type="button" (click)="rights.close()">{{ 'common.close' | translate }}</button>
    </dialog>
  `,
  styleUrls: ['./auth-shell.component.scss', './auth-utilities.scss'],
})
export class AuthShellComponent {}
