import { Component, inject, input } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TranslatePipe } from '@ngx-translate/core';
import { CurrencyService } from '../../../core/services/currency.service';
import { LanguageService } from '../../../core/services/language.service';
import { ThemeService } from '../../../core/services/theme.service';

/** مبدّل اللغة: يقلب بين العربية والإنجليزية. */
@Component({
  selector: 'app-language-switcher',
  imports: [MatButtonModule, MatIconModule, MatTooltipModule, TranslatePipe],
  template: `
    <button
      mat-button
      (click)="language.toggle()"
      [matTooltip]="'settings.language' | translate"
      [attr.aria-label]="'settings.language' | translate"
    >
      @if (compact()) {
        <mat-icon>translate</mat-icon>
      } @else {
        {{ (language.lang() === 'ar' ? 'settings.lang_en' : 'settings.lang_ar') | translate }}
      }
    </button>
  `,
})
export class LanguageSwitcherComponent {
  readonly compact = input(false);
  protected readonly language = inject(LanguageService);
}

/** مبدّل العملة: قائمة بالعملات من الجدول الثابت. */
@Component({
  selector: 'app-currency-switcher',
  imports: [MatButtonModule, MatMenuModule, MatTooltipModule, TranslatePipe],
  template: `
    <button
      mat-button
      [matMenuTriggerFor]="menu"
      [matTooltip]="'settings.currency' | translate"
      [attr.aria-label]="'settings.currency' | translate"
    >
      {{ currency.currency() }}
    </button>
    <mat-menu #menu="matMenu">
      @for (code of currency.currencies; track code) {
        <button mat-menu-item (click)="currency.setCurrency(code)">
          <strong>{{ code }}</strong>&nbsp;· {{ 'currency.' + code | translate }}
        </button>
      }
    </mat-menu>
  `,
})
export class CurrencySwitcherComponent {
  protected readonly currency = inject(CurrencyService);
}

/** مبدّل الوضع المضيء والداكن. */
@Component({
  selector: 'app-theme-toggle',
  imports: [MatButtonModule, MatIconModule, MatTooltipModule, TranslatePipe],
  template: `
    @let label = (theme.theme() === 'dark' ? 'settings.light' : 'settings.dark') | translate;
    <button mat-icon-button (click)="theme.toggle()" [matTooltip]="label" [attr.aria-label]="label">
      <mat-icon>{{ theme.theme() === 'dark' ? 'light_mode' : 'dark_mode' }}</mat-icon>
    </button>
  `,
})
export class ThemeToggleComponent {
  protected readonly theme = inject(ThemeService);
}
