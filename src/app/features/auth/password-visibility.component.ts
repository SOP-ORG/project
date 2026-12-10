import { Component, input, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';

@Component({
  selector: 'app-password-visibility',
  imports: [MatIconModule, TranslatePipe],
  template: `
    <button
      type="button"
      [attr.aria-label]="
        (visible() ? 'authDesign.hidePassword' : 'authDesign.showPassword') | translate
      "
      [attr.aria-controls]="field().id"
      (click)="toggle()"
    >
      <mat-icon aria-hidden="true">{{ visible() ? 'visibility_off' : 'visibility' }}</mat-icon>
    </button>
  `,
  styles: `
    button {
      display: grid;
      width: 44px;
      height: 44px;
      place-items: center;
      border: 0;
      border-radius: 10px;
      background: transparent;
      color: var(--muted);
      cursor: pointer;
    }

    button:hover {
      color: var(--accent-ink);
    }
    button:focus-visible {
      outline: 2px solid var(--accent-ink);
      outline-offset: -4px;
    }
    mat-icon {
      width: 19px;
      height: 19px;
      font-size: 19px;
    }
  `,
})
export class PasswordVisibilityComponent {
  readonly field = input.required<HTMLInputElement>();
  protected readonly visible = signal(false);

  protected toggle(): void {
    const visible = !this.visible();
    this.field().type = visible ? 'text' : 'password';
    this.visible.set(visible);
  }
}
