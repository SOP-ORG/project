import { Component, computed, inject, OnInit, signal, DestroyRef } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AuthService } from '../../../core/services/auth.service';
import { CartService } from '../../../core/services/cart.service';
import { SharedCartError, SharedCartService } from '../../../core/services/shared-cart.service';
import { ToastService } from '../../../core/services/toast.service';

/**
 * لوحة السلة المشتركة في صفحة السلة:
 * - لصاحب السلة: إنشاء رابط وكود ومشاركتهما، وإضافة ما اختاره الشخص الآخر لسلته ليدفع.
 * - لمن فتح الرابط: إرسال اختياراته لصاحب السلة، أو الخروج.
 */
@Component({
  selector: 'app-shared-cart-panel',
  imports: [FormsModule, MatButtonModule, MatIconModule, RouterLink, TranslatePipe],
  template: `
    @if (shared.guest(); as g) {
      <section class="box guest" role="region" [attr.aria-label]="'sharedCart.title' | translate">
        <h2><mat-icon aria-hidden="true">group</mat-icon>{{ 'sharedCart.guestTitle' | translate: { name: g.ownerName } }}</h2>
        <p class="muted">{{ 'sharedCart.guestHint' | translate: { name: g.ownerName } }}</p>
        <label class="field">
          {{ 'sharedCart.yourName' | translate }}
          <input [(ngModel)]="pickedBy" maxlength="40" [placeholder]="'sharedCart.yourNamePh' | translate" />
        </label>
        <div class="row">
          <button mat-flat-button type="button" (click)="send()" [disabled]="busy() || !cart.items().length">
            <mat-icon>send</mat-icon>
            {{ 'sharedCart.send' | translate: { name: g.ownerName } }}
          </button>
          <a mat-stroked-button routerLink="/products"><mat-icon>add</mat-icon>{{ 'sharedCart.browse' | translate }}</a>
          <button mat-button type="button" (click)="exit()">{{ 'sharedCart.exit' | translate }}</button>
        </div>
      </section>
    } @else if (isCustomer()) {
      <section class="box" role="region" [attr.aria-label]="'sharedCart.title' | translate">
        @if (picked().length) {
          <div class="picked">
            <p>
              <mat-icon aria-hidden="true">redeem</mat-icon>
              {{ 'sharedCart.picked' | translate: { name: shared.mine()?.pickedBy || ('sharedCart.someone' | translate), n: picked().length } }}
            </p>
            <ul>
              @for (i of picked(); track i.key) {
                <li>{{ i.name }} × {{ i.quantity }}</li>
              }
            </ul>
            <button mat-flat-button type="button" (click)="importPicked()" [disabled]="busy()">
              <mat-icon>add_shopping_cart</mat-icon>{{ 'sharedCart.import' | translate }}
            </button>
          </div>
        }
        <h2><mat-icon aria-hidden="true">share</mat-icon>{{ 'sharedCart.title' | translate }}</h2>
        <p class="muted">{{ 'sharedCart.hint' | translate }}</p>
        @if (invite(); as inv) {
          <div class="invite">
            <label class="field">
              {{ 'sharedCart.link' | translate }}
              <span class="copy">
                <input [value]="inv.link" readonly (focus)="$any($event.target).select()" />
                <button mat-icon-button type="button" (click)="copy(inv.link)" [attr.aria-label]="'sharedCart.copy' | translate">
                  <mat-icon>content_copy</mat-icon>
                </button>
              </span>
            </label>
            <label class="field">
              {{ 'sharedCart.code' | translate }}
              <span class="copy">
                <input class="code" [value]="inv.code" readonly (focus)="$any($event.target).select()" />
                <button mat-icon-button type="button" (click)="copy(inv.code)" [attr.aria-label]="'sharedCart.copy' | translate">
                  <mat-icon>content_copy</mat-icon>
                </button>
              </span>
            </label>
            <p class="muted small">{{ 'sharedCart.codeOnce' | translate }}</p>
            <a mat-stroked-button [href]="whatsapp(inv.link, inv.code)" target="_blank" rel="noopener">
              <mat-icon>chat</mat-icon>{{ 'sharedCart.whatsapp' | translate }}
            </a>
          </div>
        }
        <div class="row">
          <button mat-flat-button type="button" (click)="share()" [disabled]="busy()">
            <mat-icon>link</mat-icon>
            {{ (shared.mine()?.active ? 'sharedCart.newCode' : 'sharedCart.share') | translate }}
          </button>
          @if (shared.mine()?.active) {
            <button mat-button type="button" (click)="stop()" [disabled]="busy()">
              {{ 'sharedCart.stop' | translate }}
            </button>
          }
        </div>
      </section>
    }
  `,
  styles: `
    .box {
      display: grid;
      gap: var(--space-2);
      margin-block-end: var(--space-5);
      padding: var(--space-4);
      border: 1px solid var(--border);
      border-radius: var(--radius, 12px);
      background: var(--surface);
    }
    .box.guest {
      border-color: var(--primary);
      background: var(--primary-soft);
    }
    h2 {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      margin: 0;
      font-size: 1.1rem;
    }
    h2 mat-icon {
      color: var(--primary);
    }
    .muted {
      margin: 0;
      color: var(--muted);
    }
    .small {
      font-size: var(--fs-xs, 0.8rem);
    }
    .row {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
    }
    .field {
      display: grid;
      gap: 4px;
      font-size: var(--fs-sm, 0.875rem);
      color: var(--muted);
    }
    .field input {
      flex: 1;
      min-width: 0;
      padding: 8px 10px;
      border: 1px solid var(--border);
      border-radius: 8px;
      background: var(--bg);
      color: var(--text);
      font: inherit;
    }
    .copy {
      display: flex;
      align-items: center;
      gap: 4px;
    }
    .code {
      font-size: 1.3rem !important;
      letter-spacing: 0.3em;
      font-weight: 700;
      text-align: center;
      direction: ltr;
    }
    .invite {
      display: grid;
      gap: var(--space-2);
      padding: var(--space-3);
      border: 1px dashed var(--primary);
      border-radius: 10px;
    }
    .picked {
      display: grid;
      gap: var(--space-2);
      padding: var(--space-3);
      border-radius: 10px;
      background: var(--primary-soft);
    }
    .picked p {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      margin: 0;
      font-weight: 600;
    }
    .picked ul {
      margin: 0;
      padding-inline-start: var(--space-5);
    }
  `,
})
export class SharedCartPanelComponent implements OnInit {
  protected readonly shared = inject(SharedCartService);
  protected readonly cart = inject(CartService);
  private readonly auth = inject(AuthService);
  private readonly toast = inject(ToastService);
  private readonly translate = inject(TranslateService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  protected readonly busy = signal(false);
  protected readonly invite = signal<{ link: string; code: string } | null>(null);
  protected pickedBy = '';
  protected readonly isCustomer = computed(() => this.auth.currentUser()?.role === 'Customer');
  protected readonly picked = computed(() => this.shared.mine()?.items ?? []);

  ngOnInit(): void {
    if (!this.isCustomer() || this.shared.guest()) return;
    this.shared.loadMine().subscribe();
    // ما يختاره الطرف الآخر يُحفظ أولاً بأول: نحدّث العرض كل 15 ثانية طالما المشاركة فعّالة.
    const timer = setInterval(() => {
      if (this.shared.mine()?.active && !this.busy()) this.shared.loadMine().subscribe();
    }, 15_000);
    this.destroyRef.onDestroy(() => clearInterval(timer));
  }

  protected share(): void {
    this.busy.set(true);
    this.shared.share().subscribe({
      next: (inv) => {
        this.busy.set(false);
        this.invite.set(inv);
      },
      error: (e: unknown) => this.fail(e),
    });
  }

  protected stop(): void {
    this.busy.set(true);
    this.shared.stop().subscribe({
      next: () => {
        this.busy.set(false);
        this.invite.set(null);
        this.toast.success('sharedCart.stopped');
      },
      error: (e: unknown) => this.fail(e),
    });
  }

  protected importPicked(): void {
    this.busy.set(true);
    this.shared.importPicked().subscribe({
      next: (n) => {
        this.busy.set(false);
        this.toast.success('sharedCart.imported', { n });
      },
      error: (e: unknown) => this.fail(e),
    });
  }

  protected send(): void {
    this.busy.set(true);
    const name = this.shared.guest()?.ownerName ?? '';
    this.shared.send(this.pickedBy).subscribe({
      next: () => {
        this.busy.set(false);
        this.toast.success('sharedCart.sent', { name });
        void this.router.navigateByUrl('/');
      },
      error: (e: unknown) => this.fail(e),
    });
  }

  protected exit(): void {
    this.shared.exit();
    this.toast.info('sharedCart.exited');
  }

  protected copy(text: string): void {
    void navigator.clipboard?.writeText(text).then(
      () => this.toast.success('sharedCart.copied'),
      () => undefined,
    );
  }

  protected whatsapp(link: string, code: string): string {
    const text = this.translate.instant('sharedCart.whatsappText', { link, code }) as string;
    return `https://wa.me/?text=${encodeURIComponent(text)}`;
  }

  private fail(e: unknown): void {
    this.busy.set(false);
    const code = e instanceof SharedCartError ? e.code : 'failed';
    this.toast.error(`sharedCart.errors.${code}`);
  }
}
