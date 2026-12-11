import { Component, computed, inject, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { LanguageService } from '../../../core/services/language.service';
import { ThemeService } from '../../../core/services/theme.service';
import { AuthSceneComponent } from './auth-scene.component';
import { loginScene, registrationScene, type SceneCargo, type SceneState } from './scene-state';

/** Development-only scene review harness. Never connected to auth forms. */
@Component({
  selector: 'app-auth-scene-preview',
  imports: [AuthSceneComponent, TranslatePipe],
  template: ` <main>
    <header>
      <h1>{{ 'authScene.preview.title' | translate }}</h1>
      <p>{{ 'authScene.preview.note' | translate }}</p>
    </header>
    <div class="tools">
      <button type="button" (click)="language.toggle()">
        {{ 'settings.language' | translate }}
      </button>
      <button type="button" (click)="theme.toggle()">
        {{ 'authScene.preview.theme' | translate }}
      </button>
      <label
        >{{ 'auth.accountType' | translate
        }}<select [value]="cargo()" (change)="cargo.set($any($event.target).value)">
          @for (role of roles; track role) {
            <option [value]="role">{{ 'role.' + role | translate }}</option>
          }
        </select></label
      >
      @for (mode of modes; track mode) {
        <button type="button" [attr.aria-pressed]="pose() === mode" (click)="pose.set(mode)">
          {{ 'authScene.preview.' + mode | translate }}
        </button>
      }
    </div>
    <div class="preview-frame"><app-auth-scene [state]="snapshot()" [cargo]="cargo()" /></div>
  </main>`,
  styles: `
    :host {
      display: block;
      min-height: 100vh;
      background: var(--bg);
      color: var(--text);
      padding: 24px;
      box-sizing: border-box;
    }
    main {
      max-width: 1120px;
      margin: auto;
    }
    h1 {
      margin: 0;
      font-size: 26px;
    }
    p {
      color: var(--muted);
      line-height: 1.7;
    }
    .tools {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
      margin-block: 20px;
    }
    button,
    select {
      font: inherit;
      min-height: 44px;
      padding: 8px 14px;
      background: var(--surface);
      color: var(--text);
      border: 1px solid var(--field-border);
      border-radius: 8px;
      cursor: pointer;
    }
    button[aria-pressed='true'] {
      background: var(--primary);
      color: var(--on-primary);
    }
    label {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    button:focus-visible,
    select:focus-visible {
      outline: 2px solid var(--focus-color);
      outline-offset: 3px;
    }
    .preview-frame {
      width: min(100%, 780px);
      aspect-ratio: 5/4;
      border: 1px solid var(--border);
      border-radius: 16px;
      overflow: clip;
      margin-inline: auto;
    }
    @media (max-width: 540px) {
      :host {
        padding: 12px;
      }
      .preview-frame {
        min-height: 360px;
      }
      h1 {
        font-size: 22px;
      }
    }
  `,
})
export class AuthScenePreviewComponent {
  protected readonly language = inject(LanguageService);
  protected readonly theme = inject(ThemeService);
  protected readonly roles: SceneCargo[] = [
    'Customer',
    'Company',
    'ServiceProvider',
    'DeliveryCompany',
  ];
  protected readonly modes = ['waiting', 'closed', 'stored', 'unloaded'] as const;
  protected readonly cargo = signal<SceneCargo>('Customer');
  protected readonly pose = signal<(typeof this.modes)[number]>('waiting');
  protected readonly snapshot = computed<SceneState>(() =>
    this.pose() === 'waiting'
      ? loginScene()
      : this.pose() === 'unloaded'
        ? registrationScene({
            role: this.cargo(),
            account: {
              fullName: false,
              email: false,
              phone: false,
              password: false,
              confirm: false,
              passwordsMatch: false,
            },
          })
        : loginScene({
            email: 'preview@example.com',
            emailValid: true,
            passwordFocused: this.pose() === 'stored',
          }),
  );
}
