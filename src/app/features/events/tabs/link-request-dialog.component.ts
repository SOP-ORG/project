import { Component, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogModule,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatRadioModule } from '@angular/material/radio';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '@ngx-translate/core';
import { Observable } from 'rxjs';
import { EventRequest } from '../../../core/services/event-planning.service';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { LocalDatePipe } from '../../../shared/pipes/local-date.pipe';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';

export interface LinkDialogData {
  title: string;
  candidates: { req: EventRequest; label: string }[];
}

/** اختيار طلب من طلبات المالك لربطه بالاحتياج. */
@Component({
  selector: 'app-link-request-dialog',
  imports: [
    MatDialogModule,
    MatButtonModule,
    MatRadioModule,
    FormsModule,
    TranslatePipe,
    MoneyPipe,
    LocalDatePipe,
    EmptyStateComponent,
  ],
  template: `
    <h2 mat-dialog-title>{{ 'events.linkTitle' | translate: { title: data.title } }}</h2>
    <mat-dialog-content>
      @if (data.candidates.length) {
        <mat-radio-group class="list" [(ngModel)]="picked">
          @for (c of data.candidates; track c.req.r.id) {
            <mat-radio-button [value]="c.req">
              <span class="label">{{ c.label }}</span>
              <span class="muted small">
                {{ 'events.kind.' + c.req.kind | translate }} ·
                {{ 'status.' + c.req.r.status | translate }} · {{ c.req.r.totalCost | money }} ·
                {{ c.req.r.createdAt | localDate }}
              </span>
            </mat-radio-button>
          }
        </mat-radio-group>
      } @else {
        <app-empty-state icon="receipt_long" message="events.noCandidates" />
      }
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>{{ 'common.cancel' | translate }}</button>
      <button mat-flat-button [disabled]="!picked()" (click)="ref.close(picked())">
        {{ 'events.link' | translate }}
      </button>
    </mat-dialog-actions>
  `,
  styles: `
    .list {
      display: grid;
      gap: var(--space-2);
    }
    .label {
      display: block;
      font-weight: 500;
    }
    .small {
      font-size: var(--fs-xs);
    }
  `,
})
export class LinkRequestDialogComponent {
  protected readonly data = inject<LinkDialogData>(MAT_DIALOG_DATA);
  protected readonly ref = inject(MatDialogRef<LinkRequestDialogComponent, EventRequest>);
  protected readonly picked = signal<EventRequest | null>(null);
}

export function openLinkDialog(
  dialog: MatDialog,
  data: LinkDialogData,
): Observable<EventRequest | undefined> {
  return dialog
    .open(LinkRequestDialogComponent, { data, width: '560px', maxWidth: '95vw' })
    .afterClosed();
}
