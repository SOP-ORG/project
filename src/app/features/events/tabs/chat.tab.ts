import { DatePipe } from '@angular/common';
import { Component, computed, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { TranslatePipe } from '@ngx-translate/core';
import { exhaustMap, timer } from 'rxjs';
import { EventPlanningService } from '../../../core/services/event-planning.service';
import { nowIso } from '../../../core/utils/date.utils';
import { EventContext } from '../event-context';

const POLL_MS = 5000;
const KEEP = 200;

/** محادثة فريق الفعالية (الميزة 26): لكل من له دور في الفعالية. */
@Component({
  selector: 'app-event-chat-tab',
  imports: [
    DatePipe,
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    TranslatePipe,
  ],
  template: `
    <section>
      <h3>{{ 'events.tab.chat' | translate }}</h3>
      @for (m of messages(); track $index) {
        <article class="row">
          <div class="info">
            <p class="muted small">
              {{ m.senderName }} · <span dir="ltr">{{ m.createdAt | date: 'd/M HH:mm' }}</span>
            </p>
            <p class="text">{{ m.text }}</p>
          </div>
        </article>
      } @empty {
        <p class="muted small">{{ 'events.chatEmpty' | translate }}</p>
      }
      <form (submit)="$event.preventDefault(); send()">
        <mat-form-field appearance="outline">
          <mat-label>{{ 'events.chatMessage' | translate }}</mat-label>
          <input matInput [formControl]="draft" maxlength="500" autocomplete="off" />
        </mat-form-field>
        <button mat-flat-button type="submit" [disabled]="ctx.busy()">
          {{ 'events.chatSend' | translate }}
        </button>
      </form>
    </section>
  `,
  styleUrl: './tabs.scss',
  styles: `
    .text {
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
  `,
})
export class ChatTab {
  protected readonly ctx = inject(EventContext);
  private readonly planning = inject(EventPlanningService);

  protected readonly messages = computed(() => this.ctx.event()?.chat ?? []);
  protected readonly draft = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.pattern(/\S/)],
  });

  constructor() {
    timer(POLL_MS, POLL_MS)
      .pipe(
        exhaustMap(() => this.planning.refresh(this.ctx.event()?.id ?? '')),
        takeUntilDestroyed(),
      )
      .subscribe((fresh) => {
        const current = this.ctx.event();
        // لا نكتب فوق حفظ جارٍ.
        if (fresh && current?.id === fresh.id && !this.ctx.busy()) this.ctx.event.set(fresh);
      });
  }

  protected send(): void {
    const user = this.ctx.user;
    if (!user || this.draft.invalid || this.ctx.busy()) return;
    const message = {
      senderId: user.id,
      senderName: user.fullName,
      text: this.draft.value.trim(),
      createdAt: nowIso(),
    };
    this.ctx
      .save('view', (current) => ({ chat: [...(current.chat ?? []), message].slice(-KEEP) }))
      .subscribe((updated) => {
        this.draft.reset();
        this.planning.notifyTeam(updated, user.id, 'TeamMessage').subscribe();
      });
  }
}
