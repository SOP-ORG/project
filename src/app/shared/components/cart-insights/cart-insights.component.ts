import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { TranslatePipe } from '@ngx-translate/core';
import { AiFeaturesService } from '../../../core/services/ai-features.service';
import { CartService } from '../../../core/services/cart.service';
import { ToastService } from '../../../core/services/toast.service';
import { analyzeCart, CartIssue } from '../../../core/utils/cart-insights.utils';

const DISMISSED = 'cart.insights.dismissed';

/**
 * «فحص السلة قبل الشراء»: تنبيهات فورية (تكرار، بند ضمن طقم، تواريخ مختلفة، طاولات لا
 * تناسب الكراسي) مع زر حذف أو ضبط كمية، ومراجعة أعمق اختيارية بالذكاء الاصطناعي.
 */
@Component({
  selector: 'app-cart-insights',
  imports: [MatButtonModule, MatIconModule, MatProgressSpinnerModule, TranslatePipe],
  template: `
    @if (cart.items().length > 1) {
      <section class="box" [class.ok]="!issues().length" [attr.aria-label]="'cartInsights.title' | translate">
        <div class="head">
          <mat-icon aria-hidden="true">{{ issues().length ? 'rule' : 'verified' }}</mat-icon>
          <strong>
            {{ (issues().length ? 'cartInsights.found' : 'cartInsights.clean') | translate: { n: issues().length } }}
          </strong>
          <button mat-button type="button" (click)="deepCheck()" [disabled]="thinking()">
            @if (thinking()) {
              <mat-spinner diameter="16" />
            } @else {
              <mat-icon>auto_awesome</mat-icon>
            }
            {{ 'cartInsights.deep' | translate }}
          </button>
        </div>
        @for (i of issues(); track i.id) {
          <div class="issue" role="alert">
            <p>{{ 'cartInsights.' + i.kind | translate: i.params }}</p>
            <div class="actions">
              @if (i.removeKey) {
                <button mat-stroked-button type="button" (click)="remove(i)">
                  <mat-icon>delete</mat-icon>{{ 'cartInsights.remove' | translate }}
                </button>
              }
              @if (i.setQty) {
                <button mat-stroked-button type="button" (click)="setQty(i)">
                  <mat-icon>tune</mat-icon>{{ 'cartInsights.setQty' | translate: { n: i.setQty.quantity } }}
                </button>
              }
              <button mat-button type="button" (click)="dismiss(i)">{{ 'cartInsights.keep' | translate }}</button>
            </div>
          </div>
        }
        @for (n of notes(); track $index) {
          <p class="note"><mat-icon aria-hidden="true">lightbulb</mat-icon>{{ n }}</p>
        }
        @if (checked() && !notes().length && !thinking()) {
          <p class="note"><mat-icon aria-hidden="true">thumb_up</mat-icon>{{ 'cartInsights.deepClean' | translate }}</p>
        }
      </section>
    }
  `,
  styles: `
    .box {
      display: grid;
      gap: var(--space-2);
      margin-block-end: var(--space-4);
      padding: var(--space-3) var(--space-4);
      border: 1px solid var(--warning, #f5a524);
      border-radius: var(--radius, 12px);
      background: var(--warning-soft, #fff8e6);
      color: var(--text);
    }
    .box.ok {
      border-color: var(--border);
      background: var(--surface);
    }
    .head {
      display: flex;
      align-items: center;
      gap: var(--space-2);
    }
    .head strong {
      flex: 1;
    }
    .head > mat-icon {
      color: var(--warning-strong, #b07300);
    }
    .box.ok .head > mat-icon {
      color: var(--success, #1b7f3b);
    }
    .issue {
      display: grid;
      gap: 6px;
      padding-block-start: var(--space-2);
      border-block-start: 1px dashed var(--border);
    }
    .issue p {
      margin: 0;
      line-height: 1.6;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
    }
    .note {
      display: flex;
      gap: var(--space-2);
      margin: 0;
      line-height: 1.6;
    }
    .note mat-icon {
      flex: none;
      color: var(--primary);
    }
  `,
})
export class CartInsightsComponent {
  protected readonly cart = inject(CartService);
  private readonly ai = inject(AiFeaturesService);
  private readonly toast = inject(ToastService);

  private readonly dismissed = signal<Set<string>>(readDismissed());
  protected readonly issues = computed(() =>
    analyzeCart(this.cart.items()).filter((i) => !this.dismissed().has(i.id)),
  );
  protected readonly thinking = signal(false);
  protected readonly checked = signal(false);
  protected readonly notes = signal<string[]>([]);

  protected remove(i: CartIssue): void {
    if (!i.removeKey) return;
    this.cart.remove(i.removeKey, false);
    this.toast.success('cartInsights.removed');
  }

  protected setQty(i: CartIssue): void {
    if (!i.setQty) return;
    this.cart.setQuantity(i.setQty.key, i.setQty.quantity, false);
    this.toast.success('cartInsights.updated');
  }

  protected dismiss(i: CartIssue): void {
    const next = new Set(this.dismissed()).add(i.id);
    this.dismissed.set(next);
    sessionStorage.setItem(DISMISSED, JSON.stringify([...next]));
  }

  protected deepCheck(): void {
    this.thinking.set(true);
    this.notes.set([]);
    const items = this.cart.items().map((i) => ({
      name: i.name,
      quantity: i.quantity,
      kind: i.kind,
      ...(i.kind === 'rent' ? { period: `${i.startDate} → ${i.endDate}` } : {}),
    }));
    this.ai.cartReview(items).subscribe({
      next: (notes) => {
        this.notes.set(notes);
        this.thinking.set(false);
        this.checked.set(true);
      },
      error: () => {
        this.thinking.set(false);
        this.toast.error('cartInsights.deepFailed');
      },
    });
  }
}

function readDismissed(): Set<string> {
  try {
    return new Set(JSON.parse(sessionStorage.getItem(DISMISSED) ?? '[]') as string[]);
  } catch {
    return new Set();
  }
}
