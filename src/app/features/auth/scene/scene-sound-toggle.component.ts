import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { TranslatePipe } from '@ngx-translate/core';
import { SceneSoundService } from '../../../core/services/scene-sound.service';

/** زر تشغيل/إطفاء صوت الشاحنة، بجانب مبدّلي اللغة والثيم. */
@Component({
  selector: 'app-scene-sound-toggle',
  imports: [MatButtonModule, MatIconModule, MatTooltipModule, TranslatePipe],
  template: `
    @let on = sound.enabled();
    @let label = (on ? 'authScene.soundOff' : 'authScene.soundOn') | translate;
    <button
      mat-icon-button
      type="button"
      (click)="sound.toggle()"
      [matTooltip]="label"
      [attr.aria-label]="label"
      [attr.aria-pressed]="on"
    >
      <mat-icon>{{ on ? 'volume_up' : 'volume_off' }}</mat-icon>
    </button>
  `,
})
export class SceneSoundToggleComponent {
  protected readonly sound = inject(SceneSoundService);
}
