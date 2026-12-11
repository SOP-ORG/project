import {
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { catchError, forkJoin, map, Observable, of, Subscription, switchMap, tap } from 'rxjs';
import { Category, Product, ServiceItem } from '../../../core/models';
import { aiErrorKey } from '../../../core/services/ai.service';
import { AiFeaturesService, SUPPORT_CONSTANTS } from '../../../core/services/ai-features.service';
import {
  BookingsApiService,
  OrdersApiService,
  RentalsApiService,
} from '../../../core/services/api';
import { AuthService } from '../../../core/services/auth.service';
import { CartService } from '../../../core/services/cart.service';
import { CatalogService } from '../../../core/services/catalog.service';
import { ToastService } from '../../../core/services/toast.service';
import { rankProducts, rankServices } from '../../../core/utils/ai-shopping.utils';
import {
  briefOf,
  linksFor,
  requestLinks,
  RequestBrief,
  SupportLink,
  supportParams,
  SupportTopic,
} from '../../../core/utils/ai-support.utils';
import { silentContext } from '../../../core/http/http-context';
import { MoneyPipe } from '../../pipes/money.pipe';
import { rentDisplay } from '../../../core/utils/rent-price.utils';
import { AssistantAvatarComponent } from './assistant-avatar.component';
import { ThinkingOrbComponent } from './thinking-orb.component';

interface ChatLine {
  from: 'user' | 'assistant';
  text: string;
  /** مفتاح ترجمة بدل النص (رسائل النظام والأخطاء). */
  key?: string;
  products?: Product[];
  services?: ServiceItem[];
  /** صفحات يوجّه إليها ردّ الدعم. */
  links?: SupportLink[];
}

/**
 * الزر العائم: مساعد التسوق (الميزة 6). [الدليل: AiAssistantWidget]
 * النموذج يستخرج معايير البحث فقط، والكود يجلب المنتجات الحقيقية ويرتّبها،
 * وكل اقتراح ينتهي بإجراء: فتح المنتج أو إضافته للسلة.
 * يظهر للزوار والعملاء فقط (لا لحسابات الأعمال والأدمن).
 */
@Component({
  selector: 'app-ai-assistant',
  imports: [
    FormsModule,
    RouterLink,
    MatButtonModule,
    MatIconModule,
    MatTooltipModule,
    TranslatePipe,
    MoneyPipe,
    AssistantAvatarComponent,
    ThinkingOrbComponent,
  ],
  template: `
    @if (visible()) {
      @if (open()) {
        <section class="panel" role="dialog" [attr.aria-label]="'ai.assistant.title' | translate">
          <header>
            <app-assistant-avatar />
            <strong>{{ 'ai.assistant.title' | translate }}</strong>
            <button
              mat-icon-button
              (click)="open.set(false)"
              [attr.aria-label]="'common.close' | translate"
            >
              <mat-icon>close</mat-icon>
            </button>
          </header>

          <div class="log" #log>
            @for (line of shownLines(); track $index) {
              <div class="line" [class.user]="line.from === 'user'">
                <p class="bubble" [class.error]="line.key?.startsWith('ai.errors')">
                  {{ line.key ? (line.key | translate) : line.text }}
                </p>
                @if (line.products?.length) {
                  <ul class="products">
                    @for (p of line.products; track p.id) {
                      <li>
                        <img [src]="p.images[0] || 'images/placeholder.svg'" alt="" />
                        <span class="info">
                          <a [routerLink]="['/products', p.id]" (click)="open.set(false)">{{
                            p.name
                          }}</a>
                          <span class="price">
                            @if (p.salePrice) {
                              {{ p.salePrice | money }}
                            }
                            @if (rentOf(p); as rp) {
                              @if (p.salePrice) {
                                ·
                              }
                              {{ rp.amount | money }} {{ rp.unit | translate }}
                            }
                          </span>
                        </span>
                        @if (p.salePrice && p.offerType !== 'rent') {
                          <button
                            mat-icon-button
                            (click)="addToCart(p)"
                            [matTooltip]="'ai.assistant.addToCart' | translate"
                            [attr.aria-label]="'ai.assistant.addToCart' | translate"
                          >
                            <mat-icon>add_shopping_cart</mat-icon>
                          </button>
                        }
                      </li>
                    }
                  </ul>
                }
                @if (line.services?.length) {
                  <ul class="products">
                    @for (s of line.services; track s.id) {
                      <li>
                        <span class="info"
                          ><a [routerLink]="[serviceRoot(s), s.id]" (click)="open.set(false)">{{
                            s.name
                          }}</a
                          ><span class="price"
                            >{{ s.basePrice | money }} ·
                            {{ 'listing.model.' + s.pricingModel | translate }}</span
                          ></span
                        ><a
                          mat-stroked-button
                          [routerLink]="[serviceRoot(s), s.id, 'book']"
                          (click)="open.set(false)"
                          [matTooltip]="'ai.assistant.book' | translate"
                          [attr.aria-label]="'ai.assistant.book' | translate"
                          >{{ 'ai.assistant.bookShort' | translate }}</a
                        >
                      </li>
                    }
                  </ul>
                }
                @if (line.links?.length) {
                  <p class="links">
                    @for (l of line.links; track l.to) {
                      <a mat-stroked-button [routerLink]="l.to" (click)="open.set(false)">
                        @if (l.request; as rq) {
                          {{ 'ai.support.kind.' + rq.kind | translate }} #{{ rq.id.slice(-4) }}
                        } @else {
                          {{ 'ai.support.link.' + l.key | translate }}
                        }
                      </a>
                    }
                  </p>
                }
              </div>
            }
            @if (orb() !== 'off') {
              <div class="orb">
                <app-thinking-orb [done]="orb() === 'done'" (finished)="reveal()" />
                @if (busy()) {
                  <button mat-button type="button" (click)="cancel()">
                    {{ 'ai.cancel' | translate }}
                  </button>
                }
              </div>
            }
          </div>

          <form class="input" (ngSubmit)="send()">
            <div class="prompt">
              <mat-icon class="spark" aria-hidden="true">auto_awesome</mat-icon>
              <input
                name="msg"
                [(ngModel)]="draft"
                [placeholder]="'ai.assistant.placeholder' | translate"
                [attr.aria-label]="'ai.assistant.placeholder' | translate"
                [disabled]="busy()"
                autocomplete="off"
              />
              <button
                class="send"
                type="submit"
                [class.ready]="!!draft.trim()"
                [disabled]="busy() || !draft.trim()"
                [attr.aria-label]="'ai.assistant.send' | translate"
              >
                <mat-icon aria-hidden="true">arrow_upward</mat-icon>
              </button>
            </div>
          </form>
        </section>
      }
      <button
        type="button"
        class="fab"
        [class.is-open]="open()"
        (click)="toggle()"
        [matTooltip]="'ai.assistant.title' | translate"
        [attr.aria-label]="'ai.assistant.title' | translate"
      >
        @if (open()) {
          <mat-icon>close</mat-icon>
        } @else {
          <app-assistant-avatar />
        }
      </button>
    }
  `,
  styles: `
    .fab {
      position: fixed;
      inset-block-end: 20px;
      inset-inline-end: 20px;
      z-index: 900;
      width: 76px;
      height: 76px;
      display: grid;
      place-items: center;
      padding: 0;
      border: 0;
      border-radius: 50%;
      background: none;
      cursor: pointer;
      filter: drop-shadow(0 6px 14px rgb(0 0 0 / 0.45));
      transition: transform 0.2s ease;
    }
    .fab:hover {
      transform: scale(1.08);
    }
    .fab:focus-visible {
      outline: 3px solid var(--primary);
      outline-offset: 3px;
    }
    .fab.is-open {
      background: var(--surface);
      color: var(--primary);
      border: 1px solid var(--border);
    }
    @media (prefers-reduced-motion: reduce) {
      .fab {
        transition: none;
      }
    }
    @media (max-width: 760px) {
      .fab {
        inset-block-end: 10px;
        inset-inline-end: 10px;
        width: 56px;
        height: 56px;
      }
    }
    .panel {
      position: fixed;
      inset-block-end: 104px;
      inset-inline-end: 20px;
      z-index: 900;
      width: min(380px, calc(100vw - 40px));
      height: min(560px, calc(100vh - 136px));
      display: flex;
      flex-direction: column;
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--bg);
      box-shadow: 0 8px 28px rgb(0 0 0 / 0.25);
      overflow: hidden;
    }
    header {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      padding: var(--space-2) var(--space-2) var(--space-2) var(--space-4);
      border-block-end: 1px solid var(--border);
      background: var(--surface);
    }
    header strong {
      flex: 1;
    }
    header app-assistant-avatar {
      width: 32px;
      height: 32px;
      flex: none;
    }
    .log {
      flex: 1;
      overflow-y: auto;
      padding: var(--space-3);
      display: grid;
      align-content: start;
      gap: var(--space-3);
    }
    .line {
      display: grid;
      justify-items: start;
      gap: var(--space-2);
    }
    .line.user {
      justify-items: end;
    }
    .bubble {
      margin: 0;
      padding: var(--space-2) var(--space-3);
      border-radius: 14px;
      background: var(--surface);
      max-width: 90%;
      line-height: 1.45;
      white-space: pre-line;
    }
    .user .bubble {
      background: var(--primary-soft);
    }
    .bubble.error {
      background: var(--danger-soft);
      color: var(--danger);
    }
    .orb {
      display: grid;
      justify-items: center;
      gap: var(--space-1);
    }
    .line {
      animation: reveal 0.35s cubic-bezier(0.22, 1, 0.36, 1) both;
    }
    @keyframes reveal {
      from {
        opacity: 0;
        translate: 0 6px;
        filter: blur(4px);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .line {
        animation: none;
      }
    }
    .links {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
      margin: var(--space-2) 0 0;
    }
    .products {
      list-style: none;
      margin: 0;
      padding: 0;
      width: 100%;
      display: grid;
      gap: var(--space-2);
    }
    .products li {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      padding: var(--space-2);
      border: 1px solid var(--border);
      border-radius: 10px;
    }
    .products img {
      width: 44px;
      height: 44px;
      object-fit: cover;
      border-radius: var(--radius-sm);
      background: var(--surface);
    }
    .info {
      flex: 1;
      min-width: 0;
      display: grid;
    }
    .info a {
      color: var(--text);
      font-weight: 600;
      text-decoration: none;
      /* سطران كحد أقصى بدل قصّ الاسم بعد كلمتين */
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      line-clamp: 2;
      overflow: hidden;
    }
    .products li > a[mat-stroked-button] {
      flex-shrink: 0;
    }
    .price {
      font-size: var(--fs-xs);
      color: var(--muted);
    }
    .input {
      padding: var(--space-3);
    }
    .prompt {
      position: relative;
      isolation: isolate;
      display: flex;
      align-items: center;
      gap: var(--space-2);
      height: 52px;
      padding-inline: 16px 5px;
      border-radius: 999px;
    }
    /* هالة تدور حول الحقل بألوان الهوية */
    .prompt::before {
      content: '';
      position: absolute;
      inset: -2px;
      z-index: -2;
      border-radius: inherit;
      background: conic-gradient(
        from var(--aurora, 0deg),
        var(--brand-wine),
        var(--brand-rose),
        var(--brand-silver),
        var(--brand-rose),
        var(--brand-wine)
      );
      filter: blur(8px);
      opacity: 0.45;
      animation: aurora 6s linear infinite;
      transition: opacity 0.4s ease;
    }
    /* تعبئة الحقل فوق الهالة، فيظهر التوهج حول الحافة فقط */
    .prompt::after {
      content: '';
      position: absolute;
      inset: 0;
      z-index: -1;
      border: 1px solid var(--border);
      border-radius: inherit;
      background: var(--surface-solid);
    }
    .prompt:focus-within::before {
      opacity: 0.95;
    }
    @property --aurora {
      syntax: '<angle>';
      inherits: false;
      initial-value: 0deg;
    }
    @keyframes aurora {
      to {
        --aurora: 360deg;
      }
    }
    .spark {
      flex: none;
      color: var(--muted);
    }
    .prompt input {
      flex: 1;
      min-width: 0;
      height: 100%;
      border: 0;
      outline: 0;
      background: transparent;
      color: var(--text);
      font: inherit;
    }
    .send {
      flex: none;
      display: grid;
      place-items: center;
      width: 40px;
      height: 40px;
      padding: 0;
      border: 0;
      border-radius: 50%;
      background: var(--neutral-soft);
      color: var(--muted);
      cursor: pointer;
      transition:
        background-color 0.2s,
        color 0.2s,
        scale 0.2s;
    }
    .send.ready:enabled {
      background: var(--primary);
      color: var(--on-primary);
    }
    .send:disabled {
      cursor: default;
    }
    .send:active:enabled {
      scale: 0.92;
    }
    .send:focus-visible {
      outline: 2px solid var(--primary);
      outline-offset: 2px;
    }
    @media (prefers-reduced-motion: reduce) {
      .prompt::before {
        animation: none;
      }
    }
  `,
})
export class AiAssistantWidget {
  protected readonly rentOf = rentDisplay;
  private readonly auth = inject(AuthService);
  private readonly features = inject(AiFeaturesService);
  private readonly catalogService = inject(CatalogService);
  private readonly cart = inject(CartService);
  private readonly toast = inject(ToastService);
  private readonly translate = inject(TranslateService);
  private readonly ordersApi = inject(OrdersApiService);
  private readonly rentalsApi = inject(RentalsApiService);
  private readonly bookingsApi = inject(BookingsApiService);
  private readonly logEl = viewChild<ElementRef<HTMLElement>>('log');

  protected readonly open = signal(false);
  protected readonly busy = signal(false);
  protected readonly lines = signal<ChatLine[]>([
    { from: 'assistant', text: '', key: 'ai.assistant.welcome' },
  ]);
  protected draft = '';
  protected readonly orb = signal<'off' | 'working' | 'done'>('off');
  /** ردود وصلت والكرة ما زالت تعمل: تُعرض بعد انتهاء حركتها. */
  private readonly holdFrom = signal(0);
  protected readonly shownLines = computed(() =>
    this.orb() === 'off' ? this.lines() : this.lines().slice(0, this.holdFrom()),
  );

  /** للزوار والعملاء فقط. */
  protected readonly visible = computed(() => {
    const role = this.auth.currentUser()?.role;
    return !role || role === 'Customer';
  });

  private catalog: { items: Product[]; services: ServiceItem[]; categories: Category[] } | null =
    null;
  private running?: Subscription;
  constructor() {
    inject(DestroyRef).onDestroy(() => this.running?.unsubscribe());
  }
  protected serviceRoot(s: ServiceItem): string {
    return { service: '/services', venue: '/venues', catering: '/catering' }[s.type];
  }

  protected toggle(): void {
    this.open.update((v) => !v);
  }

  protected send(): void {
    const message = this.draft.trim();
    if (!message || this.busy()) return;
    this.draft = '';
    this.orb.set('off');
    this.push({ from: 'user', text: message });
    this.holdFrom.set(this.lines().length);
    this.orb.set('working');
    this.busy.set(true);
    this.running = this.features
      .assistantMode(message)
      .pipe(switchMap((mode) => (mode === 'support' ? this.support(message) : this.shop(message))))
      .subscribe({
        error: (err) => {
          this.orb.set('off');
          this.push({ from: 'assistant', text: '', key: aiErrorKey(err) });
          this.busy.set(false);
        },
        complete: () => {
          this.busy.set(false);
          this.orb.set('done');
        },
      });
  }

  /** بحث عن منتجات: النموذج يستخرج المعايير والكود يجلب المنتجات. */
  private shop(message: string): Observable<unknown> {
    return this.loadCatalog().pipe(
      switchMap((catalog) =>
        this.features.shoppingIntent(message, catalog.categories).pipe(
          tap((intent) => {
            // ما يطابق نصاً أولى (مثل باقي الأدوات): «إضاءة» لا تعرض سماعات من نفس التصنيف.
            const products = rankProducts(catalog.items, intent, 6, true);
            const services = rankServices(catalog.services, intent);
            this.push({
              from: 'assistant',
              text: intent.reply,
              key: products.length || services.length ? undefined : 'ai.assistant.noMatch',
              products,
              services,
            });
          }),
        ),
      ),
    );
  }

  /**
   * دعم العملاء (الميزة 14): النموذج يصنّف السؤال فقط، والجواب نصّ ثابت من ثوابت النظام
   * (وحالة طلبات العميل نفسه لسؤال «أين طلبي؟»)، ثم روابط إلى الصفحة المناسبة.
   */
  private support(message: string): Observable<unknown> {
    return this.features.supportTopics(message).pipe(
      switchMap((topics) =>
        (topics.includes('status') ? this.loadRequests() : of([] as RequestBrief[])).pipe(
          tap((requests) =>
            this.push({
              from: 'assistant',
              text: this.supportText(topics, requests),
              // «أين طلبي؟»: رابط لكل طلب إلى صفحة تفاصيله، ثم صفحات المواضيع.
              links: [...requestLinks(requests), ...linksFor(topics)],
            }),
          ),
        ),
      ),
    );
  }

  private supportText(topics: SupportTopic[], requests: RequestBrief[]): string {
    const params = supportParams(SUPPORT_CONSTANTS);
    return topics
      .map((t) =>
        t === 'status'
          ? this.statusText(requests)
          : this.translate.instant(`ai.support.topic.${t}`, params),
      )
      .join('\n\n');
  }

  private statusText(requests: RequestBrief[]): string {
    if (!this.auth.isLoggedIn()) return this.translate.instant('ai.support.needLogin');
    if (!requests.length) return this.translate.instant('ai.support.noRequests');
    const lines = requests.map((r) => {
      const when = r.paymentDeadline
        ? this.translate.instant('ai.support.payBefore', {
            when: r.paymentDeadline.slice(0, 16).replace('T', ' '),
          })
        : '';
      return `• ${this.translate.instant(`ai.support.kind.${r.kind}`)} #${r.id.slice(-4)}: ${this.translate.instant(`status.${r.status}`)}${when}`;
    });
    return [this.translate.instant('ai.support.statusHeader'), ...lines].join('\n');
  }

  /** آخر طلبات العميل (حالتها فقط) ليجيب عن «أين طلبي؟». تفشل بصمت إلى قائمة فارغة. */
  private loadRequests(): Observable<RequestBrief[]> {
    const user = this.auth.currentUser();
    if (!user) return of([]);
    const q = { customerId: user.id };
    const opts = { context: silentContext() };
    const safe = <T>(o: Observable<T[]>) => o.pipe(catchError(() => of([] as T[])));
    return forkJoin([
      safe(this.ordersApi.getAll(q, opts)),
      safe(this.rentalsApi.getAll(q, opts)),
      safe(this.bookingsApi.getAll(q, opts)),
    ]).pipe(
      map(([o, r, b]) => [
        ...briefOf('order', o, 3),
        ...briefOf('rental', r, 3),
        ...briefOf('booking', b, 3),
      ]),
    );
  }

  protected cancel(): void {
    this.running?.unsubscribe();
    this.busy.set(false);
    this.orb.set('off');
    this.push({ from: 'assistant', text: '', key: 'ai.assistant.cancelled' });
  }

  protected addToCart(p: Product): void {
    if (!p.salePrice) return;
    this.cart.add({
      kind: 'buy',
      productId: p.id,
      companyId: p.companyId,
      name: p.name,
      image: p.images[0],
      quantity: 1,
      deliveryCompanyIds: p.deliveryCompanyIds,
      setupFee: p.setupFee ?? 0,
      setup: false,
      unitPrice: p.salePrice,
    });
    this.toast.success('ai.assistant.added', { name: p.name });
  }

  private loadCatalog(): Observable<{
    items: Product[];
    services: ServiceItem[];
    categories: Category[];
  }> {
    if (this.catalog) return of(this.catalog);
    return forkJoin({
      products: this.catalogService.products(),
      service: this.catalogService.services('service'),
      venue: this.catalogService.services('venue'),
      catering: this.catalogService.services('catering'),
    }).pipe(
      map((c) => ({
        items: c.products.items,
        services: [...c.service.items, ...c.venue.items, ...c.catering.items],
        categories: [
          ...c.products.categories,
          ...c.service.categories,
          ...c.venue.categories,
          ...c.catering.categories,
        ],
      })),
      tap((c) => (this.catalog = c)),
    );
  }

  protected reveal(): void {
    this.orb.set('off');
    this.scrollToEnd();
  }

  private push(line: ChatLine): void {
    this.lines.update((l) => [...l, line]);
    this.scrollToEnd();
  }

  private scrollToEnd(): void {
    queueMicrotask(() => {
      const el = this.logEl()?.nativeElement;
      if (el) el.scrollTop = el.scrollHeight;
    });
  }
}
