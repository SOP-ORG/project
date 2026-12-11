import { Component, DestroyRef, inject, input, output, signal } from '@angular/core';
import { VoiceFillDirective } from '../../../shared/components/voice-fill/voice-fill.directive';
import { VoiceFillComponent } from '../../../shared/components/voice-fill/voice-fill.component';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { TranslatePipe } from '@ngx-translate/core';
import { Subscription } from 'rxjs';
import { AiOwnerService } from '../../../core/services/ai-owner.service';
import { aiErrorKey } from '../../../core/services/ai.service';
import {
  normalizePackageDraft,
  PackageCandidate,
  PackageDraft,
} from '../../../core/utils/ai-package.utils';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';

@Component({
  selector: 'app-package-builder',
  imports: [VoiceFillDirective, VoiceFillComponent, FormsModule, MatButtonModule, TranslatePipe, MoneyPipe],
  template: `
    <section appVoiceFill class="builder">
      <app-voice-fill />
      <h3>{{ 'ai.packageBuilder.title' | translate }}</h3>
      <p>{{ 'ai.packageBuilder.hint' | translate }}</p>
      <label
        >{{ 'ai.packageBuilder.notes' | translate
        }}<textarea
          rows="2"
          maxlength="600"
          [(ngModel)]="notes"
          [ngModelOptions]="{ standalone: true }"
        ></textarea>
      </label>
      <div class="actions">
        <button
          mat-stroked-button
          type="button"
          [disabled]="busy() || !candidates().length || !(attendees() > 0)"
          (click)="generate()"
        >
          {{ 'ai.packageBuilder.generate' | translate }}
        </button>
        @if (busy()) {
          <span role="status">{{ 'ai.thinking' | translate }}</span><button
            mat-button
            type="button"
            (click)="cancel()"
          >
            {{ 'ai.cancel' | translate }}
          </button>
        }
      </div>
      @if (!candidates().length) {
        <p>{{ 'ai.packageBuilder.empty' | translate }}</p>
      }
      @if (error()) {
        <p class="error" role="alert">{{ error()! | translate }}</p>
      }
      @if (draft(); as d) {
        <h4>{{ d.name }}</h4>
        <p>{{ d.description }}</p>
        <ul>
          @for (i of d.items; track i.itemId) {
            <li>{{ i.name }} × {{ i.quantity }} — {{ i.unitPrice * i.quantity | money }}</li>
          }
        </ul>
        <p>
          {{ 'ai.packageBuilder.price' | translate }}: <strong>{{ d.price | money }}</strong>
        </p>
        <button
          mat-flat-button
          type="button"
          [disabled]="!d.items.length || busy()"
          (click)="applyDraft()"
        >
          {{ 'ai.packageBuilder.apply' | translate }}
        </button>
      }
    </section>
  `,
  styles: `
    .builder {
      padding: var(--space-4);
      margin-block: var(--space-4);
      background: var(--primary-soft);
      border-radius: var(--radius);
    }
    textarea {
      display: block;
      width: 100%;
      box-sizing: border-box;
      margin-block: var(--space-2);
      padding: var(--space-3);
      background: var(--surface);
      color: var(--text);
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      font: inherit;
    }
    .actions {
      display: flex;
      gap: var(--space-2);
      align-items: center;
      flex-wrap: wrap;
    }
    .error {
      color: var(--danger);
    }
  `,
})
export class PackageBuilderComponent {
  private readonly ai = inject(AiOwnerService);
  readonly candidates = input.required<PackageCandidate[]>();
  readonly eventType = input('Conference');
  readonly attendees = input(50);
  readonly apply = output<PackageDraft>();
  protected notes = '';
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly draft = signal<PackageDraft | null>(null);
  private running?: Subscription;
  constructor() {
    inject(DestroyRef).onDestroy(() => this.running?.unsubscribe());
  }
  protected generate(): void {
    if (
      this.busy() ||
      !this.candidates().length ||
      !Number.isInteger(this.attendees()) ||
      this.attendees() < 1
    )
      return;
    this.busy.set(true);
    this.error.set(null);
    this.draft.set(null);
    this.running = this.ai
      .packageDraft(this.eventType(), this.attendees(), this.notes.trim(), this.candidates())
      .subscribe({
        next: (d) => {
          this.draft.set(d);
          this.busy.set(false);
        },
        error: (e) => {
          this.error.set(aiErrorKey(e));
          this.busy.set(false);
        },
      });
  }
  protected cancel(): void {
    this.running?.unsubscribe();
    this.busy.set(false);
  }
  protected applyDraft(): void {
    const d = this.draft();
    if (!d) return;
    // إعادة التحقق من الخيارات الحالية: ربما غيّر المالك نوع العرض أثناء اقتراح النموذج.
    const current = normalizePackageDraft(d, this.candidates());
    if (current.items.length) {
      this.apply.emit(current);
      this.draft.set(null);
    }
  }
}
