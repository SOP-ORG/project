import { Component, ElementRef, inject, viewChild } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TranslatePipe } from '@ngx-translate/core';
import { ThemeService } from '../../../core/services/theme.service';

/** Angular equivalent of AnimatedThemeToggler, shared by every existing theme button. */
@Component({
  selector: 'app-theme-toggle',
  imports: [MatButtonModule, MatIconModule, MatTooltipModule, TranslatePipe],
  template: `
    @let dark = theme.theme() === 'dark';
    @let label = (dark ? 'settings.light' : 'settings.dark') | translate;
    <button
      #toggleButton
      mat-icon-button
      type="button"
      class="theme-toggle"
      (click)="toggle()"
      [matTooltip]="label"
      [attr.aria-label]="label"
    >
      <span class="theme-icons" [class.is-dark]="dark" aria-hidden="true">
        <mat-icon class="theme-icon moon">dark_mode</mat-icon>
        <mat-icon class="theme-icon sun">light_mode</mat-icon>
      </span>
    </button>
  `,
  styleUrl: './theme-toggle.component.scss',
})
export class ThemeToggleComponent {
  protected readonly theme = inject(ThemeService);
  private readonly button = viewChild.required<unknown, ElementRef<HTMLButtonElement>>(
    'toggleButton',
    {
      read: ElementRef,
    },
  );

  protected toggle(): void {
    void this.theme.toggleFrom(this.button().nativeElement);
  }
}
