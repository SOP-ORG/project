import { Component, computed, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { Rental, RequestStatus } from '../../../core/models';
import { spentOf } from '../../../core/services/event-planning.service';
import { customerLink } from '../../../core/utils/request.utils';
import { EmptyStateComponent } from '../../../shared/components/empty-state/empty-state.component';
import { MoneyPipe } from '../../../shared/pipes/money.pipe';
import { StatusLabelPipe } from '../../../shared/pipes/status-label.pipe';
import { EventContext } from '../event-context';

const FAILED: RequestStatus[] = ['Rejected', 'Expired', 'Cancelled'];

/** الميزانية: الملتزم به والمعلّق والتأمين. [الدليل: EventBudgetTab + ملحق §11.3] */
@Component({
  selector: 'app-event-budget-tab',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    TranslatePipe,
    MoneyPipe,
    StatusLabelPipe,
    EmptyStateComponent,
  ],
  template: `
    @if (ctx.budget(); as b) {
      <div class="summary">
        <span>{{ 'events.budget' | translate }}: {{ b.budget | money }}</span>
        @if (ctx.can('manage') && !editing()) {
          <button mat-button (click)="startEdit(b.budget)">
            <mat-icon>edit</mat-icon>{{ 'events.editBudget' | translate }}
          </button>
        }
        @if (ctx.event(); as e) {
          <a
            mat-stroked-button
            routerLink="/ai/budget"
            [queryParams]="{
              budget: b.remaining > 0 ? b.remaining : b.budget,
              guests: e.attendees,
              type: e.type,
            }"
          >
            <mat-icon>auto_awesome</mat-icon>{{ 'ai.budget.fromEvent' | translate }}
          </a>
        }
      </div>

      @if (editing()) {
        <div class="add">
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-label>{{ 'events.budget' | translate }}</mat-label>
            <input matInput type="number" min="0" step="1" [formControl]="amount" />
          </mat-form-field>
          <button mat-flat-button (click)="saveBudget()" [disabled]="amount.invalid || ctx.busy()">
            {{ 'common.save' | translate }}
          </button>
          <button mat-button (click)="editing.set(false)">{{ 'common.cancel' | translate }}</button>
        </div>
      }

      <div
        class="bar"
        [class.over]="b.usedPercent > 100"
        role="progressbar"
        [attr.aria-valuenow]="b.usedPercent"
        aria-valuemin="0"
        aria-valuemax="100"
      >
        <span [style.width.%]="b.usedPercent > 100 ? 100 : b.usedPercent"></span>
      </div>

      <div class="figures">
        <div>
          <span class="muted small">{{ 'events.committed' | translate }}</span>
          <strong>{{ b.committed | money }}</strong>
          <span class="muted small">{{
            'events.usedPercent' | translate: { n: b.usedPercent }
          }}</span>
        </div>
        <div [class.over]="b.remaining < 0">
          <span class="muted small">{{ 'events.remaining' | translate }}</span>
          <strong>{{ b.remaining | money }}</strong>
          @if (b.remaining < 0) {
            <span class="small danger">{{ 'events.overBudget' | translate }}</span>
          }
        </div>
        <div>
          <span class="muted small">{{ 'events.pending' | translate }}</span>
          <strong>{{ b.pending | money }}</strong>
          <span class="muted small">{{ 'events.pendingHint' | translate }}</span>
        </div>
        <div>
          <span class="muted small">{{ 'events.deposits' | translate }}</span>
          <strong>{{ b.refundableDeposits | money }}</strong>
          <span class="muted small">{{ 'events.depositsHint' | translate }}</span>
        </div>
        @if (b.refunds > 0) {
          <div>
            <span class="muted small">{{ 'events.refunds' | translate }}</span>
            <strong>{{ b.refunds | money }}</strong>
          </div>
        }
      </div>

      <section>
        <h3>{{ 'events.linkedRequests' | translate }}</h3>
        @if (rows().length) {
          <div class="scroll">
            <table class="table">
              <thead>
                <tr>
                  <th>{{ 'events.request' | translate }}</th>
                  <th>{{ 'events.kindLabel' | translate }}</th>
                  <th>{{ 'events.statusLabel' | translate }}</th>
                  <th class="num">{{ 'events.cost' | translate }}</th>
                  <th class="num">{{ 'events.deposit' | translate }}</th>
                </tr>
              </thead>
              <tbody>
                @for (x of rows(); track x.id) {
                  <tr [class.muted]="x.failed">
                    <td>
                      <a [routerLink]="x.link">{{ x.title || '#' + x.id }}</a>
                    </td>
                    <td>{{ 'events.kind.' + x.kind | translate }}</td>
                    <td>{{ x.status | statusLabel }}</td>
                    <td class="num">{{ x.cost | money }}</td>
                    <td class="num">{{ x.deposit ? (x.deposit | money) : '—' }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        } @else {
          <app-empty-state icon="receipt_long" message="events.noLinkedRequests" />
        }
      </section>
    }
  `,
  styleUrl: './tabs.scss',
})
export class BudgetTab {
  protected readonly ctx = inject(EventContext);

  protected readonly editing = signal(false);
  protected readonly amount = new FormControl(0, {
    nonNullable: true,
    validators: [Validators.required, Validators.min(0)],
  });

  protected readonly rows = computed(() =>
    this.ctx.requests().map((x) => ({
      id: x.r.id,
      kind: x.kind,
      title: this.ctx.titleOf(x.r.id),
      status: x.r.status,
      failed: FAILED.includes(x.r.status),
      cost: spentOf(x),
      deposit: x.kind === 'rental' ? (x.r as Rental).deposit : 0,
      link: customerLink(x.kind),
    })),
  );

  protected startEdit(current: number): void {
    this.amount.setValue(current);
    this.editing.set(true);
  }

  protected saveBudget(): void {
    if (this.amount.invalid) return;
    const budget = Math.round(Number(this.amount.value) * 100) / 100;
    this.ctx
      .save('manage', () => ({ budget }), 'events.budgetSaved')
      .subscribe(() => this.editing.set(false));
  }
}
