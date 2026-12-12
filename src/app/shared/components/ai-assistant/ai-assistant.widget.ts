import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import {
  catchError,
  defer,
  filter,
  forkJoin,
  from,
  map,
  Observable,
  of,
  Subscription,
  switchMap,
  tap,
} from 'rxjs';
import { AppNotification, Category, Product, Rfq, ServiceItem, User } from '../../../core/models';
import {
  AssistantBridgeService,
  AssistantOpenRequest,
} from '../../../core/services/assistant-bridge.service';
import { NotificationFeedService } from '../../../core/services/notification-feed.service';
import { NotificationService } from '../../../core/services/notification.service';
import { RfqService } from '../../../core/services/rfq.service';
import { CoachNudge, ShoppingCoachService } from '../../../core/services/shopping-coach.service';
import { CompareService } from '../../../core/services/compare.service';
import {
  detectGuests,
  detectOccasion,
  detectStyle,
  EVENT_STYLES,
  isConfirm,
  isDecline,
  isRepeatRequest,
  isUnsure,
  OCCASION_NEEDS,
  OCCASION_SERVICES,
  OCCASIONS,
  occasionLabel,
  PlanState,
  rfqDescription,
} from '../../../core/utils/ai-plan.utils';
import { addDays, daysInclusive, todayLocal } from '../../../core/utils/date.utils';
import {
  detectFollowUp,
  extractFacts,
  FollowUp,
  hasFacts,
  isCancelOp,
  isSkip,
  isSupportIssue,
  outOfScopeItem,
  leadingGreeting,
  mergeFacts,
  wantsListRebuild,
  nextQuestions,
  PlanQuestion,
  plannedNeeds,
  planIntent,
  requestedServices,
  SessionFacts,
  TYPE_WORDS,
  withImpliedStyle,
} from '../../../core/utils/chat-session.utils';
import {
  composeCompare,
  composeObjection,
  composeShopReply,
  money,
  factsLine,
  OfferView,
  recommendedIndex,
} from '../../../core/utils/sales-reply.utils';
import { requestedTypes, typeFits } from '../../../core/utils/item-types.utils';
import { flowErrorKey } from '../../../core/utils/request.utils';
import { foldText } from '../../../core/utils/text.utils';
import { AiError, aiErrorKey, replyLanguage, stripDataUrl } from '../../../core/services/ai.service';
import { AiFeaturesService, SUPPORT_CONSTANTS } from '../../../core/services/ai-features.service';
import {
  BookingsApiService,
  OrdersApiService,
  RentalsApiService,
} from '../../../core/services/api';
import { AuthService } from '../../../core/services/auth.service';
import { CartService } from '../../../core/services/cart.service';
import { addRowsToCart } from './chat-add';
import { CatalogService } from '../../../core/services/catalog.service';
import { DemandAlertService } from '../../../core/services/demand-alert.service';
import { LanguageService } from '../../../core/services/language.service';
import { SpeechError, SpeechLang, SpeechService } from '../../../core/services/speech.service';
import { ToastService } from '../../../core/services/toast.service';
import {
  buildQuickActions,
  detectSmallTalk,
  isClearShopping,
  QuickAction,
  quickActionIds,
  SmallTalk,
} from '../../../core/utils/ai-chat.utils';
import {
  inferCategoryIds,
  rankProducts,
  applyExplicitFacts,
  exactMatchIds,
  productType,
  rankServices,
  mergeIntent,
  wantsCheaper,
  cheaperThan,
  referencePrice,
  ShoppingIntent,
} from '../../../core/utils/ai-shopping.utils';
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
import { canRent, rentDisplay } from '../../../core/utils/rent-price.utils';
import { recommendQuantity } from '../../../core/utils/coach.utils';
import { loadAndDownscale } from '../../../features/ai/image-load';
import { extractVideoFrames, MAX_VIDEO_BYTES } from '../../../features/ai/video-frames';
import { AssistantAvatarComponent } from './assistant-avatar.component';
import { BundleRow, ChatBundle } from './chat-bundle';
import { ThinkingOrbComponent } from './thinking-orb.component';

type Lang = 'ar' | 'en';

interface ChatLine {
  from: 'user' | 'assistant';
  text: string;
  /** مفتاح ترجمة بدل النص (رسالة الترحيب). */
  key?: string;
  /** لغة هذا السطر: لغة رسالة العميل التي يرد عليها. */
  lang?: Lang;
  error?: boolean;
  products?: Product[];
  services?: ServiceItem[];
  /** صفحات يوجّه إليها ردّ الدعم. */
  links?: SupportLink[];
  /** أزرار إجراءات سريعة. */
  actions?: QuickAction[];
  /** اقتراح منتجات قابل للإضافة دفعة واحدة. */
  bundle?: ChatBundle;
  /** مرفق العميل (صورة مصغّرة أو أول إطار من الفيديو). */
  media?: string;
  mediaKind?: 'image' | 'video';
  mediaName?: string;
  /** خيارات يجيب بها العميل بضغطة (مناسبة، أولوية، نعم/لا…). */
  choices?: ChatChoice[];
  /** رابط واحد تحت الرد (مثل صفحة طلب العرض). */
  link?: { to: string; label: string; query?: Record<string, string> };
}

type ChoiceAction =
  | 'retry'
  | 'addPicked'
  | 'retryAdd'
  | 'rfq'
  | 'rfqSend'
  | 'rfqEdit'
  | 'restyle'
  | 'restart'
  | 'decline'
  | 'cancelPlan'
  // من مدرّب التسوق: انتقال لصفحة، عدد ضيوف للكمية، تطبيق كمية مقترحة
  | 'go'
  | 'qtyGuests'
  | 'setQty';

interface ChatChoice {
  label: string;
  icon?: string;
  primary?: boolean;
  /** إجراء داخلي؛ بدونه يُرسَل النص كرسالة من العميل. */
  action?: ChoiceAction;
  data?: Record<string, string | number>;
}

interface PageHint {
  kind: 'page' | 'notify';
  text: string;
  page?: string;
}

/** صفحات يرحّب فيها المساعد بفقاعة تشرح الصفحة. الأطول أولاً. */
const PAGE_HINTS: [string, string][] = [
  ['/ai/designer', 'designer'],
  ['/ai/budget', 'budget'],
  ['/ai/room-scanner', 'roomScanner'],
  ['/ai/layout', 'layout'],
  ['/ai/availability', 'availability'],
  ['/ai/risk', 'risk'],
  ['/ai/sustainability', 'sustainability'],
  ['/ai/visual-search', 'visualSearch'],
  ['/ai/rent-or-buy', 'rentOrBuy'],
  ['/ai/contract', 'contract'],
  ['/ai/analyzer', 'analyzer'],
  ['/ai', 'hub'],
  ['/compare', 'compare'],
  ['/me/rfqs/new', 'rfq'],
  ['/cart', 'cart'],
  ['/checkout', 'checkout'],
  ['/packages', 'packages'],
  ['/events/new', 'eventNew'],
];

export function pageHintKey(url: string): string | null {
  const path = url.split(/[?#]/)[0].replace(/\/+$/, '') || '/';
  return PAGE_HINTS.find(([p]) => path === p || path.startsWith(p + '/'))?.[1] ?? null;
}

/** أدوات فيها زر «املأ بالصوت». */
const VOICE_FILL_PAGES = new Set([
  'designer',
  'budget',
  'roomScanner',
  'layout',
  'availability',
  'risk',
  'sustainability',
  'rentOrBuy',
  'compare',
]);

/** اسم البند بلغة الرد من «balloon / بالون». */
export function needLabel(words: string, lang: 'ar' | 'en'): string {
  const parts = words.split(' / ').map((w) => w.trim()).filter(Boolean);
  const arabic = parts.find((w) => /[\u0600-\u06FF]/.test(w));
  const latin = parts.find((w) => /[A-Za-z]/.test(w));
  return (lang === 'ar' ? (arabic ?? latin) : (latin ?? arabic)) ?? words;
}

/** مدة بقاء الفقاعة إن تجاهلها العميل. */
export const HINT_MS = 55_000;

/** خطة تنتظر تسجيل الدخول لإرسال طلب عرض الباكيج. */
const PENDING_RFQ = 'ai.pendingRfq';

/** آخر خطة عُرضت: تُبنى منها رسالة طلب عرض الباكيج. */
interface PlanContext {
  plan: PlanState;
  items: string[];
  missing: string[];
}

interface Attachment {
  file: File;
  kind: 'image' | 'video';
  preview: string | null;
}

/**
 * الزر العائم: مساعد التسوق (الميزة 6). [الدليل: AiAssistantWidget]
 * النموذج يستخرج معايير البحث فقط، والكود يجلب المنتجات الحقيقية ويرتّبها،
 * وكل اقتراح ينتهي بإجراء: فتح المنتج، أو إضافته أو إضافة الكل للسلة.
 * يرد بلغة رسالة العميل، ويقبل الصوت والصور والفيديو، ويبلّغ الأدمن بما لا يتوفر.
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
        <section
          class="panel"
          [class.expanded]="expanded()"
          role="dialog"
          [attr.aria-label]="'ai.assistant.title' | translate"
          (keydown.escape)="expanded() ? expanded.set(false) : closePanel()"
        >
          <header>
            <app-assistant-avatar />
            <strong>{{ 'ai.assistant.title' | translate }}</strong>
            @if (speech.canSpeak) {
              <button
                mat-icon-button
                type="button"
                (click)="toggleSpeakReplies()"
                [class.on]="speakReplies()"
                [matTooltip]="(speakReplies() ? 'ai.voice.muteReplies' : 'ai.voice.readReplies') | translate"
                [attr.aria-label]="(speakReplies() ? 'ai.voice.muteReplies' : 'ai.voice.readReplies') | translate"
                [attr.aria-pressed]="speakReplies()"
              >
                <mat-icon>{{ speakReplies() ? 'volume_up' : 'volume_off' }}</mat-icon>
              </button>
            }
            <button
              mat-icon-button
              type="button"
              (click)="toggleExpanded()"
              [matTooltip]="(expanded() ? 'ai.assistant.restore' : 'ai.assistant.expand') | translate"
              [attr.aria-label]="(expanded() ? 'ai.assistant.restore' : 'ai.assistant.expand') | translate"
              [attr.aria-pressed]="expanded()"
            >
              <mat-icon>{{ expanded() ? 'close_fullscreen' : 'open_in_full' }}</mat-icon>
            </button>
            <button
              mat-icon-button
              type="button"
              (click)="newChat()"
              [disabled]="busy() || lines().length <= 1"
              [matTooltip]="'ai.assistant.newChat' | translate"
              [attr.aria-label]="'ai.assistant.newChat' | translate"
            >
              <mat-icon>add_comment</mat-icon>
            </button>
            <button
              mat-icon-button
              type="button"
              (click)="closePanel()"
              [attr.aria-label]="'common.close' | translate"
            >
              <mat-icon>close</mat-icon>
            </button>
          </header>

          <div class="log" #log aria-live="polite">
            @for (line of shownLines(); track $index) {
              <div class="line" [class.user]="line.from === 'user'" [attr.dir]="dirOf(line)">
                @if (line.media) {
                  <figure class="media">
                    <img [src]="line.media" [alt]="line.mediaName ?? ''" />
                    @if (line.mediaKind === 'video') {
                      <mat-icon class="play" aria-hidden="true">play_circle</mat-icon>
                    }
                  </figure>
                }
                @if (line.text || line.key) {
                  <p class="bubble" [class.error]="line.error">
                    {{ line.text || (line.key! | translate) }}
                  </p>
                }

                @if (line.bundle; as b) {
                  @if (b.alternatives) {
                    <p class="bundle-note">{{ tl('ai.assistant.altNote', line.lang, { n: b.rows().length }) }}</p>
                  }
                  @if (b.dateAdjusted) {
                    <p class="bundle-note warn">{{ tl('ai.assistant.dateAdjusted', line.lang, { date: b.start() }) }}</p>
                  }
                  <ul class="products">
                    @for (row of b.rows(); track row.product.id; let i = $index) {
                      <li [class.off]="!row.selected">
                        <input
                          type="checkbox"
                          class="pick"
                          [checked]="row.selected"
                          [disabled]="!row.canBuy && !row.canRent"
                          (change)="b.toggle(i)"
                          [attr.aria-label]="tl('ai.assistant.select', line.lang, { name: row.product.name })"
                        />
                        <img [src]="row.product.images[0] || 'images/placeholder.svg'" alt="" />
                        <span class="info">
                          <a [routerLink]="['/products', row.product.id]" (click)="open.set(false)">{{
                            row.product.name
                          }}</a>
                          <span class="price">
                            @if (row.product.salePrice && row.canBuy) {
                              {{ row.product.salePrice | money }}
                            }
                            @if (rentOf(row.product); as rp) {
                              @if (row.product.salePrice && row.canBuy) {
                                ·
                              }
                              {{ rp.amount | money }} {{ tl(rp.unit, line.lang) }}
                            }
                          </span>
                          @if (b.alternatives) {
                            <span class="row-cost">
                              <span class="match" [class.exact]="row.exact">{{
                                tl(row.exact ? 'ai.assistant.exactMatch' : 'ai.assistant.similarMatch', line.lang)
                              }}</span>
                              {{ tl('ai.assistant.rowCost', line.lang, { n: row.quantity }) }}
                              <strong>{{ b.rowTotal(row) | money }}</strong>
                              @if (b.rowFits(row) === false) {
                                <span class="over">{{ tl('ai.assistant.overBudget', line.lang) }}</span>
                              }
                            </span>
                          }
                        </span>
                        <button
                          mat-icon-button
                          type="button"
                          class="one"
                          (click)="addRows(line, [i])"
                          [disabled]="b.adding() || (!row.canBuy && !row.canRent)"
                          [matTooltip]="tl('ai.assistant.addToCart', line.lang)"
                          [attr.aria-label]="tl('ai.assistant.addToCart', line.lang)"
                        >
                          <mat-icon>add_shopping_cart</mat-icon>
                        </button>
                        <span class="controls">
                          @if (row.canBuy && row.canRent) {
                            <span class="seg" role="group">
                              <button
                                type="button"
                                [class.on]="row.mode === 'buy'"
                                [attr.aria-pressed]="row.mode === 'buy'"
                                (click)="b.setMode(i, 'buy')"
                              >
                                {{ tl('ai.assistant.buy', line.lang) }}
                              </button>
                              <button
                                type="button"
                                [class.on]="row.mode === 'rent'"
                                [attr.aria-pressed]="row.mode === 'rent'"
                                (click)="b.setMode(i, 'rent')"
                              >
                                {{ tl('ai.assistant.rent', line.lang) }}
                              </button>
                            </span>
                          } @else if (row.canBuy || row.canRent) {
                            <span class="tag">{{
                              tl(row.mode === 'rent' ? 'ai.assistant.rent' : 'ai.assistant.buy', line.lang)
                            }}</span>
                          }
                          <span class="qty">
                            <button
                              type="button"
                              (click)="b.step(i, -1)"
                              [disabled]="row.quantity <= 1"
                              [attr.aria-label]="tl('ai.assistant.less', line.lang)"
                            >
                              −
                            </button>
                            <input
                              type="number"
                              min="1"
                              [value]="row.quantity"
                              (change)="b.setQuantity(i, $any($event.target).value)"
                              [attr.aria-label]="tl('ai.assistant.quantity', line.lang)"
                            />
                            <button
                              type="button"
                              (click)="b.step(i, 1)"
                              [attr.aria-label]="tl('ai.assistant.more', line.lang)"
                            >
                              +
                            </button>
                          </span>
                        </span>
                      </li>
                    }
                  </ul>

                  <div class="bundle-bar">
                    @if (b.needsDates()) {
                      <div class="dates">
                        <label>
                          {{ tl('ai.assistant.from', line.lang) }}
                          <input
                            type="date"
                            [min]="b.minDate"
                            [value]="b.start()"
                            (change)="b.setStart($any($event.target).value)"
                          />
                        </label>
                        <label>
                          {{ tl('ai.assistant.to', line.lang) }}
                          <input
                            type="date"
                            [min]="b.start()"
                            [value]="b.end()"
                            (change)="b.end.set($any($event.target).value)"
                          />
                        </label>
                      </div>
                    }
                    @if (b.selectedCount()) {
                      <dl class="sum">
                        @if (b.breakdown().rental) {
                          <div><dt>{{ tl('ai.assistant.cost.rental', line.lang) }}</dt><dd>{{ b.breakdown().rental | money }}</dd></div>
                        }
                        @if (b.breakdown().purchase) {
                          <div><dt>{{ tl('ai.assistant.cost.purchase', line.lang) }}</dt><dd>{{ b.breakdown().purchase | money }}</dd></div>
                        }
                        @if (b.breakdown().setup) {
                          <div><dt>{{ tl('ai.assistant.cost.setup', line.lang) }}</dt><dd>{{ b.breakdown().setup | money }}</dd></div>
                        }
                        <div class="total"><dt>{{ tl('ai.assistant.estimate', line.lang) }}</dt><dd>{{ b.total() | money }}</dd></div>
                        @if (b.breakdown().deposit) {
                          <div class="muted"><dt>{{ tl('ai.assistant.cost.deposit', line.lang) }}</dt><dd>{{ b.breakdown().deposit | money }}</dd></div>
                        }
                        <div class="muted"><dt>{{ tl('ai.assistant.cost.delivery', line.lang) }}</dt><dd>{{ tl('ai.assistant.cost.deliveryUnknown', line.lang) }}</dd></div>
                      </dl>
                      @if (b.budget !== null) {
                        <p class="bundle-note" [class.warn]="b.total() > b.budget">
                          {{
                            tl(b.total() <= b.budget ? 'ai.assistant.budgetFits' : 'ai.assistant.budgetOver', line.lang, {
                              budget: b.budget,
                              over: b.total() - b.budget,
                            })
                          }}
                        </p>
                      }
                      <p class="bundle-note small">{{ tl('ai.assistant.availabilityNote', line.lang) }}</p>
                    } @else if (b.alternatives) {
                      <p class="bundle-note">{{ tl('ai.assistant.pickOne', line.lang) }}</p>
                    }
                    <div class="bar-actions">
                      <!-- «أضف الكل» لتجهيز فعالية فقط: البدائل لا تُضاف معاً. -->
                      @if (!b.alternatives) {
                        <button
                          mat-flat-button
                          type="button"
                          (click)="addAll(line)"
                          [disabled]="b.adding()"
                        >
                          <mat-icon>add_shopping_cart</mat-icon>
                          {{ tl('ai.assistant.addAll', line.lang, { n: b.rows().length }) }}
                        </button>
                      }
                      @if (b.selectedCount() && (b.alternatives || b.selectedCount() < b.rows().length)) {
                        <button
                          mat-stroked-button
                          type="button"
                          (click)="addSelected(line)"
                          [disabled]="b.adding()"
                        >
                          {{ tl('ai.assistant.addSelected', line.lang, { n: b.selectedCount() }) }}
                        </button>
                      }
                    </div>
                    @if (b.added()) {
                      <div class="bar-actions">
                        <a mat-stroked-button routerLink="/cart" (click)="open.set(false)">
                          <mat-icon>shopping_cart</mat-icon>
                          {{ tl('ai.assistant.viewCart', line.lang) }}
                        </a>
                        <a mat-stroked-button routerLink="/checkout" (click)="open.set(false)">
                          <mat-icon>shopping_cart_checkout</mat-icon>
                          {{ tl('ai.assistant.checkout', line.lang) }}
                        </a>
                      </div>
                    }
                  </div>
                }

                @if (line.services?.length) {
                  <ul class="products">
                    @for (s of line.services; track s.id) {
                      <li class="svc">
                        <span class="info"
                          ><a [routerLink]="[serviceRoot(s), s.id]" (click)="open.set(false)">{{
                            s.name
                          }}</a
                          ><span class="price"
                            >{{ s.basePrice | money }} ·
                            {{ tl('listing.model.' + s.pricingModel, line.lang) }}</span
                          ></span
                        ><a
                          mat-stroked-button
                          [routerLink]="[serviceRoot(s), s.id, 'book']"
                          (click)="open.set(false)"
                          [matTooltip]="tl('ai.assistant.book', line.lang)"
                          [attr.aria-label]="tl('ai.assistant.book', line.lang)"
                          >{{ tl('ai.assistant.bookShort', line.lang) }}</a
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
                          {{ tl('ai.support.kind.' + rq.kind, line.lang) }} #{{ rq.id.slice(-4) }}
                        } @else {
                          {{ tl('ai.support.link.' + l.key, line.lang) }}
                        }
                      </a>
                    }
                  </p>
                }
                @if (line.choices?.length) {
                  <div class="chips">
                    @for (c of line.choices; track $index) {
                      <button
                        type="button"
                        class="chip"
                        [class.primary]="c.primary"
                        (click)="choose(c, line.lang)"
                        [disabled]="busy()"
                      >
                        @if (c.icon) {
                          <mat-icon aria-hidden="true">{{ c.icon }}</mat-icon>
                        }
                        {{ c.label }}
                      </button>
                    }
                  </div>
                }
                @if (line.link) {
                  <p class="links">
                    <a
                      mat-stroked-button
                      [routerLink]="line.link.to"
                      [queryParams]="line.link.query"
                      (click)="open.set(false)"
                    >
                      {{ line.link.label }}
                    </a>
                  </p>
                }
                @if (line.actions?.length) {
                  <div class="chips">
                    @for (a of line.actions; track a.id) {
                      <button type="button" class="chip" (click)="runAction(a, line.lang)" [disabled]="busy()">
                        <mat-icon aria-hidden="true">{{ a.icon }}</mat-icon>
                        {{ tl('ai.assistant.quick.' + a.id + '.label', line.lang) }}
                      </button>
                    }
                  </div>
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
            @if (attachment(); as att) {
              <div class="attach">
                @if (att.preview) {
                  <img [src]="att.preview" alt="" />
                } @else {
                  <mat-icon aria-hidden="true">{{ att.kind === 'video' ? 'movie' : 'image' }}</mat-icon>
                }
                <span class="name">{{ att.file.name }}</span>
                <button
                  mat-icon-button
                  type="button"
                  (click)="attachment.set(null)"
                  [attr.aria-label]="'ai.assistant.removeAttachment' | translate"
                >
                  <mat-icon>close</mat-icon>
                </button>
              </div>
            }
            @if (listening()) {
              <div class="listening" role="status">
                <span class="pulse" aria-hidden="true"></span>
                {{ 'ai.voice.listening' | translate }}
                <button type="button" class="lang" (click)="switchVoiceLang()">
                  {{ voiceLang() === 'ar' ? 'عربي' : 'English' }}
                  <mat-icon aria-hidden="true">swap_horiz</mat-icon>
                </button>
              </div>
            }
            <div class="prompt">
              <button
                type="button"
                class="tool"
                (click)="filePicker.click()"
                [disabled]="busy()"
                [matTooltip]="'ai.assistant.attach' | translate"
                [attr.aria-label]="'ai.assistant.attach' | translate"
              >
                <mat-icon aria-hidden="true">attach_file</mat-icon>
              </button>
              <input
                #filePicker
                type="file"
                hidden
                accept="image/*,video/*"
                (change)="pickFile($event)"
              />
              <input
                name="msg"
                class="text"
                #textBox
                [value]="draft()"
                (input)="draft.set($any($event.target).value)"
                [placeholder]="'ai.assistant.placeholder' | translate"
                [attr.aria-label]="'ai.assistant.placeholder' | translate"
                [disabled]="busy()"
                (paste)="paste($event)"
                (keydown.enter)="sendOnEnter($any($event))"
                enterkeyhint="send"
                autocomplete="off"
              />
              @if (speech.canListen && !draft().trim() && !attachment()) {
                <button
                  class="send mic"
                  type="button"
                  [class.live]="listening()"
                  (click)="listening() ? stopListening() : listen()"
                  [disabled]="busy()"
                  [matTooltip]="(listening() ? 'ai.voice.stop' : 'ai.voice.speak') | translate"
                  [attr.aria-label]="(listening() ? 'ai.voice.stop' : 'ai.voice.speak') | translate"
                >
                  <mat-icon aria-hidden="true">{{ listening() ? 'stop' : 'mic' }}</mat-icon>
                </button>
              } @else {
                <button
                  class="send"
                  type="submit"
                  [class.ready]="!!draft().trim() || !!attachment()"
                  [disabled]="busy() || (!draft().trim() && !attachment())"
                  [attr.aria-label]="'ai.assistant.send' | translate"
                >
                  <mat-icon aria-hidden="true">arrow_upward</mat-icon>
                </button>
              }
            </div>
          </form>
        </section>
      }
      @if (!open() && hint(); as h) {
        <aside class="hint" role="status" aria-live="polite">
          <button
            type="button"
            class="hint-close"
            (click)="dismissHint()"
            [attr.aria-label]="'common.close' | translate"
          >
            <mat-icon>close</mat-icon>
          </button>
          <button type="button" class="hint-text" (click)="acceptHint()">{{ h.text }}</button>
          <div class="hint-actions">
            @if (h.kind === 'page') {
              <button type="button" class="chip primary" (click)="acceptHint()">
                {{ 'ai.hint.yes' | translate }}
              </button>
            } @else {
              <button type="button" class="chip primary" (click)="acceptHint()">
                {{ 'ai.hint.open' | translate }}
              </button>
            }
            @if (speech.canListen) {
              <button
                type="button"
                class="hint-mic"
                (click)="acceptHint(true)"
                [matTooltip]="'ai.voice.speak' | translate"
                [attr.aria-label]="'ai.voice.speak' | translate"
              >
                <mat-icon>mic</mat-icon>
              </button>
            }
          </div>
        </aside>
      }
      <button
        #fab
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
          @if (unread()) {
            <span class="badge" aria-hidden="true">{{ unread() }}</span>
          }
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
    .fab .badge {
      position: absolute;
      inset-block-start: 2px;
      inset-inline-end: 2px;
      min-width: 20px;
      height: 20px;
      padding: 0 5px;
      border-radius: 999px;
      background: var(--danger);
      color: #fff;
      font-size: 12px;
      font-weight: 700;
      line-height: 20px;
    }
    .hint {
      position: fixed;
      inset-block-end: 104px;
      inset-inline-end: 20px;
      z-index: 901;
      width: min(320px, calc(100vw - 40px));
      display: grid;
      gap: var(--space-2);
      padding: var(--space-3) var(--space-3) var(--space-3);
      padding-inline-end: 36px;
      border: 1px solid var(--border);
      border-radius: 16px 16px 4px 16px;
      background: var(--surface-solid, var(--surface));
      box-shadow: 0 8px 28px rgb(0 0 0 / 0.25);
      animation: pop 0.4s cubic-bezier(0.22, 1, 0.36, 1) both;
    }
    @keyframes pop {
      from {
        opacity: 0;
        translate: 0 10px;
        scale: 0.96;
      }
    }
    .hint-close {
      position: absolute;
      inset-block-start: 4px;
      inset-inline-end: 4px;
      display: grid;
      place-items: center;
      width: 26px;
      height: 26px;
      padding: 0;
      border: 0;
      border-radius: 50%;
      background: transparent;
      color: var(--muted);
      cursor: pointer;
    }
    .hint-close mat-icon {
      font-size: 18px;
      width: 18px;
      height: 18px;
    }
    .hint-close:hover {
      background: var(--neutral-soft);
    }
    .hint-text {
      padding: 0;
      border: 0;
      background: none;
      color: var(--text);
      font: inherit;
      line-height: 1.55;
      text-align: start;
      cursor: pointer;
    }
    .hint-actions {
      display: flex;
      align-items: center;
      gap: var(--space-2);
    }
    .hint-mic {
      display: grid;
      place-items: center;
      width: 34px;
      height: 34px;
      padding: 0;
      border: 0;
      border-radius: 50%;
      background: var(--primary);
      color: var(--on-primary);
      cursor: pointer;
    }
    .chip.primary {
      background: var(--primary);
      border-color: var(--primary);
      color: var(--on-primary);
    }
    .chip.primary mat-icon {
      color: inherit;
    }
    @media (max-width: 760px) {
      .hint {
        inset-block-end: 76px;
        inset-inline-end: 10px;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .hint {
        animation: none;
      }
    }
    .panel {
      position: fixed;
      inset-block-end: 104px;
      inset-inline-end: 20px;
      z-index: 900;
      width: min(420px, calc(100vw - 40px));
      height: min(620px, calc(100vh - 136px));
      display: flex;
      flex-direction: column;
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--bg);
      box-shadow: 0 8px 28px rgb(0 0 0 / 0.25);
      overflow: hidden;
    }
    .panel.expanded {
      inset: 24px;
      width: auto;
      height: auto;
      max-width: none;
    }
    @media (max-width: 760px) {
      .panel {
        inset-inline-end: 10px;
        inset-block-end: 76px;
        width: calc(100vw - 20px);
        height: calc(100vh - 96px);
      }
      .panel.expanded {
        inset: 8px;
        width: auto;
        height: auto;
      }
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
    header .on {
      color: var(--primary);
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
      animation: reveal 0.35s cubic-bezier(0.22, 1, 0.36, 1) both;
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
    .media {
      position: relative;
      margin: 0;
    }
    .media img {
      display: block;
      max-width: 180px;
      max-height: 160px;
      border-radius: 12px;
      object-fit: cover;
      border: 1px solid var(--border);
    }
    .media .play {
      position: absolute;
      inset: 0;
      margin: auto;
      color: #fff;
      font-size: 40px;
      width: 40px;
      height: 40px;
      filter: drop-shadow(0 1px 4px rgb(0 0 0 / 0.6));
    }
    .orb {
      display: grid;
      justify-items: center;
      gap: var(--space-1);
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
    .links,
    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
      margin: 0;
    }
    .chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 12px;
      border: 1px solid var(--border);
      border-radius: 999px;
      background: var(--surface);
      color: var(--text);
      font: inherit;
      font-size: var(--fs-sm, 0.875rem);
      cursor: pointer;
    }
    .chip mat-icon {
      font-size: 18px;
      width: 18px;
      height: 18px;
      color: var(--primary);
    }
    .chip:hover:enabled {
      border-color: var(--primary);
    }
    .chip:disabled {
      opacity: 0.6;
      cursor: default;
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
      display: grid;
      grid-template-columns: auto 44px minmax(0, 1fr) auto;
      align-items: center;
      gap: var(--space-1) var(--space-2);
      padding: var(--space-2);
      border: 1px solid var(--border);
      border-radius: 10px;
      transition: opacity 0.2s;
    }
    .products li.off {
      opacity: 0.55;
    }
    .products li.svc {
      display: flex;
    }
    .pick {
      width: 18px;
      height: 18px;
      accent-color: var(--primary);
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
    .controls {
      grid-column: 2 / -1;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--space-2);
    }
    .seg {
      display: inline-flex;
      border: 1px solid var(--border);
      border-radius: 999px;
      overflow: hidden;
    }
    .seg button,
    .tag {
      padding: 3px 10px;
      border: 0;
      background: transparent;
      color: var(--muted);
      font: inherit;
      font-size: var(--fs-xs);
      cursor: pointer;
    }
    .tag {
      border: 1px solid var(--border);
      border-radius: 999px;
      cursor: default;
    }
    .seg button.on {
      background: var(--primary);
      color: var(--on-primary);
    }
    .qty {
      display: inline-flex;
      align-items: center;
      border: 1px solid var(--border);
      border-radius: 999px;
    }
    .qty button {
      width: 28px;
      height: 28px;
      border: 0;
      background: transparent;
      color: var(--text);
      font-size: 1rem;
      cursor: pointer;
    }
    .qty button:disabled {
      color: var(--muted);
      cursor: default;
    }
    .qty input {
      width: 44px;
      border: 0;
      background: transparent;
      color: var(--text);
      text-align: center;
      font: inherit;
      -moz-appearance: textfield;
    }
    .qty input::-webkit-inner-spin-button,
    .qty input::-webkit-outer-spin-button {
      -webkit-appearance: none;
    }
    .bundle-bar {
      width: 100%;
      display: grid;
      gap: var(--space-2);
      padding: var(--space-2);
      border-radius: 10px;
      background: var(--surface);
    }
    .dates {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
    }
    .dates label {
      display: grid;
      gap: 2px;
      font-size: var(--fs-xs);
      color: var(--muted);
      flex: 1;
    }
    .dates input {
      padding: 4px 6px;
      border: 1px solid var(--border);
      border-radius: 8px;
      background: var(--bg);
      color: var(--text);
      font: inherit;
    }
    .sum,
    .bundle-note {
      margin: 0;
      font-size: var(--fs-sm, 0.875rem);
    }
    .sum div {
      display: flex;
      justify-content: space-between;
    }
    .sum dd {
      margin: 0;
    }
    .sum .total {
      font-weight: 700;
    }
    .sum .muted,
    .bundle-note,
    .row-cost {
      color: var(--muted);
    }
    .bundle-note.warn {
      color: var(--warning-strong, #8a5a00);
    }
    .row-cost {
      font-size: var(--fs-xs, 0.75rem);
    }
    .row-cost .exact {
      color: var(--success, #1b7f3b);
    }
    .row-cost .over {
      color: var(--danger);
    }
    .bar-actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
    }
    .input {
      padding: var(--space-3);
      display: grid;
      gap: var(--space-2);
    }
    .attach {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      padding: 4px 4px 4px 8px;
      border: 1px solid var(--border);
      border-radius: 12px;
      background: var(--surface);
    }
    .attach img {
      width: 40px;
      height: 40px;
      object-fit: cover;
      border-radius: 8px;
    }
    .attach .name {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: var(--fs-xs);
    }
    .listening {
      display: flex;
      align-items: center;
      gap: var(--space-2);
      font-size: var(--fs-sm, 0.875rem);
      color: var(--muted);
    }
    .listening .lang {
      margin-inline-start: auto;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 10px;
      border: 1px solid var(--border);
      border-radius: 999px;
      background: transparent;
      color: var(--text);
      font: inherit;
      font-size: var(--fs-xs);
      cursor: pointer;
    }
    .listening .lang mat-icon {
      font-size: 16px;
      width: 16px;
      height: 16px;
    }
    .pulse {
      width: 10px;
      height: 10px;
      border-radius: 50%;
      background: var(--danger);
      animation: pulse 1s ease-in-out infinite;
    }
    @keyframes pulse {
      50% {
        opacity: 0.3;
        scale: 0.7;
      }
    }
    .prompt {
      position: relative;
      isolation: isolate;
      display: flex;
      align-items: center;
      gap: var(--space-1);
      height: 52px;
      padding-inline: 6px 5px;
      border-radius: 999px;
    }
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
    .tool {
      flex: none;
      display: grid;
      place-items: center;
      width: 38px;
      height: 38px;
      padding: 0;
      border: 0;
      border-radius: 50%;
      background: transparent;
      color: var(--muted);
      cursor: pointer;
    }
    .tool:hover:enabled {
      color: var(--primary);
    }
    .prompt .text {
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
    .send.ready:enabled,
    .send.mic:enabled {
      background: var(--primary);
      color: var(--on-primary);
    }
    .send.mic.live {
      background: var(--danger);
      color: #fff;
      animation: pulse-ring 1.4s ease-out infinite;
    }
    @keyframes pulse-ring {
      from {
        box-shadow: 0 0 0 0 rgb(220 38 38 / 0.5);
      }
      to {
        box-shadow: 0 0 0 12px rgb(220 38 38 / 0);
      }
    }
    .send:disabled {
      cursor: default;
    }
    .send:active:enabled {
      scale: 0.92;
    }
    .send:focus-visible,
    .tool:focus-visible,
    .chip:focus-visible {
      outline: 2px solid var(--primary);
      outline-offset: 2px;
    }
    @media (prefers-reduced-motion: reduce) {
      .prompt::before,
      .pulse,
      .send.mic.live {
        animation: none;
      }
    }
  `,
})
export class AiAssistantWidget {
  protected readonly rentOf = rentDisplay;
  protected readonly speech = inject(SpeechService);
  private readonly auth = inject(AuthService);
  private readonly features = inject(AiFeaturesService);
  private readonly catalogService = inject(CatalogService);
  private readonly cart = inject(CartService);
  private readonly toast = inject(ToastService);
  private readonly translate = inject(TranslateService);
  private readonly language = inject(LanguageService);
  private readonly router = inject(Router);
  private readonly demand = inject(DemandAlertService);
  private readonly ordersApi = inject(OrdersApiService);
  private readonly rentalsApi = inject(RentalsApiService);
  private readonly bookingsApi = inject(BookingsApiService);
  private readonly bridge = inject(AssistantBridgeService);
  private readonly coach = inject(ShoppingCoachService);
  private readonly compare = inject(CompareService);
  private readonly rfqService = inject(RfqService);
  private readonly feed = inject(NotificationFeedService);
  private readonly notifier = inject(NotificationService);
  private readonly logEl = viewChild<ElementRef<HTMLElement>>('log');

  /** فقاعة فوق الزر: شرح الصفحة أو إشعار جديد. */
  protected readonly hint = signal<PageHint | null>(null);
  private hintTimer?: ReturnType<typeof setTimeout>;
  private hintDelay?: ReturnType<typeof setTimeout>;
  /** ردود وصلت والنافذة مغلقة (إشعارات ملخّصة). */
  protected readonly unread = signal(0);
  /** محادثة «مش عارف شو بدي»: أسئلة المناسبة والضيوف والأولوية. */
  private readonly plan = signal<PlanState | null>(null);
  /** وقائع الجلسة المنظّمة (لا نص المحادثة): تُدمج من كل رسالة وتُمسح مع محادثة جديدة أو تبديل الحساب. */
  private facts: SessionFacts = {};
  /** وقائع الرسالة الحالية وحدها. */
  private turnFacts: SessionFacts = {};
  /** الوقائع قبل رسالة هذا الدور: تفرّق إعادة صياغة القائمة عن طلب جديد تماماً. */
  private factsBefore: SessionFacts = {};
  /** آخر قائمة عُرضت: «الثاني»، «الأرخص»، «غالي» تشير إليها. */
  private lastShown: { line: ChatLine; query: string; intent: ShoppingIntent } | null = null;
  /** «مرحبا، بدي…»: نرحّب في أول رد دون إسقاط الطلب. */
  private greetNext = false;
  /** عرض المساعد إرسال طلب عرض باكيج وينتظر «نعم» أو «لا». */
  private rfqOffered = false;
  /** آخر اقتراح (لبناء طلب العرض منه). */
  private lastContext: PlanContext | null = null;

  protected readonly open = signal(false);
  protected readonly expanded = signal(false);
  protected readonly busy = signal(false);
  protected readonly lines = signal<ChatLine[]>([
    {
      from: 'assistant',
      text: '',
      key: 'ai.assistant.welcome',
      actions: buildQuickActions(quickActionIds('welcome', false)),
    },
  ]);
  protected readonly draft = signal('');
  private readonly textBox = viewChild<ElementRef<HTMLInputElement>>('textBox');
  private readonly fabEl = viewChild<ElementRef<HTMLButtonElement>>('fab');
  protected readonly attachment = signal<Attachment | null>(null);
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

  /** لغة آخر رسالة من العميل: يرد المساعد بها ويستمع بها. */
  private readonly lang = signal<Lang>(this.siteLang());
  protected readonly voiceLang = signal<SpeechLang>(this.siteLang());
  protected readonly listening = signal(false);
  protected readonly speakReplies = signal(localStorage.getItem('ai.speakReplies') === '1');
  /** الرسالة الحالية جاءت بالصوت: الرد يُقرأ بصوت عالٍ أيضاً. */
  private voiceTurn = false;

  private catalog: { items: Product[]; services: ServiceItem[]; categories: Category[] } | null =
    null;
  private running?: Subscription;
  private listenSub?: Subscription;
  /** آخر بحث تسوق في هذه المحادثة، ليُعدَّل بالرسالة التالية. */
  private lastSearch: ShoppingIntent | null = null;
  private lastPrices: number[] = [];
  constructor() {
    const subs = [
      this.router.events
        .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
        .subscribe((e) => this.onPage(e.urlAfterRedirects)),
      this.bridge.open$.subscribe((req) => this.openFrom(req)),
      this.coach.nudge$.subscribe((n) => this.onNudge(n)),
      this.bridge.rfqSent$.subscribe((rfq) => this.rfqSent(rfq)),
      this.bridge.rfqFailed$.subscribe((why) => {
        const lang = this.lang();
        this.push({
          from: 'assistant',
          text: this.tl(why === 'invalid' ? 'ai.plan.rfqInvalid' : 'ai.plan.rfqFailed', lang),
          lang,
          error: why === 'failed',
        });
        this.open.set(true);
      }),
    ];
    // الويدجت يُنشأ بعد انتهاء أول تنقّل، فنفحص الصفحة الحالية أيضاً.
    afterNextRender(() => this.onPage(this.router.url));
    // إشعارات العميل الجديدة تصل للدردشة أيضاً، ملخّصة بلغة ودّية.
    effect(() => {
      const items = this.feed.items();
      const user = this.auth.currentUser();
      untracked(() => this.onNotifications(items, user));
    });
    // تبديل الحساب أو الخروج: محادثة جديدة، فلا تنتقل وقائع حساب لآخر.
    let lastUser: string | null | undefined;
    effect(() => {
      const id = this.auth.currentUser()?.id ?? null;
      untracked(() => {
        // الدخول من زائر (null → حساب) يكمل نفس المحادثة (مثل إكمال طلب العرض)؛ الخروج أو التبديل يبدأ من جديد.
        if (lastUser && lastUser !== id) this.newChat(false);
        lastUser = id;
      });
    });
    // بعد الدخول: نكمل طلب عرض الباكيج الذي بدأه العميل قبل تسجيل الدخول.
    effect(() => {
      const user = this.auth.currentUser();
      if (user?.role === 'Customer') untracked(() => this.resumeRfq());
    });
    inject(DestroyRef).onDestroy(() => {
      subs.forEach((s) => s.unsubscribe());
      this.running?.unsubscribe();
      this.listenSub?.unsubscribe();
      this.speech.stopSpeaking();
      clearTimeout(this.hintTimer);
      clearTimeout(this.hintDelay);
    });
  }

  // ===== فقاعة الصفحة =====

  private onPage(url: string): void {
    clearTimeout(this.hintDelay);
    if (this.hint()?.kind === 'page') this.hint.set(null);
    const page = pageHintKey(url);
    if (!page || this.open() || !this.visible()) return;
    const seen = sessionStorage.getItem(`ai.hint.${page}`);
    if (seen) return;
    this.hintDelay = setTimeout(() => {
      if (this.open() || pageHintKey(this.router.url) !== page) return;
      this.showHint({
        kind: 'page',
        page,
        text: this.tl('ai.hint.bubble', undefined, { desc: this.tl(`ai.hint.page.${page}`) }),
      });
    }, 1500);
  }

  private showHint(h: PageHint): void {
    clearTimeout(this.hintTimer);
    this.hint.set(h);
    // تختفي بعد 55 ثانية إن تجاهلها العميل.
    this.hintTimer = setTimeout(() => this.hint.set(null), HINT_MS);
  }

  protected dismissHint(): void {
    const h = this.hint();
    if (h?.page) sessionStorage.setItem(`ai.hint.${h.page}`, '1');
    clearTimeout(this.hintTimer);
    this.hint.set(null);
  }

  protected acceptHint(listen = false): void {
    const h = this.hint();
    this.dismissHint();
    this.openFrom({ listen, page: h?.kind === 'page' ? h.page : undefined });
  }

  /** فتح المساعد من الفقاعة أو من صفحة أخرى. */
  private openFrom(req: AssistantOpenRequest): void {
    this.open.set(true);
    this.unread.set(0);
    if (req.page) {
      const lang = this.siteLang();
      this.push({
        from: 'assistant',
        text: [
          this.tl('ai.hint.helpText', lang, { desc: this.tl(`ai.hint.page.${req.page}`, lang) }),
          VOICE_FILL_PAGES.has(req.page) ? this.tl('ai.hint.voiceFill', lang) : '',
        ]
          .filter(Boolean)
          .join('\n\n'),
        lang,
        actions: buildQuickActions(quickActionIds('greeting', this.isCustomer())),
      });
    }
    if (req.image) {
      void this.sendImage(req.image, req.message);
    } else if (req.message) {
      this.setDraft(req.message);
      this.send();
    } else if (req.listen && this.speech.canListen) {
      setTimeout(() => this.listen(), 150);
    }
  }

  /** ما رآه المساعد في آخر صورة، لتفسير رسائل المتابعة (تنتهي بعد 4 رسائل). */
  private mediaContext: { text: string; left: number } | null = null;

  private withMediaContext(message: string): string {
    const ctx = this.mediaContext;
    if (!ctx) return message;
    if (ctx.left-- <= 0) {
      this.mediaContext = null;
      return message;
    }
    return `${message}\n(Context: earlier the customer sent a photo showing: ${ctx.text}. Words like "cheaper", "another color", "more of it" refer to that item.)`;
  }

  /** صورة جاءت من صفحة أخرى: تُرفَق وتُرسَل مباشرة، ثم يكمل العميل الحديث عنها. */
  private async sendImage(dataUrl: string, message?: string): Promise<void> {
    try {
      const blob = await (await fetch(dataUrl)).blob();
      await this.attach(new File([blob], 'photo.jpg', { type: blob.type || 'image/jpeg' }));
    } catch {
      this.toast.error('ai.assistant.mediaError');
      return;
    }
    if (!this.attachment()) return;
    if (message) this.setDraft(message);
    this.send();
  }

  /** يحدّث النص والحقل معاً (الحقل قد لا يُعاد رسمه إن بقيت القيمة المربوطة كما هي). */
  private setDraft(text: string): void {
    this.draft.set(text);
    const el = this.textBox()?.nativeElement;
    if (el) el.value = text;
  }

  private siteLang(): Lang {
    return this.language.lang() === 'en' ? 'en' : 'ar';
  }

  protected serviceRoot(s: ServiceItem): string {
    return { service: '/services', venue: '/venues', catering: '/catering' }[s.type];
  }

  /** ترجمة بلغة السطر (لغة رسالة العميل)، وإلا لغة الموقع. */
  protected tl(key: string, lang?: Lang, params?: Record<string, unknown>): string {
    const value = this.translate.instant(key, params, lang ?? this.siteLang());
    return typeof value === 'string' ? value : key;
  }

  protected dirOf(line: ChatLine): 'rtl' | 'ltr' | null {
    if (!line.lang) return null;
    return line.lang === 'ar' ? 'rtl' : 'ltr';
  }

  protected toggle(): void {
    this.open.update((v) => !v);
    if (this.open()) {
      this.unread.set(0);
      if (this.hint()) this.dismissHint();
    } else {
      this.stopListening();
      this.speech.stopSpeaking();
    }
  }

  /** Escape أو زر الإغلاق: يغلق ويعيد التركيز لزر المساعد. */
  protected closePanel(): void {
    if (!this.open()) return;
    this.expanded.set(false);
    this.toggle();
    queueMicrotask(() => this.fabEl()?.nativeElement.focus());
  }

  protected toggleExpanded(): void {
    this.expanded.update((value) => !value);
  }

  protected toggleSpeakReplies(): void {
    this.speakReplies.update((v) => !v);
    localStorage.setItem('ai.speakReplies', this.speakReplies() ? '1' : '0');
    if (!this.speakReplies()) this.speech.stopSpeaking();
  }

  /** تتأكد أن ترجمات اللغة محمّلة قبل كتابة ردود بها (الموقع يحمّل لغته فقط). */
  private ensureLang(lang: Lang): Observable<void> {
    const loaded = this.translate.getTranslations(lang);
    if (loaded && Object.keys(loaded).length) return of(undefined);
    return this.translate.reloadLang(lang).pipe(
      map(() => undefined),
      catchError(() => of(undefined)),
    );
  }

  // ===== الإرسال =====

  /** آخر رسالة نصية فشلت (مهلة أو خطأ): تعود لمربع الكتابة ويُعاد إرسالها بزر. */
  private lastFailed: string | null = null;
  /** آخر إضافة للسلة فشل فيها فحص التوفر، لإعادة المحاولة. */
  private lastAdd: { line: ChatLine; indexes: number[] } | null = null;

  protected sendOnEnter(event: KeyboardEvent): void {
    // Send explicitly rather than relying on the browser's implicit form submission.
    // Prevent that submission too, so a single key press cannot send twice.
    event.preventDefault();
    if (
      event.isComposing ||
      event.keyCode === 229 ||
      event.repeat ||
      event.shiftKey ||
      event.ctrlKey ||
      event.altKey ||
      event.metaKey
    ) {
      return;
    }
    this.send();
  }

  /** echo = false: إعادة المحاولة لا تكرر فقاعة رسالة العميل. */
  protected send(echo = true): void {
    const message = this.draft().trim();
    const att = this.attachment();
    if ((!message && !att) || this.busy()) return;
    this.lastFailed = null;
    const lang = message ? replyLanguage(message, this.siteLang()) : this.lang();
    this.lang.set(lang);
    this.voiceLang.set(lang);
    this.setDraft('');
    this.attachment.set(null);
    this.orb.set('off');
    this.speech.stopSpeaking();
    if (echo) this.push({
      from: 'user',
      text: message,
      lang,
      ...(att
        ? { media: att.preview ?? undefined, mediaKind: att.kind, mediaName: att.file.name }
        : {}),
    });

    // وقائع الرسالة تُستخرج وتُدمج في كل دور قبل أي قرار، فلا يُسأل العميل عمّا قاله.
    const current = this.plan();
    const planning = !!current && current.step !== 'done';
    this.turnFacts = att
      ? {}
      : extractFacts(message, todayLocal(), {
          planning: planning || isUnsure(message),
          awaiting: planning ? (current!.asking?.[0] ?? null) : null,
        });
    this.factsBefore = this.facts;
    if (!isSkip(message)) this.facts = mergeFacts(this.facts, this.turnFacts);
    this.greetNext = !att && leadingGreeting(message);

    // محادثة جارية (ترتيب مناسبة، موافقة على طلب عرض، متابعة آخر عرض) تسبق أي تصنيف آخر.
    const flow = att ? null : this.flowFor(message, lang);
    const small = att || flow ? null : detectSmallTalk(message);
    if (small) {
      this.ensureLang(lang).subscribe(() => this.smallTalk(small, lang));
      return;
    }

    // رسائل المتابعة بعد صورة («أرخص»، «بلون آخر») تحمل وصف الصورة ليفهمها المساعد.
    const ask = att ? message : this.withMediaContext(message);
    this.holdFrom.set(this.lines().length);
    this.orb.set('working');
    this.busy.set(true);
    this.running = this.ensureLang(lang)
      .pipe(
        switchMap(() =>
          flow
            ? flow()
            : att
            ? this.loadMedia(att).pipe(switchMap((images) => this.shopMedia(message, images, lang)))
            : isSupportIssue(message)
            ? this.support(message, lang)
            : isClearShopping(message)
            ? this.shop(message, lang, ask)
            : this.features
                .assistantRoute(ask)
                .pipe(
                  switchMap((route) =>
                    route.mode === 'support'
                      ? this.support(message, lang)
                      : route.mode === 'chat'
                        ? this.chat(route.reply, lang)
                        : this.shop(message, lang, ask),
                  ),
                ),
        ),
      )
      .subscribe({
        error: (err) => {
          this.orb.set('off');
          const key = err instanceof Error && err.message === 'MEDIA' ? 'ai.assistant.mediaError' : aiErrorKey(err);
          // النص لا يضيع: يعود لمربع الكتابة، ومع الخطأ زر «أعد المحاولة».
          const retry = !att && !!message;
          if (retry) {
            this.lastFailed = message;
            if (!this.draft().trim()) this.setDraft(message);
          }
          this.push({
            from: 'assistant',
            text: this.tl(key, lang),
            lang,
            error: true,
            ...(retry
              ? { choices: [{ label: this.tl('ai.assistant.retry', lang), icon: 'refresh', primary: true, action: 'retry' as const }] }
              : {}),
          });
          this.busy.set(false);
        },
        complete: () => {
          this.busy.set(false);
          this.orb.set('done');
        },
      });
  }

  /** رسالة تكمل محادثة جارية: موافقة على طلب العرض، أو جواب سؤال من أسئلة الترتيب. */
  private flowFor(message: string, lang: Lang): (() => Observable<unknown>) | null {
    if (this.bridge.rfqDraft()) {
      if (isConfirm(message)) return () => this.sendRfq(lang);
      if (isDecline(message)) {
        return () =>
          this.say(() => {
            this.bridge.rfqDraft.set(null);
            return { text: this.tl('ai.plan.rfqDeclined', lang) };
          }, lang);
      }
    }
    if (this.rfqOffered) {
      // العرض صالح للرد التالي فقط: «تمام» بعد عشر رسائل لا تفتح صفحة الطلب.
      this.rfqOffered = false;
      if (isConfirm(message)) return () => this.offerRfq(lang);
      if (isDecline(message)) {
        return () => this.say(() => ({ text: this.tl('ai.plan.rfqDeclined', lang) }), lang);
      }
    }
    const plan = this.plan();
    if (plan && plan.step !== 'done') {
      if (isCancelOp(message)) return () => this.cancelPlan(lang);
      if (this.answersStep(plan, message) || (this.planMisses++ === 0 && message.trim().split(/\s+/).length <= 2)) {
        return () => this.planAnswer({ ...plan }, message, lang);
      }
      // ليست جواباً: نخرج من الخطة ونعالج الرسالة كأي رسالة.
      this.plan.set(null);
      this.planMisses = 0;
    }
    // «نفس المؤتمر لكن لـ 300 شخص»: صفحة إعادة بناء مناسبة سابقة بما قاله العميل.
    if (isRepeatRequest(message)) {
      return () =>
        this.say(
          () => ({
            text: this.tl('repeat.chatOffer', lang),
            link: { to: '/me/repeat', label: this.tl('repeat.chatLink', lang), query: { q: message.slice(0, 200) } },
          }),
          lang,
        );
    }
    if (isUnsure(message)) return () => this.startPlan(message, lang);
    const unsupported = outOfScopeItem(message);
    if (unsupported) {
      return () => {
        this.demand.report({ query: message, missing: [unsupported], kind: 'missing', quantity: null });
        return this.say(() => ({ text: this.tl('ai.sales.outOfScope', lang, { item: unsupported }) }), lang);
      };
    }
    // متابعة على آخر قائمة: «الثاني»، «الأرخص»، «خليهم خمسين»، «قصدي تأجير»، «نفسه بس أبيض»، «غالي».
    // «غالي كثير، ما بدي مسرح، بس ٣٠ كرسي و٤ طاولات»: إعادة صياغة القائمة، فتُبنى الخطة من الوقائع
    // المدمجة (كمية لكل بند، التاريخ والمدينة والاستثناءات باقية) لا بحثاً جديداً يجمع الكميات.
    // (سؤال الخصم أو المقارنة يذكر البنود أيضاً، لكنه سؤال لا إعادة صياغة.)
    const early = detectFollowUp(message);
    if (
      !isSupportIssue(message) &&
      (!early || early.kind === 'objection') &&
      wantsListRebuild(this.turnFacts, this.factsBefore)
    ) {
      return () => this.startPlan(message, lang);
    }
    const fu = this.lastShown?.line.bundle && !isSupportIssue(message) ? detectFollowUp(message) : null;
    if (fu) return () => this.followUp(fu, message, lang);
    if (isCancelOp(message) && this.lastShown) {
      return () => this.say(() => ({ text: this.tl('ai.sales.stopped', lang) }), lang);
    }
    // مناسبة مع وقائعها، أو بندان فأكثر لمناسبة: خطة مباشرة بأسئلة الناقص فقط.
    const t = this.turnFacts;
    const goods = (t.needs ?? []).filter((x) => !requestedServices({ needs: [x] }).length);
    if (!isSupportIssue(message) && ((goods.length >= 2 && (t.guests || t.occasion)) || (t.occasion && !goods.length && (t.guests || t.budget)))) {
      return () => this.startPlan(message, lang);
    }
    return null;
  }

  /** رد ثابت بلا نموذج، بنفس مسار الكرة والإلغاء. */
  private say(build: () => Partial<ChatLine> | null, lang: Lang): Observable<unknown> {
    return defer(() => {
      const line = build();
      if (line) this.push({ from: 'assistant', text: '', lang, ...line });
      return of(null);
    });
  }

  // ===== «مش عارف شو بدي»: ترتيب المناسبة =====
  // كل رسالة تُستخرج وقائعها وتُدمج قبل اختيار السؤال، فلا يُسأل العميل عمّا قاله (AI-SALES-UX).

  private startPlan(seed: string, lang: Lang): Observable<unknown> {
    const f = this.facts;
    const prefix: string[] = [];
    // التهنئة مرة واحدة: إعادة بناء القائمة بعد خطة قائمة لا تكرر «ألف مبروك».
    if (f.occasion) {
      if (!this.factsBefore.occasion) prefix.push(this.tl(`ai.plan.tone.${f.occasion}`, lang));
    } else prefix.push(this.tl('ai.plan.start', lang));
    return this.planNext({ step: 'occasion', occasionText: seed || f.occasionText }, lang, prefix, true);
  }

  private planAnswer(p: PlanState, message: string, lang: Lang): Observable<unknown> {
    const asking = p.asking ?? [];
    if (isSkip(message)) {
      this.facts = mergeFacts(this.facts, { skipped: asking });
      return this.planNext(p, lang, []);
    }
    // سؤال المناسبة بجواب لا نعرفه («حفلة للشركة الصغيرة»): مناسبة أخرى بنص العميل.
    if (asking.includes('occasion') && !this.facts.occasion) {
      this.facts = mergeFacts(this.facts, { occasion: 'other', occasionText: message.trim().slice(0, 120) });
    }
    const prefix: string[] = [];
    if (this.turnFacts.occasion && !p.occasion) prefix.push(this.tl(`ai.plan.tone.${this.turnFacts.occasion}`, lang));
    return this.planNext(p, lang, prefix, true);
  }

  private planMisses = 0;

  private cancelPlan(lang: Lang): Observable<unknown> {
    this.plan.set(null);
    this.planMisses = 0;
    return this.say(
      () => ({
        text: this.tl('ai.plan.cancelled', lang),
        actions: buildQuickActions(quickActionIds('greeting', this.isCustomer())),
      }),
      lang,
    );
  }

  /** يسأل الناقص المفيد فقط (سؤال أو سؤالين معاً)، أو يبني الخطة إن اكتمل. */
  private planNext(p: PlanState, lang: Lang, prefix: string[] = [], reflect = false, force?: PlanQuestion[]): Observable<unknown> {
    const f = withImpliedStyle(this.facts);
    const qs = force ?? nextQuestions(f);
    const step: PlanState['step'] = !qs.length
      ? 'done'
      : qs[0] === 'occasion'
        ? 'occasion'
        : qs[0] === 'guests'
          ? 'guests'
          : qs[0] === 'style'
            ? 'style'
            : 'details';
    const next: PlanState = {
      ...p,
      step,
      asking: qs,
      occasion: f.occasion,
      occasionText: f.occasionText ?? p.occasionText,
      guests: f.guests,
      style: f.style,
      date: f.start ?? null,
      budget: f.budget ?? null,
    };
    this.plan.set(next);
    this.planMisses = 0;
    // نعكس ما فهمناه بسطر واحد حين أضاف العميل وقائع، فيرى أننا سمعناه.
    // (عند اكتمال الخطة يكفي سطر «خطة مبدئية لـ…» فلا نكرر نفس الوقائع.)
    const noted = reflect && step !== 'done' && hasFacts(this.turnFacts) ? factsLine(f, (k, prm) => this.tl(k, lang, prm)) : '';
    const lead = [...prefix, noted ? this.tl('ai.sales.noted', lang, { facts: noted }) : ''].filter(Boolean);
    if (step === 'done') return this.buildPlan(next, lang, lead);
    const key = qs.length > 1 ? 'ai.plan.ask.dateBudget' : qs[0] === 'style' && f.occasion === 'funeral' ? 'ai.plan.ask.styleFuneral' : `ai.plan.ask.${qs[0]}`;
    return this.say(
      () => ({
        text: [...lead, this.tl(key, lang)].join('\n\n'),
        choices: this.planChoices(step, lang),
      }),
      lang,
    );
  }

  private planChoices(step: PlanState['step'], lang: Lang): ChatChoice[] {
    const cancel: ChatChoice = { label: this.tl('ai.plan.cancel', lang), icon: 'close', action: 'cancelPlan' };
    if (step === 'occasion')
      return [
        ...OCCASIONS.map((o) => ({ label: this.tl(`ai.plan.occasionChoice.${o}`, lang) })),
        cancel,
      ];
    if (step === 'guests')
      return [
        ...[25, 50, 100, 200].map((n) => ({
          label: this.tl('ai.plan.guestsChoice', lang, { n }),
        })),
        cancel,
      ];
    if (step === 'style')
      return [
        ...EVENT_STYLES.map((s) => ({ label: this.tl(`ai.plan.styleChoice.${s}`, lang) })),
        cancel,
      ];
    if (step === 'details') return [{ label: this.tl('ai.plan.skip', lang) }, cancel];
    return [];
  }

  /**
   * هل الرسالة جزء من الترتيب؟ أي واقعة جديدة (حتى لو أجابت سؤالاً غير المطروح) أو تخطٍّ.
   * سؤال آخر («أين طلبي؟») يُخرج العميل من الترتيب ويُعالج كالعادة.
   */
  private answersStep(p: PlanState, message: string): boolean {
    if (isSupportIssue(message)) return false;
    if (hasFacts(this.turnFacts) || isSkip(message)) return true;
    return (p.asking ?? []).includes('occasion') && message.trim().split(/\s+/).length <= 4;
  }

  /** الخطة: أفضل منتج حقيقي لكل بند مطلوب، بكل القيود (تأجير، تواريخ، ميزانية، استثناءات). */
  private buildPlan(p: PlanState, lang: Lang, prefix: string[]): Observable<unknown> {
    const f = withImpliedStyle(this.facts);
    const occ = f.occasion ?? 'other';
    const intent = planIntent(f, OCCASION_NEEDS[occ]);
    return this.loadCatalog().pipe(
      tap((catalog) =>
        this.present(f.occasionText || this.tl(`ai.plan.occasion.${occ}`, lang), intent, catalog, lang, {
          ...p,
          prefix,
        }),
      ),
    );
  }

  /** محادثة جديدة: تمسح الرسائل والوقائع والخطة محلياً (لا شيء في الخادم). */
  protected newChat(focus = true): void {
    this.running?.unsubscribe();
    this.busy.set(false);
    this.orb.set('off');
    this.speech.stopSpeaking();
    this.resetSession();
    this.lines.set([{ from: 'assistant', text: '', key: 'ai.assistant.welcome', actions: buildQuickActions(quickActionIds('welcome', false)) }]);
    if (focus) queueMicrotask(() => this.textBox()?.nativeElement.focus());
  }

  private resetSession(): void {
    this.facts = {};
    this.turnFacts = {};
    this.plan.set(null);
    this.planMisses = 0;
    this.lastShown = null;
    this.lastContext = null;
    this.rfqOffered = false;
    this.mediaContext = null;
    this.lastFailed = null;
    this.lastAdd = null;
  }

  // ===== المتابعة على آخر عرض: «الثاني»، «الأرخص»، «خليهم خمسين»، «غالي»… =====

  private offerViews(b: ChatBundle): OfferView[] {
    return b.rows().map((r) => {
      const c = b.rowCost(r);
      return {
        name: r.product.name,
        exact: r.exact,
        cost: c.cost,
        deposit: c.deposit,
        rating: r.product.ratingAvg ?? null,
        ratingCount: r.product.ratingCount ?? 0,
        quantity: r.quantity,
      };
    });
  }

  private followUp(fu: FollowUp, message: string, lang: Lang): Observable<unknown> {
    const shown = this.lastShown!;
    const b = shown.line.bundle!;
    const t = (k: string, prm?: Record<string, unknown>) => this.tl(k, lang, prm);
    const views = () => this.offerViews(b);
    // في قائمة مناسبة (بنود مختلفة) «الأرخص» = «بدائل أوفر»، لا اختيار بند واحد من أنواع مختلفة.
    if (fu.kind === 'cheapest' && !b.alternatives && b.rows().length > 1) fu = { kind: 'objection' };
    const select = (i: number) => {
      if (b.alternatives) b.rows().forEach((r, k) => r.selected && k !== i && b.toggle(k));
      if (!b.rows()[i].selected) b.toggle(i);
    };
    const pickedReply = (i: number) => {
      const v = views()[i];
      return {
        text: [t('ai.sales.picked', { name: v.name, cost: String(v.cost), qty: v.quantity }), t('ai.sales.next.add')].join('\n'),
        choices: [{ label: t('ai.sales.addPicked'), icon: 'add_shopping_cart', primary: true, action: 'addPicked' as const }],
      };
    };
    switch (fu.kind) {
      case 'pick': {
        const n = b.rows().length;
        const i = fu.index < 0 ? n - 1 : fu.index;
        if (i >= n) return this.say(() => ({ text: t('ai.sales.noSuchOption', { n }) }), lang);
        return this.say(() => (select(i), pickedReply(i)), lang);
      }
      case 'cheapest':
      case 'best': {
        const v = views();
        const i =
          fu.kind === 'cheapest'
            ? v.reduce((m, x, k) => (x.cost < v[m].cost ? k : m), 0)
            : v.reduce((m, x, k) => ((x.rating ?? 0) > (v[m].rating ?? 0) ? k : m), 0);
        return this.say(() => (select(i), pickedReply(i)), lang);
      }
      case 'quantity':
        return this.say(() => {
          // بدائل أو بند واحد: نفس الكمية. قائمة مناسبة: «خمسين» = عدد الضيوف، فتُحسب كل كمية من جديد
          // (كرسي لكل ضيف، طاولات حسب السعة) لا 50 نظام صوت.
          const mixed = !b.alternatives && b.rows().length > 1;
          if (mixed) this.facts = mergeFacts(this.facts, { guests: fu.n });
          b.rows().forEach((r, i) => {
            const seat = /chair|كرسي|كراسي|seat|مقعد/i.test(r.product.name);
            const q = !mixed || seat ? fu.n : (recommendQuantity(r.product.name, fu.n)?.quantity ?? null);
            if (q) b.setQuantity(i, q);
          });
          return { text: [t(mixed ? 'ai.sales.guestsUpdated' : 'ai.sales.qtyUpdated', { n: fu.n }), this.recapLine(b, lang)].filter(Boolean).join('\n') };
        }, lang);
      case 'mode':
        return this.say(() => {
          b.rows().forEach((_, i) => b.setMode(i, fu.mode));
          this.facts = mergeFacts(this.facts, { offer: fu.mode === 'buy' ? 'sale' : 'rent' });
          const changed = b.rows().filter((r) => r.mode === fu.mode).length;
          return { text: [t(fu.mode === 'rent' ? 'ai.sales.modeRent' : 'ai.sales.modeBuy', { n: changed, total: b.rows().length }), this.recapLine(b, lang)].filter(Boolean).join('\n') };
        }, lang);
      case 'compare': {
        const sel = b.rows().map((r, i) => (r.selected ? i : -1)).filter((i) => i >= 0);
        const [x, y] = sel.length >= 2 ? sel : [0, 1];
        if (b.rows().length < 2) return this.say(() => ({ text: t('ai.sales.compareOne') }), lang);
        const v = views();
        return this.say(() => ({ text: composeCompare(v[x], v[y], t) }), lang);
      }
      case 'variant': {
        // نفس النوع بلون/مادة أخرى: بحث جديد بكل القيود السابقة (الكمية، التواريخ، الميزانية).
        // نفس نية آخر عرض (النوع والكمية والتواريخ) بمواصفة اللون الجديدة فقط، بلا استدعاء للنموذج.
        const colour = /^(?:ابيض|اسود|ذهبي|فضي|احمر|ازرق|اخضر|بني|رمادي|زهري|وردي|بيج|شفاف|خشبي|معدني|white|black|gold(?:en)?|silver|red|blue|green|brown|gr[ae]y|pink|beige|clear|wooden|metal)$/u;
        const base = foldText(shown.query).replace(/(?<!\p{L})(?:ابيض|اسود|ذهبي|فضي|احمر|ازرق|اخضر|بني|رمادي|زهري|وردي|بيج|شفاف|خشبي|معدني|white|black|gold(?:en)?|silver|red|blue|green|brown|gr[ae]y|pink|beige|clear|wooden|metal)(?!\p{L})/gu, ' ');
        const ask = `${base} ${fu.words.join(' ')}`.replace(/\s+/g, ' ').trim();
        const intent: ShoppingIntent = {
          ...shown.intent,
          keywords: [...shown.intent.keywords.filter((k) => !colour.test(foldText(k))), ...fu.words],
        };
        return this.loadCatalog().pipe(tap((catalog) => this.present(ask, intent, catalog, lang)));
      }
      case 'objection':
      case 'discount':
        return this.loadCatalog().pipe(tap((catalog) => this.objection(b, catalog.items, lang, fu.kind === 'discount')));
    }
  }

  /** سطر التكلفة بعد تعديل: للمحدد فقط، أو «اختر» للبدائل. */
  private recapLine(b: ChatBundle, lang: Lang): string {
    if (!b.selectedCount()) return this.tl('ai.assistant.pickOne', lang);
    return this.tl('ai.sales.recap', lang, { total: money(b.total()), n: b.selectedCount() });
  }

  /** «غالي»: أوفر خيارات من نفس النوع بتوفير محسوب، بلا حذف بنود مطلوبة بصمت. */
  private objection(b: ChatBundle, items: Product[], lang: Lang, discount: boolean): void {
    const t = (k: string, prm?: Record<string, unknown>) => this.tl(k, lang, prm);
    const v = this.offerViews(b);
    const sel = b.rows().findIndex((r) => r.selected);
    const ci = sel >= 0 ? sel : recommendedIndex(v, b.budget);
    const row = b.rows()[ci];
    const type = productType(row.product);
    const intent: ShoppingIntent = {
      ...this.lastShown!.intent,
      quantity: row.quantity,
      offer: row.mode === 'buy' ? 'sale' : 'rent',
      keywords: TYPE_WORDS[type!] ?? this.lastShown!.intent.keywords,
    };
    const same = items.filter((p) => p.id !== row.product.id && type && productType(p) === type && (row.mode === 'rent' ? canRent(p) : !!p.salePrice));
    const probe = new ChatBundle(same.length ? same : [row.product], intent, false, undefined);
    const cheaper = probe
      .rows()
      .map((r) => ({ product: r.product, cost: probe.rowCost({ ...r, quantity: row.quantity, mode: row.mode }).cost }))
      .filter((x) => x.cost < v[ci].cost)
      .sort((a, b2) => a.cost - b2.cost)
      .slice(0, 3);
    const text = composeObjection(
      { name: row.product.name, cost: v[ci].cost },
      cheaper.map((c) => ({ name: c.product.name, cost: c.cost })),
      t,
      discount,
    );
    const products = cheaper.map((c) => c.product);
    const bundle = products.length ? new ChatBundle(products, intent, false, new Set<string>()) : undefined;
    const line: ChatLine = { from: 'assistant', text, lang, ...(bundle ? { bundle } : {}) };
    this.push(line);
    if (bundle) this.lastShown = { line, query: this.lastShown!.query, intent };
  }

  private resumeRfq(): void {
    const raw = sessionStorage.getItem(PENDING_RFQ);
    if (!raw) return;
    sessionStorage.removeItem(PENDING_RFQ);
    let saved: { ctx: PlanContext; lang: Lang };
    try {
      saved = JSON.parse(raw);
    } catch {
      return;
    }
    this.lastContext = saved.ctx;
    this.rfqOffered = true;
    const lang = saved.lang;
    this.ensureLang(lang).subscribe(() => {
      this.push({
        from: 'assistant',
        text: this.tl('ai.plan.rfqResume', lang),
        lang,
        choices: [
          { label: this.tl('ai.plan.rfqYes', lang), icon: 'outgoing_mail', primary: true, action: 'rfq' },
          { label: this.tl('ai.plan.rfqNo', lang), action: 'decline' },
        ],
      });
      this.open.set(true);
    });
  }

  /** ينتقل لصفحة طلب العرض بمسودة جاهزة، وينتظر موافقة العميل. */
  private offerRfq(lang: Lang): Observable<unknown> {
    this.rfqOffered = false;
    const user = this.auth.currentUser();
    if (!user || user.role !== 'Customer') {
      // صفحة الدخول تغلق الدردشة: نحفظ الخطة لنكمل بعد الدخول.
      if (this.lastContext) {
        sessionStorage.setItem(PENDING_RFQ, JSON.stringify({ ctx: this.lastContext, lang }));
      }
      return this.say(
        () => ({
          text: this.tl('ai.plan.rfqLogin', lang),
          link: {
            to: '/login',
            label: this.tl('ai.plan.loginLink', lang),
            query: { returnUrl: this.router.url.split('?')[0] },
          },
        }),
        lang,
      );
    }
    const ctx = this.lastContext ?? { plan: { step: 'done' as const }, items: [], missing: [] };
    const p = ctx.plan;
    const t = (key: string, params?: Record<string, unknown>) => this.tl(key, lang, params);
    const today = todayLocal();
    const eventDate = p.date && p.date > today ? p.date : addDays(today, 14);
    const deadline = [addDays(today, 5), addDays(eventDate, -1)].sort()[0];
    const wanted = [...ctx.items, ...ctx.missing.map((m) => needLabel(m, lang))];
    this.bridge.rfqDraft.set({
      title: t('ai.plan.rfq.title', {
        occasion: occasionLabel(p, t).slice(0, 60),
        guests: p.guests ?? '',
      }).slice(0, 120),
      description: rfqDescription(p, wanted, t).slice(0, 2000),
      eventDate,
      deadline: deadline < today ? today : deadline,
      ...(p.budget ? { budget: p.budget } : {}),
    });
    return this.say(() => {
      // من صفحة الطلب نفسها: نعيد فتحها لتُملأ بالمسودة الجديدة.
      const go = () => this.router.navigateByUrl('/me/rfqs/new');
      if (this.router.url.startsWith('/me/rfqs/new')) {
        void this.router.navigateByUrl('/me/rfqs', { skipLocationChange: true }).then(go);
      } else void go();
      return {
        text: this.tl('ai.plan.rfqReady', lang),
        choices: [
          { label: this.tl('ai.plan.rfqSendChoice', lang), icon: 'send', primary: true, action: 'rfqSend' },
          { label: this.tl('ai.plan.rfqEditChoice', lang), icon: 'edit', action: 'rfqEdit' },
        ],
      };
    }, lang);
  }

  /** «موافق»: ترسل صفحة الطلب النموذج إن كانت مفتوحة، وإلا يُرسَل من هنا مباشرة. */
  private sendRfq(lang: Lang): Observable<unknown> {
    const draft = this.bridge.rfqDraft();
    const user = this.auth.currentUser();
    if (!draft || !user) return of(null);
    if (this.bridge.rfqPageReady()) {
      return defer(() => {
        this.bridge.confirmRfq$.next();
        return of(null);
      });
    }
    return this.rfqService.create(user.id, draft).pipe(
      tap((rfq) => {
        this.bridge.rfqDraft.set(null);
        this.rfqSent(rfq);
      }),
      catchError((err: unknown) => {
        this.push({ from: 'assistant', text: this.tl(flowErrorKey(err), lang), lang, error: true });
        return of(null);
      }),
    );
  }

  /** بعد الإرسال: رسالة تأكيد في الدردشة وإشعار في الموقع. */
  private rfqSent(rfq: Rfq): void {
    const lang = this.lang();
    this.push({
      from: 'assistant',
      text: this.tl('ai.plan.rfqSent', lang),
      lang,
      link: { to: `/me/rfqs/${rfq.id}`, label: this.tl('ai.plan.viewRfq', lang) },
    });
    if (!this.open()) this.unread.update((n) => n + 1);
    this.notifier
      .send(rfq.customerId, 'RfqSent', `/me/rfqs/${rfq.id}`, { title: rfq.title, id: rfq.id })
      .subscribe(() => this.feed.refresh());
  }

  protected choose(c: ChatChoice, lang?: Lang): void {
    if (this.busy()) return;
    const l = lang ?? this.lang();
    if (!c.action) {
      this.setDraft(c.label);
      this.send();
      return;
    }
    if (c.action === 'rfqEdit') {
      this.open.set(false);
      return;
    }
    if (c.action === 'addPicked') {
      const line = this.lastShown?.line;
      if (line?.bundle?.selectedCount()) this.addSelected(line);
      return;
    }
    if (c.action === 'retryAdd') {
      const last = this.lastAdd;
      if (last) this.addRows(last.line, last.indexes);
      return;
    }
    if (c.action === 'retry') {
      if (!this.lastFailed) return;
      this.setDraft(this.lastFailed);
      this.send(false);
      return;
    }
    if (c.action === 'go' || c.action === 'qtyGuests' || c.action === 'setQty') {
      this.coachChoice(c, l);
      return;
    }
    this.push({ from: 'user', text: c.label, lang: l });
    const run = (): Observable<unknown> => {
      switch (c.action) {
        case 'rfq':
          return this.offerRfq(l);
        case 'rfqSend':
          return this.sendRfq(l);
        case 'decline':
          this.rfqOffered = false;
          return this.say(() => ({ text: this.tl('ai.plan.rfqDeclined', l) }), l);
        case 'cancelPlan':
          return this.cancelPlan(l);
        case 'restyle': {
          const p = this.lastContext?.plan ?? this.plan() ?? { step: 'occasion' as const };
          this.facts = { ...this.facts, style: undefined, styleImplied: false };
          this.turnFacts = {};
          return this.planNext({ ...p, step: 'style' }, l, [], false, ['style']);
        }
        default:
          this.resetSession();
          return this.startPlan('', l);
      }
    };
    this.holdFrom.set(this.lines().length);
    this.orb.set('working');
    this.busy.set(true);
    this.running = this.ensureLang(l)
      .pipe(switchMap(run))
      .subscribe({
        error: (err) => {
          this.orb.set('off');
          this.push({ from: 'assistant', text: this.tl(aiErrorKey(err), l), lang: l, error: true });
          this.busy.set(false);
        },
        complete: () => {
          this.busy.set(false);
          this.orb.set('done');
        },
      });
  }

  // ===== مدرّب التسوق: تدخّل حسب السلوك =====

  /** يترجم قيم المعاملات التي هي مفاتيح ترجمة (مثل cost.delivery). */
  private coachParams(params: Record<string, string | number> | undefined, lang: Lang): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(params ?? {})) {
      out[k] = typeof v === 'string' && /^[a-z][A-Za-z]*\.[A-Za-z.]+$/.test(v) ? this.tl(v, lang) : v;
    }
    return out;
  }

  private onNudge(n: CoachNudge): void {
    if (!this.visible()) return;
    const lang = this.siteLang();
    this.ensureLang(lang).subscribe(() => {
      const head = this.tl(n.key, lang, this.coachParams(n.params, lang));
      const lines = (n.lines ?? []).map((l) => '• ' + this.tl(l.key, lang, this.coachParams(l.params, lang)));
      this.push(
        {
          from: 'assistant',
          text: [head, ...lines].join('\n'),
          lang,
          choices: (n.choices ?? []).map((c) => ({
            label: this.tl(c.key, lang, this.coachParams(c.params, lang)),
            icon: c.icon,
            primary: c.primary,
            action: c.action,
            data: c.data,
          })),
        },
        this.open(),
      );
      if (!this.open()) {
        this.unread.update((x) => x + 1);
        this.showHint({ kind: 'notify', text: head });
      }
    });
  }

  private coachChoice(c: ChatChoice, lang: Lang): void {
    const d = c.data ?? {};
    if (c.action === 'go') {
      if (typeof d['ids'] === 'string') {
        for (const id of d['ids'].split(',')) if (!this.compare.has(id)) this.compare.toggle(id);
      }
      void this.router.navigateByUrl(String(d['to']));
      this.open.set(false);
      return;
    }
    this.push({ from: 'user', text: c.label, lang });
    if (c.action === 'qtyGuests') {
      const advice = this.coach.quantityAdvice(String(d['key']), Number(d['guests']));
      if (advice) this.onNudge(advice);
      return;
    }
    this.coach.applyQuantity(String(d['key']), Number(d['quantity']));
    this.push({ from: 'assistant', text: this.tl('coach.applied', lang, { n: d['quantity'] }), lang });
  }

  // ===== الإشعارات في الدردشة =====

  private seenFor: string | null = null;
  private seen = new Set<string>();

  /**
   * كل إشعار جديد للعميل يصل للدردشة أيضاً كرسالة ودّية ملخّصة. عند أول تحميل لا نكرر القديم:
   * فقط غير المقروء من آخر 3 أيام (3 كحد أقصى).
   */
  private onNotifications(items: AppNotification[], user: User | null): void {
    if (!user || user.role !== 'Customer') {
      this.seenFor = null;
      return;
    }
    const key = `ai.seenNotifs.${user.id}`;
    let first = false;
    if (this.seenFor !== user.id) {
      const stored = localStorage.getItem(key);
      if (stored === null && !items.length) return;
      this.seenFor = user.id;
      first = stored === null;
      try {
        this.seen = new Set(stored ? (JSON.parse(stored) as string[]) : []);
      } catch {
        this.seen = new Set();
      }
    }
    const fresh = items.filter((n) => n.id && !this.seen.has(n.id));
    if (!fresh.length) return;
    fresh.forEach((n) => this.seen.add(n.id));
    localStorage.setItem(key, JSON.stringify([...this.seen].slice(-300)));
    const since = new Date(Date.now() - 3 * 864e5).toISOString();
    const show = fresh
      .filter((n) => !n.read && (!first || n.createdAt >= since))
      .slice(0, first ? 3 : 10)
      .reverse();
    if (!show.length) return;
    this.ensureLang(this.siteLang()).subscribe(() => {
      const lang = this.siteLang();
      for (const n of show) {
        this.push(
          {
            from: 'assistant',
            text: this.notificationText(n, lang),
            lang,
            ...(n.link ? { link: { to: n.link, label: this.tl('ai.notify.open', lang) } } : {}),
          },
          this.open(),
        );
      }
      if (!this.open()) {
        this.unread.update((c) => c + show.length);
        this.showHint({ kind: 'notify', text: this.notificationText(show[show.length - 1], lang) });
      }
    });
  }

  /** ملخص ودّي للإشعار، وإلا عنوانه ونصه المترجمان. */
  private notificationText(n: AppNotification, lang: Lang): string {
    const params = { ...(n.params ?? {}) };
    const key = `ai.notify.${n.type}`;
    const friendly = this.tl(key, lang, params);
    // قيمة ناقصة في الإشعار تترك {{...}} في النص: نعود للنص الأصلي.
    if (friendly !== key && !friendly.includes('{{')) return friendly;
    return `📬 ${this.tl(n.title, lang, params)} — ${this.tl(n.body, lang, params)}`;
  }

  /** تحية أو شكر أو وداع: رد فوري بلغة العميل مع أزرار إجراءات سريعة. */
  private smallTalk(kind: SmallTalk, lang: Lang): void {
    this.push({
      from: 'assistant',
      text: this.tl(`ai.assistant.smalltalk.${kind}`, lang),
      lang,
      actions: buildQuickActions(quickActionIds(kind, this.isCustomer())),
    });
  }

  /** دردشة عامة صنّفها النموذج: رده القصير، ثم الأزرار السريعة. */
  private chat(reply: string, lang: Lang): Observable<unknown> {
    return defer(() => {
      this.push({
        from: 'assistant',
        text: reply || this.tl('ai.assistant.smalltalk.greeting', lang),
        lang,
        actions: buildQuickActions(quickActionIds('greeting', this.isCustomer())),
      });
      return of(null);
    });
  }

  private isCustomer(): boolean {
    return this.auth.currentUser()?.role === 'Customer';
  }

  protected runAction(a: QuickAction, lang?: Lang): void {
    if (a.link) {
      this.open.set(false);
      void this.router.navigateByUrl(a.link);
      return;
    }
    if (this.busy()) return;
    this.setDraft(this.tl(`ai.assistant.quick.${a.id}.prompt`, lang));
    this.send();
  }

  // ===== التسوق =====

  /** بحث عن منتجات: النموذج يستخرج المعايير والكود يجلب المنتجات. */
  private shop(message: string, lang: Lang, ask = message): Observable<unknown> {
    return this.loadCatalog().pipe(
      switchMap((catalog) =>
        this.features
          .shoppingIntent(ask, catalog.categories, this.lastSearch)
          .pipe(
            tap((found) => {
              // «أرخص» وغيرها تعدّل البحث السابق في نفس المحادثة بدل بحث جديد.
              const cheaper = wantsCheaper(message) && this.lastSearch !== null;
              const merged = mergeIntent(this.lastSearch, found);
              const base = cheaper ? cheaperThan(merged, this.lastPrices) : merged;
              // التاريخ والمدة والميزانية الإجمالية كما كتبها العميل، لا كما فهمها النموذج.
              const intent = applyExplicitFacts(base, ask, todayLocal());
              this.lastSearch = intent;
              this.present(message, intent, catalog, lang, undefined, cheaper);
            }),
          ),
      ),
    );
  }

  /** صورة أو فيديو من العميل: نموذج الرؤية يصف ما فيه، ثم نفس عرض المنتجات. */
  private shopMedia(message: string, images: string[], lang: Lang): Observable<unknown> {
    return this.loadCatalog().pipe(
      switchMap((catalog) =>
        this.features
          .mediaShoppingIntent(images, message, catalog.categories)
          .pipe(
            tap((intent) => {
              this.mediaContext = { text: intent.reply || intent.keywords.slice(0, 4).join(' '), left: 4 };
              this.present(
                message || intent.keywords.slice(0, 3).join(' '),
                applyExplicitFacts(intent, message, todayLocal()),
                catalog,
                lang,
              );
            }),
          ),
      ),
    );
  }

  /**
   * يعرض المنتجات المطابقة. تجهيز فعالية كاملة = أفضل منتج لكل بند. ما لا يتوفر (أو لا تكفي
   * كميته) لا يُقال للعميل إنه غير موجود: يُبلَّغ الأدمن بصمت، ويرى العميل أقرب الخيارات.
   */
  private present(
    query: string,
    intent: ShoppingIntent,
    catalog: { items: Product[]; services: ServiceItem[]; categories: Category[] },
    lang: Lang,
    plan?: PlanState & { prefix: string[] },
    cheaper = false,
  ): void {
    if (!plan) intent = this.withSession(intent);
    intent = { ...intent, style: intent.style ?? detectStyle(query) ?? undefined };
    const needs = intent.needs ?? [];
    const isBundle = needs.length >= 2;
    let products: Product[] = [];
    const missing: string[] = [];
    let shortage = false;

    if (isBundle) {
      for (const words of needs) {
        const sub: ShoppingIntent = {
          ...intent,
          keywords: words,
          categoryIds: inferCategoryIds(words, catalog.categories),
          quantity: null,
        };
        const best = rankProducts(catalog.items, sub, 4, true).find((p) => !products.includes(p));
        if (best) products.push(best);
        else missing.push(words.join(' / '));
      }
    } else {
      products = rankProducts(catalog.items, intent, 6, true);
      if (!products.length && intent.quantity) {
        // يوجد المنتج لكن الكمية لا تكفي: نعرضه (يأخذ العميل المتاح) ونبلّغ الأدمن بالنقص.
        products = rankProducts(catalog.items, { ...intent, quantity: null }, 6, true);
        shortage = products.length > 0;
      }
    }
    // خدمات الخطة: ما طلبه العميل صراحةً، وإلا خدمات المناسبة فقط إن لم يحدد بنوده ولم يطلب «بس هيك».
    const asked = requestedServices(this.facts);
    const planServiceWords = asked.length
      ? asked.flatMap((x) => TYPE_WORDS[x] ?? [])
      : this.facts.needs?.length || this.facts.noUpsell
        ? []
        : OCCASION_SERVICES[plan?.occasion ?? 'other'];
    const services = plan
      ? planServiceWords.length
        ? rankServices(catalog.services, { ...intent, keywords: planServiceWords, maxPrice: null }).slice(0, 3)
        : []
      : rankServices(
          catalog.services,
          isBundle ? { ...intent, keywords: [...intent.keywords, ...needs.flat()] } : intent,
        );

    const priceOf = (x: Product) => referencePrice(x, intent.offer) ?? Infinity;
    // لا يوجد أرخص من المعروض: ليس نقصاً في المنصة، فلا بديل أغلى ولا بلاغ للأدمن.
    if (cheaper && !products.length && !services.length) {
      this.push({ from: 'assistant', text: intent.reply, key: 'ai.assistant.noMatch' });
      return;
    }
    if (cheaper) products.sort((a, b) => priceOf(a) - priceOf(b));
    if (products.length) this.lastPrices = products.map(priceOf).filter(Number.isFinite);

    // لا منتج يطابق ما طُلب: يُبلَّغ الأدمن حتى لو طابقت خدمة ما بشكل عام، ويرى العميل
    // أن فريقنا سيجهّز طلبه مع أقرب الخيارات، لا رسالة «غير موجود».
    let alternatives = false;
    if (!products.length) {
      if (!isBundle) missing.push(intent.keywords.slice(0, 4).join(' / ') || query);
      alternatives = true;
      // لا نعرض تصنيفاً آخر كبديل: نفس النوع فقط، وإلا لا شيء (مع طلب عرض صادق).
      if (!services.length) {
        const wanted = requestedTypes(intent.keywords);
        products = wanted.size ? this.popular(catalog.items, intent).filter((p) => typeFits(productType(p), wanted) === true) : [];
      }
    }

    if (missing.length) {
      this.demand.report({ query, missing, kind: 'missing', quantity: intent.quantity });
    }
    if (shortage) {
      this.demand.report({
        query,
        missing: products.map((p) => p.name),
        kind: 'shortage',
        quantity: intent.quantity,
      });
    }

    const bundle = products.length
      ? new ChatBundle(
          products,
          intent,
          isBundle,
          exactMatchIds(
            products,
            [...intent.keywords, ...(this.turnFacts.colours?.want ?? []).filter((w) => !intent.keywords.some((k) => foldText(k) === w))],
            this.turnFacts.colours?.avoid ?? [],
          ),
        )
      : undefined;
    if (bundle && plan?.date && plan.date >= bundle.minDate) bundle.setStart(plan.date);

    // ما ينقص يُعرض كفرصة: طلب عرض باكيج يصل للشركات والمزوّدين، لا كـ«غير موجود».
    const choices: ChatChoice[] = [];
    let offer = '';
    if (missing.length || plan) {
      this.lastContext = {
        plan: plan
          ? { ...plan, step: 'done' }
          : { step: 'done', occasionText: query, guests: intent.quantity ?? undefined, style: intent.style },
        items: products.map((p) => p.name),
        missing,
      };
    }
    if (missing.length) {
      this.rfqOffered = true;
      offer = this.tl('ai.plan.missingOffer', lang, {
        items: missing.map((m) => needLabel(m, lang)).join('، '),
      });
      choices.push(
        { label: this.tl('ai.plan.rfqYes', lang), icon: 'outgoing_mail', primary: true, action: 'rfq' },
        { label: this.tl('ai.plan.rfqNo', lang), action: 'decline' },
      );
    }

    let text: string;
    if (plan) {
      const t = (k: string, prm?: Record<string, unknown>) => this.tl(k, lang, prm);
      const total = bundle?.total() ?? 0;
      text = [
        ...plan.prefix,
        t('ai.sales.planHead', { facts: factsLine(withImpliedStyle(this.facts), t) || occasionLabel(plan, t) }),
        plan.budget
          ? t(
              total <= plan.budget
                ? 'ai.plan.withinBudget'
                : plan.style === 'economy'
                  ? 'ai.plan.overBudgetEconomy'
                  : 'ai.plan.overBudget',
              {
              budget: plan.budget,
              total: Math.round(total),
            })
          : '',
        bundle ? t('ai.plan.listIntro') : '',
        services.length ? t('ai.plan.servicesIntro') : '',
        offer,
        t('ai.plan.nextSteps'),
      ]
        .filter(Boolean)
        .join('\n\n');
      if (!missing.length) {
        choices.push({
          label: t('ai.plan.rfqYes'),
          icon: 'outgoing_mail',
          action: 'rfq',
        });
      }
      choices.push(
        { label: t('ai.plan.restyle'), icon: 'tune', action: 'restyle' },
        { label: t('ai.plan.restart'), icon: 'restart_alt', action: 'restart' },
      );
    } else {
      // نص البيع من البيانات فقط (توصية بسبب حقيقي، أوفر بديل بفرق محسوب، خطوة واحدة)، لا نثر النموذج.
      const t = (k: string, prm?: Record<string, unknown>) => this.tl(k, lang, prm);
      text = [
        alternatives
          ? t('ai.assistant.sourcing')
          : isBundle
            ? t('ai.assistant.bundleIntro')
            : bundle
              ? composeShopReply(
                  {
                    offers: this.offerViews(bundle),
                    budget: bundle.budget,
                    days: bundle.rows().some((r) => r.mode === 'rent') ? daysInclusive(bundle.start(), bundle.end()) : null,
                    missingWords: this.missingWords(intent, products, lang),
                    item: this.itemLabel(intent, lang),
                  },
                  t,
                )
              : '',
        shortage
          ? t('ai.sales.shortage', {
              wanted: intent.quantity,
              item: this.itemLabel(intent, lang),
              max: Math.max(0, ...products.map((p) => p.totalQuantity - p.soldQuantity)),
            })
          : '',
        offer,
      ]
        .filter(Boolean)
        .join('\n\n');
    }

    const line: ChatLine = {
      from: 'assistant',
      text: text || this.tl('ai.assistant.found', lang),
      lang,
      services,
      ...(bundle ? { bundle } : {}),
      ...(choices.length ? { choices } : {}),
    };
    this.push(line);
    if (bundle) this.lastShown = { line, query, intent };
  }

  /** قيود الجلسة على طلب جديد: التواريخ والميزانية والتأجير والكمية تبقى ما لم يغيّرها العميل. */
  private withSession(intent: ShoppingIntent): ShoppingIntent {
    const f = this.facts;
    const type = [...requestedTypes(intent.keywords)][0];
    // لون ذكره العميل ولم يلتقطه النموذج («أسود»): يدخل البحث فلا يُوصف الذهبي بأنه مطابق.
    const colourWords = (this.turnFacts.colours?.want ?? []).filter((w) => !intent.keywords.some((k) => foldText(k) === w));
    return {
      ...intent,
      keywords: colourWords.length ? [...intent.keywords, ...colourWords] : intent.keywords,
      startDate: intent.startDate ?? f.start,
      endDate: intent.endDate ?? (intent.startDate ? intent.endDate : f.end),
      totalBudget: intent.totalBudget ?? f.budget,
      offer: intent.offer === 'any' && f.offer ? f.offer : intent.offer,
      quantity: intent.quantity ?? (type ? (f.quantities?.[type] ?? null) : null),
    };
  }

  /** كلمات مواصفات طلبها العميل ولا تظهر في أي خيار («أسود»): تُقال بصراحة. */
  private missingWords(intent: ShoppingIntent, products: Product[], lang: Lang): string[] {
    const text = foldText(products.map((p) => `${p.name} ${(p.keywords ?? []).join(' ')} ${p.description ?? ''}`).join(' '));
    const arabic = lang === 'ar';
    return intent.keywords
      .filter((k) => k.length > 2 && !requestedTypes(k).size && /[\u0600-\u06FF]/.test(k) === arabic)
      // سياق المناسبة والموقع يساعد البحث، لكنه ليس «مواصفة ناقصة» في المنتج.
      .filter(
        (k) =>
          !/(?:^|\s)(?:حفله|حفل|مناسبه|عرس|زفاف|تخرج|party|event|wedding|graduation|amman|عمان|irbid|اربد)(?:\s|$)/u.test(
            foldText(k),
          ),
      )
      .filter((k) => !text.includes(foldText(k)))
      .slice(0, 3);
  }

  /** اسم البند المطلوب بلغة الرد («كراسي»). */
  private itemLabel(intent: ShoppingIntent, lang: Lang): string {
    const type = [...requestedTypes(intent.keywords)][0];
    return type ? this.tl(`ai.sales.type.${type}`, lang) : (intent.keywords.find((k) => /[\u0600-\u06FF]/.test(k) === (lang === 'ar')) ?? intent.keywords[0] ?? '');
  }

  /** أعلى المنتجات تقييماً (في التصنيفات المطلوبة إن وُجدت) لعرضها كبدائل. */
  private popular(items: Product[], intent: ShoppingIntent): Product[] {
    const cats = new Set(intent.categoryIds);
    const inCats = items.filter((p) => cats.has(p.categoryId));
    const pool = inCats.length ? inCats : items;
    return [...pool]
      .filter((p) => (p.totalQuantity ?? 0) - (p.soldQuantity ?? 0) > 0 || p.offerType !== 'sale')
      .sort((a, b) => (b.ratingAvg ?? 0) - (a.ratingAvg ?? 0))
      .slice(0, 4);
  }

  // ===== السلة =====

  protected addAll(line: ChatLine): void {
    const b = line.bundle;
    if (!b) return;
    this.addRows(
      line,
      b.rows().flatMap((r, i) => (r.canBuy || r.canRent ? [i] : [])),
    );
  }

  protected addSelected(line: ChatLine): void {
    const b = line.bundle;
    if (!b) return;
    this.addRows(
      line,
      b.rows().flatMap((r, i) => (r.selected ? [i] : [])),
    );
  }

  /**
   * يضيف البنود المختارة دفعة واحدة بعد التحقق من التوفر الفعلي (للبيع أو لفترة التأجير).
   * ما لا تكفي كميته يُضاف منه المتاح، ويُبلَّغ الأدمن بالنقص.
   */
  protected addRows(line: ChatLine, indexes: number[]): void {
    const b = line.bundle;
    const lang = line.lang ?? this.siteLang();
    if (!b || b.adding()) return;
    const rows = indexes.map((i) => b.rows()[i]).filter((r): r is BundleRow => !!r);
    if (!rows.length) return;
    if (rows.some((r) => r.mode === 'rent') && !b.datesValid()) {
      this.toast.error('ai.assistant.needDates');
      return;
    }
    const start = b.start();
    const end = b.end();
    const opts = { context: silentContext() };
    b.adding.set(true);
    this.lastAdd = null;
    addRowsToCart(rows, start, end, {
      rentals: (id) => this.rentalsApi.getAll({ productId: id }, opts),
      orders: (id) => this.ordersApi.getAll({ companyId: id }, opts),
      cartItems: () => this.cart.items(),
      add: (item) => this.cart.add(item),
    }).subscribe({
      next: ({ added, partial, short }) => {
        b.adding.set(false);
        if (short.length) {
          const want = Math.max(...rows.map((r) => r.quantity));
          this.demand.report({
            query: rows.map((r) => r.product.name).join('، '),
            missing: short,
            kind: 'shortage',
            quantity: want,
          });
        }
        if (!added) {
          this.push({
            from: 'assistant',
            text: this.tl('ai.assistant.addedNone', lang),
            lang,
          });
          return;
        }
        b.added.set(true);
        this.toast.success('ai.assistant.addedMany', { n: added });
        this.push({
          from: 'assistant',
          text: [
            this.tl('ai.assistant.addedSummary', lang, { n: added }),
            partial.length ? this.tl('ai.assistant.addedPartial', lang, { items: partial.join('، ') }) : '',
          ]
            .filter(Boolean)
            .join('\n'),
          lang,
          actions: buildQuickActions(['cart']),
        });
      },
      // تعذّر التحقق من التوفر (الحجوزات أو الطلبات): لا نضيف شيئاً، ونعرض إعادة المحاولة.
      error: () => {
        b.adding.set(false);
        this.lastAdd = { line, indexes };
        this.push({
          from: 'assistant',
          text: this.tl('ai.assistant.availabilityFailed', lang),
          lang,
          error: true,
          choices: [{ label: this.tl('ai.assistant.retry', lang), icon: 'refresh', primary: true, action: 'retryAdd' }],
        });
      },
    });
  }

  // ===== الدعم =====

  /**
   * دعم العملاء (الميزة 14): النموذج يصنّف السؤال فقط، والجواب نصّ ثابت من ثوابت النظام
   * (وحالة طلبات العميل نفسه لسؤال «أين طلبي؟»)، ثم روابط إلى الصفحة المناسبة.
   */
  private support(message: string, lang: Lang): Observable<unknown> {
    return this.features.supportTopics(message).pipe(
      switchMap((topics) =>
        (topics.includes('status') ? this.loadRequests() : of([] as RequestBrief[])).pipe(
          tap((requests) =>
            this.push({
              from: 'assistant',
              text: this.supportText(topics, requests, lang),
              lang,
              links: [...requestLinks(requests), ...linksFor(topics)],
            }),
          ),
        ),
      ),
    );
  }

  private supportText(topics: SupportTopic[], requests: RequestBrief[], lang: Lang): string {
    const params = supportParams(SUPPORT_CONSTANTS);
    return topics
      .map((t) =>
        t === 'status' ? this.statusText(requests, lang) : this.tl(`ai.support.topic.${t}`, lang, params),
      )
      .join('\n\n');
  }

  private statusText(requests: RequestBrief[], lang: Lang): string {
    if (!this.auth.isLoggedIn()) return this.tl('ai.support.needLogin', lang);
    if (!requests.length) return this.tl('ai.support.noRequests', lang);
    const lines = requests.map((r) => {
      const when = r.paymentDeadline
        ? this.tl('ai.support.payBefore', lang, {
            when: r.paymentDeadline.slice(0, 16).replace('T', ' '),
          })
        : '';
      return `• ${this.tl(`ai.support.kind.${r.kind}`, lang)} #${r.id.slice(-4)}: ${this.tl(`status.${r.status}`, lang)}${when}`;
    });
    return [this.tl('ai.support.statusHeader', lang), ...lines].join('\n');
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

  // ===== الصوت =====

  protected listen(): void {
    if (this.busy() || this.listening()) return;
    this.listenSub?.unsubscribe();
    this.listening.set(true);
    this.listenSub = this.speech.listen(this.voiceLang()).subscribe({
      next: (chunk) => {
        this.setDraft(chunk.text);
        if (chunk.final) {
          this.listening.set(false);
          this.voiceTurn = true;
          this.send();
        }
      },
      error: (err: unknown) => {
        this.listening.set(false);
        const code = err instanceof SpeechError ? err.code : 'failed';
        if (code !== 'noSpeech') this.toast.error(`ai.voice.errors.${code}`);
      },
    });
  }

  protected stopListening(): void {
    if (!this.listening()) return;
    this.speech.stop();
  }

  /** يغيّر لغة الاستماع ويعيد البدء. */
  protected switchVoiceLang(): void {
    this.voiceLang.update((l) => (l === 'ar' ? 'en' : 'ar'));
    this.listenSub?.unsubscribe();
    this.listening.set(false);
    this.setDraft('');
    this.listen();
  }

  // ===== المرفقات =====

  protected pickFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (file) void this.attach(file);
  }

  protected paste(event: ClipboardEvent): void {
    const file = Array.from(event.clipboardData?.files ?? []).find((f) =>
      f.type.startsWith('image/'),
    );
    if (file) {
      event.preventDefault();
      void this.attach(file);
    }
  }

  private async attach(file: File): Promise<void> {
    const kind = file.type.startsWith('image/')
      ? 'image'
      : file.type.startsWith('video/')
        ? 'video'
        : null;
    if (!kind) {
      this.toast.error('ai.assistant.unsupportedFile');
      return;
    }
    if (kind === 'video' && file.size > MAX_VIDEO_BYTES) {
      this.toast.error('ai.assistant.videoTooLarge');
      return;
    }
    this.attachment.set({ file, kind, preview: null });
    try {
      const preview =
        kind === 'image'
          ? await loadAndDownscale(file, 320)
          : (await extractVideoFrames(file, 1, 320))[0] ?? null;
      if (this.attachment()?.file === file) this.attachment.set({ file, kind, preview });
    } catch {
      if (this.attachment()?.file === file) {
        this.attachment.set(null);
        this.toast.error('ai.assistant.mediaError');
      }
    }
  }

  /** صورة مصغّرة، أو 3 إطارات من الفيديو، بصيغة Base64 لنموذج الرؤية. */
  private loadMedia(att: Attachment): Observable<string[]> {
    return from(
      att.kind === 'image'
        ? loadAndDownscale(att.file, 768).then((src) => [src])
        : extractVideoFrames(att.file, 3, 768),
    ).pipe(
      map((frames) => {
        if (!frames.length) throw new Error('MEDIA');
        return frames.map(stripDataUrl);
      }),
      catchError((err) => {
        throw err instanceof AiError ? err : new Error('MEDIA');
      }),
    );
  }

  // ===== عام =====

  protected cancel(): void {
    this.running?.unsubscribe();
    this.busy.set(false);
    this.orb.set('off');
    this.push({
      from: 'assistant',
      text: this.tl('ai.assistant.cancelled', this.lang()),
      lang: this.lang(),
    });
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

  private push(line: ChatLine, speak = true): void {
    if (line.from === 'assistant' && this.greetNext && line.text && !line.error) {
      this.greetNext = false;
      line.text = `${this.tl('ai.sales.hello', line.lang)}\n${line.text}`;
    }
    this.lines.update((l) => [...l, line]);
    this.scrollToEnd(line.from === 'user');
    if (speak && line.from === 'assistant' && line.text && (this.voiceTurn || this.speakReplies())) {
      this.speech.speak(line.text, line.lang ?? this.lang());
    }
    if (line.from === 'assistant') this.voiceTurn = this.voiceTurn && !line.text;
  }

  /** يبقي آخر رد ظاهراً، إلا إن صعد العميل ليقرأ ما سبق (رسالته هو تعيده للأسفل دائماً). */
  private scrollToEnd(force = true): void {
    const el = this.logEl()?.nativeElement;
    const near = !el || el.scrollHeight - el.scrollTop - el.clientHeight < 160;
    queueMicrotask(() => {
      const box = this.logEl()?.nativeElement;
      if (box && (force || near)) box.scrollTop = box.scrollHeight;
    });
  }
}
