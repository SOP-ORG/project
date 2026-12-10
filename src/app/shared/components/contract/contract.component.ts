import { Component, inject, input, output, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import { Rental, RentalPricingSnapshot } from '../../../core/models';
import { LocalDatePipe } from '../../pipes/local-date.pipe';
import { MoneyPipe } from '../../pipes/money.pipe';
import { SignaturePadComponent } from '../signature-pad/signature-pad.component';
import { dailyRateOf } from '../../../core/services/pricing.service';

/**
 * عقد التأجير: الشروط وتفاصيل التكلفة والتوقيعان. [ملحق §7.1]
 * إن كان canSign والعميل لم يوقّع بعد تظهر لوحة التوقيع، ويُخرج sign التوقيع عند التأكيد.
 */
@Component({
  selector: 'app-contract',
  imports: [
    MatButtonModule,
    MatIconModule,
    TranslatePipe,
    MoneyPipe,
    LocalDatePipe,
    SignaturePadComponent,
  ],
  template: `
    @let r = rental();
    <h2>{{ 'contract.title' | translate }}</h2>
    <dl class="terms">
      <dt>{{ 'contract.item' | translate }}</dt>
      <dd>{{ title() }} × {{ r.quantity }}</dd>
      <dt>{{ 'contract.period' | translate }}</dt>
      <dd>{{ r.startDate | localDate }} ← {{ r.endDate | localDate }}</dd>
      <dt>{{ 'cost.rentalOnly' | translate }}</dt>
      <dd>{{ r.rentalCost | money }}</dd>
      <dt>{{ 'cost.deposit' | translate }}</dt>
      <dd>{{ r.deposit | money }}</dd>
      @if (r.pricing) {
        <dt>{{ 'contract.earlyFee' | translate }}</dt>
        <dd>{{ r.pricing.earlyReturnFeePercent }}%</dd>
        <dt>{{ 'contract.lateFee' | translate }}</dt>
        <dd>{{ lateFeeOf(r.pricing) | money }} / {{ 'contract.perUnitDay' | translate }}</dd>
      }
    </dl>
    <p class="clauses">{{ r.contract?.terms || ('contract.defaultTerms' | translate) }}</p>
    <p class="muted small">{{ 'contract.damageRule' | translate }}</p>

    <div class="sigs">
      <div>
        <h3>{{ 'contract.customer' | translate }}</h3>
        @if (r.contract?.customerSignature; as s) {
          <img [src]="s" [alt]="'contract.customer' | translate" />
        } @else if (canSign()) {
          <app-signature-pad (signed)="draft.set($event)" />
          <button mat-flat-button type="button" [disabled]="!draft() || busy()" (click)="confirm()">
            <mat-icon>draw</mat-icon>{{ 'contract.sign' | translate }}
          </button>
        } @else {
          <p class="muted">{{ 'contract.notSigned' | translate }}</p>
        }
      </div>
      <div>
        <h3>{{ 'contract.company' | translate }}</h3>
        @if (r.contract?.companySignature; as s) {
          <img [src]="s" [alt]="'contract.company' | translate" />
        } @else {
          <p class="muted">{{ 'contract.companyAtDelivery' | translate }}</p>
        }
      </div>
    </div>
    @if (r.contract?.signedAt; as at) {
      <p class="muted small">
        {{ 'contract.signedAt' | translate }} {{ at | localDate: 'dateTime' }}
      </p>
    }
  `,
  styles: `
    .terms {
      display: grid;
      grid-template-columns: auto 1fr;
      gap: var(--space-1) var(--space-4);
      margin: 0 0 var(--space-3);
    }
    dt {
      color: var(--muted);
    }
    dd {
      margin: 0;
    }
    .clauses {
      white-space: pre-line;
    }
    .sigs {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr));
      gap: var(--space-4);
    }
    h3 {
      font-size: var(--fs-sm);
      margin: var(--space-2) 0;
    }
    .sigs img {
      max-width: 100%;
      height: 100px;
      object-fit: contain;
      background: #fff;
      border-radius: var(--radius-sm);
    }
  `,
})
export class ContractComponent {
  /** غرامة يوم التأخير للوحدة من نسخة الأسعار الثابتة. */
  protected lateFeeOf(p: RentalPricingSnapshot): number {
    return p.lateFeePerDay ?? dailyRateOf(p);
  }
  readonly rental = input.required<Rental>();
  readonly title = input('');
  readonly canSign = input(false);
  readonly busy = input(false);
  readonly sign = output<string>();

  protected readonly draft = signal<string | null>(null);

  protected confirm(): void {
    const s = this.draft();
    if (s) this.sign.emit(s);
  }
}

/** عرض العقد للقراءة فقط (العميل والشركة من قائمة التأجيرات). */
@Component({
  selector: 'app-contract-dialog',
  imports: [MatDialogModule, MatButtonModule, TranslatePipe, ContractComponent],
  template: `
    <mat-dialog-content>
      <app-contract [rental]="data.rental" [title]="data.title" />
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button mat-dialog-close>{{ 'common.close' | translate }}</button>
    </mat-dialog-actions>
  `,
})
export class ContractDialogComponent {
  protected readonly data = inject<{ rental: Rental; title: string }>(MAT_DIALOG_DATA);
}

export function openContractDialog(dialog: MatDialog, rental: Rental, title: string): void {
  dialog.open(ContractDialogComponent, { data: { rental, title }, width: '600px' });
}
