import { QUALITY_WEIGHTS } from '../../../core/utils/stats.utils';
import { LEVEL_THRESHOLDS, MIN_DECIDED_REQUESTS } from '../../../core/utils/supplier-score.utils';
import { Component, computed, DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { catchError, forkJoin, from, map, Observable, of, Subscription, switchMap, throwError } from 'rxjs';
import { Role, User } from '../../../core/models';
import { AuthService } from '../../../core/services/auth.service';
import { AiService } from '../../../core/services/ai.service';
import { CREATE_PAGES, OwnedItem, PendingItem, SecretaryActionsService } from '../../../core/services/secretary-actions.service';
import { VoiceFillService } from '../voice-fill/voice-fill.service';
import { LanguageService } from '../../../core/services/language.service';
import { NotificationFeedService } from '../../../core/services/notification-feed.service';
import { RfqService } from '../../../core/services/rfq.service';
import { SpeechError, SpeechService } from '../../../core/services/speech.service';
import { StatsService } from '../../../core/services/stats.service';
import {
  attentionCount,
  bestMatches,
  BriefingData,
  BriefingLine,
  buildBriefing,
  matchCommand,
  matchConfirm,
  missingNames,
  openRfqCount,
  pluralKey,
  workloadFrom,
  speechParts,
  confirmStillValid,
  ConfirmContext,
  isNegatedAction,
  orderSelector,
  isViewRequest,
  isScoreQuestion,
  statusOfView,
  acceptsStatus,
  resolveTarget,
} from '../../../core/utils/secretary.utils';
import { SecretaryEntry, SecretaryHistoryComponent } from './secretary-history.component';
import { todayLocal } from '../../../core/utils/date.utils';
import { foldText } from '../../../core/utils/text.utils';
import { SIDEBAR_ITEMS } from '../sidebar/sidebar.component';

type SecretaryRole = BriefingData['role'];
const ROLES: SecretaryRole[] = ['Company', 'ServiceProvider', 'Admin'];
interface Decision {
  action: 'open' | 'create' | 'fill' | 'save' | 'delete' | 'accept' | 'reject' | 'reply';
  path: string | null;
  target: string | null;
  details: string | null;
  reply: string;
}
const DECISION_SCHEMA = {
  type: 'object',
  properties: {
    action: { type: 'string', enum: ['open', 'create', 'fill', 'save', 'delete', 'accept', 'reject', 'reply'] },
    path: { type: ['string', 'null'] },
    target: { type: ['string', 'null'] },
    details: { type: ['string', 'null'] },
    reply: { type: 'string' },
  },
  required: ['action', 'path', 'target', 'details', 'reply'],
};
/** أفعال تنفيذ (لا تنقّل): تذهب للنموذج الذكي بدل مطابقة اسم الصفحة. */
const ACTION_VERBS = /(^|\s)(اضف|ضيف|انشئ|اعمل|سوي|احذف|امسح|شيل|احذفي|اقبل|وافق|ارفض|عبي|عبو|املا|احفظ|سجل|add|create|new|delete|remove|accept|approve|reject|fill|save)(\s|$)/;
/** كلمات بديلة لكل صفحة، يفهمها الأمر قبل اللجوء للنموذج («بدي أشوف تقاريري»). */
const ALIASES: Record<string, string> = {
  products: 'منتجات معدات بضاعه كراسي طاولات products equipment items',
  orders: 'طلبات طلبيات مشتريات orders purchases',
  rentals: 'تاجير ايجار تأجيرات rentals rent',
  inventory: 'مخزون جرد مخازن inventory stock',
  calendar: 'تقويم جدول مواعيد calendar schedule',
  packages: 'باقات حزم packages bundles',
  rfqs: 'عروض اسعار تسعيرات quotes quote rfq',
  opportunities: 'فرص سوق opportunities market',
  messages: 'رسائل محادثات دردشه messages chat inbox',
  reports: 'تقارير تقرير احصائيات reports analytics',
  profile: 'ملف حسابي ملفي الشركه profile account',
  services: 'خدمات services',
  bookings: 'حجوزات bookings reservations',
  ai: 'ذكاء اصطناعي ادوات assistant ai tools',
};
/** كم مرة تُحدَّث شارة «ينتظرك» تلقائياً. */
const REFRESH_MS = 5 * 60_000;

/** سطر معروض: مفتاح ترجمة يُترجَم عند العرض (فيتبع اللغة إن تغيّرت)، أو نص جاهز. */
interface Msg {
  key?: string;
  params?: Record<string, unknown>;
  text?: string;
  link?: string;
  tone: BriefingLine['tone'];
  icon: string;
}

/**
 * السكرتير الذكي «ريفا» في لوحات الشركات والمزوّدين والأدمن: شخصية هلامية عائمة بجانب الشاشة،
 * وليست نافذة دردشة. تتحدث بصوتها، وتظهر جملتها الحالية فوقها كتعليق قصير، وشريط تحكم صغير:
 * ✎ كتابة أمر، 🎤 أمر صوتي، ● تشغيل/إيقاف الموجز، 🔊 تشغيل/كتم صوتها.
 * - الموجز مرتّب بالأهمية، بصيغ جمع صحيحة، ويُقرأ بلغة الواجهة (وكل جملة بلغتها).
 * - تنبّه دون إزعاج: شارة بعدد ما ينتظر، وتحية نصية مرة واحدة في الجلسة بلا صوت تلقائي.
 */
@Component({
  selector: 'app-ai-secretary',
  imports: [FormsModule, MatIconModule, RouterLink, TranslatePipe, SecretaryHistoryComponent],
  template: `
    @if (role()) {
      <div class="dock">
        @if (nudge()) {
          <div class="bubble nudge" role="status">
            <p dir="auto">{{ nudge() }}</p>
            <button type="button" class="link" (click)="dismissNudge()">{{ 'secretary.nudgeDismiss' | translate }}</button>
          </div>
        }

        @if (expanded() && showHistory()) {
          <app-secretary-history [entries]="history()" (replay)="replay($event)" (closed)="showHistory.set(false)" />
        }

        @if (expanded() && (caption() || status())) {
          <div class="bubble" [class]="caption()?.tone ?? 'plain'" role="status" aria-live="polite">
            @if (status()) {
              <p class="muted" dir="auto">{{ status() }}</p>
            } @else if (caption(); as c) {
              <p dir="auto">{{ c.text }}</p>
              @if (c.link) {
                <a class="go" [routerLink]="c.link" (click)="close()">
                  {{ 'secretary.go' | translate }}<mat-icon class="flip" aria-hidden="true">arrow_forward</mat-icon>
                </a>
              }
              @if (confirm()) {
                <div class="yn">
                  <button type="button" class="yes" (click)="answer(true)">{{ 'secretary.yes' | translate }}</button>
                  <button type="button" class="no" (click)="answer(false)">{{ 'secretary.no' | translate }}</button>
                </div>
              }
              @if (total() > 1) {
                <span class="dots" aria-hidden="true">
                  @for (d of dots(); track $index) {
                    <i [class.on]="$index === shown()"></i>
                  }
                </span>
              }
            }
          </div>
        }

        <button
          type="button"
          class="char"
          [class.talking]="speech.speaking()"
          [class.listening]="speech.listening()"
          (click)="toggle()"
          [attr.aria-expanded]="expanded()"
          [attr.aria-label]="'secretary.name' | translate"
          [title]="'secretary.name' | translate"
        >
          <span class="fig" aria-hidden="true">
            <span class="arm l"></span>
            <span class="arm r"></span>
            <span class="leg l"></span>
            <span class="leg r"></span>
            <span class="torso"></span>
            <span class="blob">
              <span class="eyes"><i></i><i></i></span>
              <span class="mouth"></span>
              <span class="cheek l"></span>
              <span class="cheek r"></span>
              <span class="shine"></span>
            </span>
            <span class="headset">
              <i class="ear l"></i>
              <i class="ear r"></i>
              <i class="boom"></i>
            </span>
          </span>
          @if (attention() > 0 && !expanded()) {
            <span class="badge">{{ attention() > 9 ? '9+' : attention() }}</span>
          }
        </button>

        @if (expanded()) {
          @if (typing()) {
            <form class="ask" (ngSubmit)="submit()">
              <input
                name="q"
                [(ngModel)]="typed"
                autocomplete="off"
                [attr.aria-label]="'secretary.inputLabel' | translate"
                [placeholder]="'secretary.inputPlaceholder' | translate"
              />
              <button type="submit" class="ib" [disabled]="!typed.trim()" [attr.aria-label]="'secretary.send' | translate">
                <mat-icon class="flip">send</mat-icon>
              </button>
            </form>
          }
          <div class="bar" role="toolbar" [attr.aria-label]="'secretary.name' | translate">
            <button
              type="button"
              class="ib"
              [class.active]="typing()"
              (click)="typing.set(!typing())"
              [attr.aria-label]="'secretary.inputLabel' | translate"
              [title]="'secretary.inputLabel' | translate"
            >
              <mat-icon>edit_square</mat-icon>
            </button>
            <button
              type="button"
              class="ib"
              [class.active]="showHistory()"
              [attr.aria-pressed]="showHistory()"
              (click)="showHistory.set(!showHistory())"
              [attr.aria-label]="'secretary.history' | translate"
              [title]="'secretary.history' | translate"
            >
              <mat-icon>history</mat-icon>
            </button>
            <button
              type="button"
              class="ib"
              [class.live]="speech.listening()"
              (click)="listen()"
              [attr.aria-label]="'secretary.listen' | translate"
              [title]="'secretary.listen' | translate"
            >
              <mat-icon>{{ speech.canListen ? 'mic' : 'mic_off' }}</mat-icon>
            </button>
            <span class="sep"></span>
            <button
              type="button"
              class="orb"
              [class.on]="speech.speaking() || busy()"
              (click)="speech.speaking() || busy() ? stop() : play()"
              [attr.aria-label]="(speech.speaking() || busy() ? 'secretary.stop' : 'secretary.play') | translate"
              [title]="(speech.speaking() || busy() ? 'secretary.stop' : 'secretary.play') | translate"
            ></button>
            <span class="sep"></span>
            <button
              type="button"
              class="ib"
              role="switch"
              [attr.aria-checked]="voiceOn()"
              (click)="toggleVoice()"
              [attr.aria-label]="(voiceOn() ? 'secretary.voiceOn' : 'secretary.voiceOff') | translate"
              [title]="(voiceOn() ? 'secretary.voiceOn' : 'secretary.voiceOff') | translate"
            >
              <mat-icon>{{ voiceOn() ? 'volume_up' : 'volume_off' }}</mat-icon>
            </button>
          </div>
        }
      </div>
    }
  `,
  styles: `
    :host {
      position: fixed;
      inset-block-end: 16px;
      inset-inline-end: 16px;
      z-index: 900;
    }
    .dock {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 6px;
      inline-size: min(300px, calc(100vw - 32px));
      pointer-events: none;
    }
    .dock > * {
      pointer-events: auto;
    }
    /* الشخصية: كتلة هلامية بألوان الموقع، تتمايل وتتنفس ويتغيّر شكلها ببطء */
    .char {
      position: relative;
      inline-size: 84px;
      block-size: 110px;
      padding: 0;
      border: 0;
      background: none;
      cursor: pointer;
      animation: float 4s ease-in-out infinite;
    }
    .fig {
      position: absolute;
      inset: 0;
    }
    .blob {
      position: absolute;
      inset-block-start: 0;
      inset-inline-start: 9px;
      inline-size: 66px;
      block-size: 60px;
      z-index: 3;
      display: block;
      border-radius: 58% 42% 54% 46% / 52% 58% 42% 48%;
      background:
        radial-gradient(circle at 24% 22%, color-mix(in srgb, var(--brand-rose) 55%, #ffd5ea) 0, transparent 48%),
        radial-gradient(circle at 80% 30%, var(--brand-silver, #c5c9ce) 0, transparent 50%),
        linear-gradient(160deg, color-mix(in srgb, var(--brand-rose) 78%, #fff), var(--brand-rose) 55%, var(--brand-wine, #4c2030));
      box-shadow:
        inset 9px 9px 18px rgba(255, 255, 255, 0.55),
        inset -12px -14px 24px color-mix(in srgb, var(--brand-wine, #4c2030) 60%, transparent),
        0 14px 18px -6px rgba(38, 35, 43, 0.4);
      animation: morph 7s ease-in-out infinite;
    }
    .eyes {
      position: absolute;
      inset-block-start: 46%;
      inset-inline: 0;
      display: flex;
      justify-content: center;
      gap: 20px;
      animation: blink 5s infinite;
    }
    .eyes i {
      inline-size: 4px;
      block-size: 11px;
      border-radius: 4px;
      box-shadow: 0 0 6px rgba(255, 255, 255, 0.6);
      background: #fff;
    }
    .mouth {
      position: absolute;
      inset-block-start: 66%;
      inset-inline-start: calc(50% - 8px);
      inline-size: 16px;
      block-size: 7px;
      border-block-end: 3px solid #fff;
      border-radius: 0 0 14px 14px;
      transition: all 0.15s;
    }
    /* الجسم: صدر وذراعان ورجلان بتدرّج ألوان الموقع */
    .torso {
      position: absolute;
      inset-block-start: 52px;
      inset-inline-start: 23px;
      inline-size: 38px;
      block-size: 36px;
      z-index: 2;
      border-radius: 42% 42% 38% 38% / 34% 34% 50% 50%;
      background: linear-gradient(170deg, color-mix(in srgb, var(--brand-rose) 80%, #fff), var(--brand-rose) 45%, var(--brand-wine, #4c2030));
      box-shadow:
        inset 5px 5px 10px rgba(255, 255, 255, 0.35),
        inset -6px -8px 12px color-mix(in srgb, var(--brand-wine, #4c2030) 55%, transparent);
    }
    .arm {
      position: absolute;
      inset-block-start: 58px;
      inline-size: 11px;
      block-size: 30px;
      z-index: 1;
      border-radius: 11px;
      background: linear-gradient(90deg, color-mix(in srgb, var(--brand-rose) 85%, #fff), var(--brand-rose));
      transform-origin: 50% 10%;
    }
    .arm.l {
      inset-inline-start: 14px;
      transform: rotate(14deg);
      animation: sway 4s ease-in-out infinite;
    }
    .arm.r {
      inset-inline-start: 59px;
      transform: rotate(-14deg);
      animation: sway 4s ease-in-out infinite reverse;
    }
    .leg {
      position: absolute;
      inset-block-start: 82px;
      inline-size: 13px;
      block-size: 22px;
      z-index: 1;
      border-radius: 6px 6px 8px 8px;
      background: linear-gradient(90deg, var(--brand-rose), var(--brand-wine, #4c2030));
    }
    .leg::after {
      content: '';
      position: absolute;
      inset-block-end: -3px;
      inline-size: 19px;
      block-size: 9px;
      border-radius: 50%;
      background: var(--brand-wine, #4c2030);
    }
    .leg.l {
      inset-inline-start: 27px;
    }
    .leg.l::after {
      inset-inline-start: -5px;
    }
    .leg.r {
      inset-inline-start: 44px;
    }
    .leg.r::after {
      inset-inline-start: -1px;
    }
    .char.talking .arm.l {
      animation: gesture 0.7s ease-in-out infinite;
    }
    .char.talking .arm.r {
      animation: gesture 0.7s ease-in-out infinite reverse;
    }
    .char.talking .leg.l {
      animation: step 0.7s ease-in-out infinite;
    }
    .char.talking .leg.r {
      animation: step 0.7s ease-in-out infinite reverse;
    }
    .char.listening .arm.r {
      animation: none;
      transform: rotate(150deg);
    }
    /* لمسات مهنية: سماعة، لمعان، وجنتان، ياقة وبطاقة اسم، ظل أرضي */
    .shine {
      position: absolute;
      inset-block-start: 7px;
      inset-inline-start: 11px;
      inline-size: 20px;
      block-size: 10px;
      border-radius: 50%;
      background: rgba(255, 255, 255, 0.5);
      filter: blur(3px);
      transform: rotate(-24deg);
    }
    .cheek {
      position: absolute;
      inset-block-start: 62%;
      inline-size: 11px;
      block-size: 7px;
      border-radius: 50%;
      background: color-mix(in srgb, #ff9db5 70%, var(--brand-rose));
      opacity: 0.55;
      filter: blur(1.5px);
    }
    .cheek.l {
      inset-inline-start: 9px;
    }
    .cheek.r {
      inset-inline-end: 9px;
    }
    .headset {
      position: absolute;
      inset-block-start: -3px;
      inset-inline-start: 7px;
      inline-size: 70px;
      block-size: 44px;
      z-index: 4;
      pointer-events: none;
      border: 3px solid var(--brand-ink, #26232b);
      border-bottom: 0;
      border-radius: 40px 40px 0 0;
    }
    .ear {
      position: absolute;
      inset-block-start: 27px;
      inline-size: 9px;
      block-size: 18px;
      border-radius: 6px;
      background: linear-gradient(90deg, var(--brand-ink, #26232b), color-mix(in srgb, var(--brand-ink, #26232b) 70%, var(--brand-rose)));
      box-shadow: 0 0 0 2px color-mix(in srgb, var(--brand-silver, #c5c9ce) 70%, transparent);
    }
    .ear.l {
      inset-inline-start: -8px;
    }
    .ear.r {
      inset-inline-end: -8px;
    }
    .boom {
      position: absolute;
      inset-block-start: 40px;
      inset-inline-start: -5px;
      inline-size: 16px;
      block-size: 14px;
      border-inline-start: 3px solid var(--brand-ink, #26232b);
      border-block-end: 3px solid var(--brand-ink, #26232b);
      border-end-start-radius: 14px;
    }
    .boom::after {
      content: '';
      position: absolute;
      inset-block-end: -5px;
      inset-inline-end: -4px;
      inline-size: 7px;
      block-size: 7px;
      border-radius: 50%;
      background: var(--brand-silver, #c5c9ce);
      box-shadow: 0 0 0 2px var(--brand-ink, #26232b);
    }
    .torso::before {
      content: '';
      position: absolute;
      inset-block-start: 0;
      inset-inline-start: 11px;
      inline-size: 16px;
      block-size: 15px;
      background: var(--brand-marble, #fcfcfd);
      clip-path: polygon(0 0, 100% 0, 50% 100%);
    }
    .torso::after {
      content: '';
      position: absolute;
      inset-block-start: 20px;
      inset-inline-start: 6px;
      inline-size: 11px;
      block-size: 7px;
      border-radius: 2px;
      background: var(--brand-silver, #c5c9ce);
      box-shadow: inset 0 -2px 0 rgba(76, 32, 48, 0.35);
    }
    .arm::after {
      content: '';
      position: absolute;
      inset-block-end: -4px;
      inset-inline-start: -1px;
      inline-size: 13px;
      block-size: 13px;
      border-radius: 50%;
      background: radial-gradient(circle at 35% 30%, #fff, var(--brand-silver, #c5c9ce));
    }
    .fig::after {
      content: '';
      position: absolute;
      inset-block-end: -4px;
      inset-inline-start: 12px;
      inline-size: 60px;
      block-size: 9px;
      border-radius: 50%;
      background: radial-gradient(ellipse, rgba(38, 35, 43, 0.45), transparent 70%);
      z-index: 0;
    }
    .char:hover .blob {
      filter: brightness(1.05);
    }
    .char.talking .blob {
      animation: morph 2.2s ease-in-out infinite, talk-squish 0.5s ease-in-out infinite;
    }
    .char.talking .mouth {
      animation: mouth 0.32s ease-in-out infinite;
    }
    .char.listening .eyes i {
      block-size: 13px;
    }
    .char.listening .blob {
      animation: morph 2.6s ease-in-out infinite, talk-squish 1.2s ease-in-out infinite;
    }
    .char:focus-visible,
    .ib:focus-visible,
    .orb:focus-visible {
      outline: 3px solid var(--brand-silver, #c5c9ce);
      outline-offset: 3px;
      border-radius: 14px;
    }
    .badge {
      position: absolute;
      inset-block-start: 0;
      inset-inline-end: 4px;
      min-inline-size: 22px;
      block-size: 22px;
      padding: 0 6px;
      border: 2px solid var(--surface-solid, #fff);
      border-radius: 99px;
      background: var(--danger, #dc2626);
      color: #fff;
      font-size: 12px;
      font-weight: 700;
      line-height: 18px;
      text-align: center;
    }
    /* شريط التحكم */
    .bar {
      display: flex;
      align-items: center;
      gap: 4px;
      padding: 6px 8px;
      border-radius: 99px;
      background: #17151b;
      box-shadow: 0 8px 24px rgba(38, 35, 43, 0.4);
    }
    .sep {
      inline-size: 1px;
      block-size: 24px;
      background: rgba(255, 255, 255, 0.18);
    }
    .ib {
      display: grid;
      place-items: center;
      inline-size: 40px;
      block-size: 40px;
      padding: 0;
      border: 0;
      border-radius: 50%;
      background: transparent;
      color: #fff;
      cursor: pointer;
    }
    .ib:hover {
      background: rgba(255, 255, 255, 0.14);
    }
    .ib.active {
      background: rgba(255, 255, 255, 0.22);
    }
    .ib.live {
      background: var(--success, #16a34a);
      animation: pulse 0.9s ease-in-out infinite;
    }
    .ib:disabled {
      opacity: 0.4;
      cursor: default;
    }
    .orb {
      inline-size: 44px;
      block-size: 44px;
      margin-inline: 4px;
      padding: 0;
      border: 0;
      border-radius: 50%;
      background: radial-gradient(circle at 35% 30%, #93c5fd, #3b82f6 55%, #1e40af);
      cursor: pointer;
      box-shadow: 0 0 14px rgba(59, 130, 246, 0.55);
      transition: transform 0.15s;
    }
    .orb:hover {
      transform: scale(1.06);
    }
    .orb.on {
      animation: orb 1.1s ease-in-out infinite;
    }
    /* التعليق والتنبيه */
    .bubble {
      display: grid;
      gap: 6px;
      justify-items: start;
      inline-size: 100%;
      padding: 12px 14px;
      border: 1px solid var(--border, #dbd8de);
      border-inline-start: 4px solid var(--brand-silver, #c5c9ce);
      border-radius: 16px;
      background: var(--surface-solid, #fff);
      color: var(--text, #26232b);
      box-shadow: 0 8px 24px rgba(38, 35, 43, 0.22);
      animation: pop 0.2s ease-out;
    }
    .bubble.urgent {
      border-inline-start-color: var(--danger, #dc2626);
    }
    .bubble.info {
      border-inline-start-color: var(--primary, #4c2030);
    }
    .bubble p {
      margin: 0;
      line-height: 1.7;
      overflow-wrap: anywhere;
    }
    .muted {
      color: var(--muted, #615c69);
      font-style: italic;
    }
    .go {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 3px 12px;
      border-radius: 99px;
      background: var(--accent-soft, #c5c9ce);
      color: var(--primary, #4c2030);
      font-size: 0.85rem;
      font-weight: 700;
      text-decoration: none;
    }
    .go mat-icon {
      inline-size: 16px;
      block-size: 16px;
      font-size: 16px;
    }
    :host-context([dir='rtl']) .flip {
      transform: scaleX(-1);
    }
    .yn {
      display: flex;
      gap: 8px;
    }
    .yn button {
      padding: 6px 18px;
      border: 1px solid var(--primary, #4c2030);
      border-radius: 99px;
      background: transparent;
      color: var(--primary, #4c2030);
      font: inherit;
      font-weight: 700;
      cursor: pointer;
    }
    .yn .yes {
      background: var(--primary, #4c2030);
      color: var(--on-primary, #fff);
    }
    .dots {
      display: flex;
      gap: 4px;
    }
    .dots i {
      inline-size: 6px;
      block-size: 6px;
      border-radius: 50%;
      background: var(--border, #dbd8de);
    }
    .dots i.on {
      background: var(--primary, #4c2030);
    }
    .link {
      padding: 0;
      border: 0;
      background: none;
      color: var(--primary, #4c2030);
      font: inherit;
      font-weight: 700;
      cursor: pointer;
    }
    .ask {
      display: flex;
      align-items: center;
      inline-size: 100%;
      padding-inline: 14px 4px;
      border-radius: 99px;
      background: #17151b;
      box-shadow: 0 8px 24px rgba(38, 35, 43, 0.4);
    }
    .ask input {
      flex: 1;
      min-inline-size: 0;
      border: 0;
      outline: none;
      background: transparent;
      color: #fff;
      font: inherit;
      padding-block: 10px;
    }
    .ask input::placeholder {
      color: rgba(255, 255, 255, 0.55);
    }
    @keyframes sway {
      50% {
        transform: rotate(5deg);
      }
    }
    @keyframes gesture {
      0%,
      100% {
        transform: rotate(14deg);
      }
      50% {
        transform: rotate(48deg);
      }
    }
    @keyframes step {
      50% {
        transform: translateY(-3px);
      }
    }
    @keyframes float {
      50% {
        transform: translateY(-5px);
      }
    }
    @keyframes morph {
      0%,
      100% {
        border-radius: 58% 42% 54% 46% / 52% 58% 42% 48%;
      }
      33% {
        border-radius: 46% 54% 44% 56% / 58% 46% 54% 42%;
      }
      66% {
        border-radius: 52% 48% 60% 40% / 44% 56% 44% 56%;
      }
    }
    @keyframes talk-squish {
      50% {
        transform: scale(1.04, 0.95);
      }
    }
    @keyframes blink {
      0%,
      94%,
      100% {
        transform: scaleY(1);
      }
      97% {
        transform: scaleY(0.12);
      }
    }
    @keyframes mouth {
      50% {
        block-size: 10px;
        inline-size: 12px;
        inset-inline-start: calc(50% - 6px);
        border-radius: 50%;
        border: 0;
        background: #fff;
      }
    }
    @keyframes pulse {
      50% {
        opacity: 0.6;
      }
    }
    @keyframes orb {
      50% {
        box-shadow: 0 0 26px rgba(59, 130, 246, 0.95);
        transform: scale(1.1);
      }
    }
    @keyframes pop {
      from {
        opacity: 0;
        transform: translateY(6px) scale(0.97);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .char,
      .blob,
      .arm,
      .leg,
      .char.talking .arm,
      .char.talking .leg,
      .char.talking .blob,
      .char.listening .blob,
      .char.talking .mouth,
      .eyes,
      .orb.on,
      .ib.live,
      .bubble {
        animation: none;
      }
    }
  `,
})
export class AiSecretaryComponent {
  protected readonly speech = inject(SpeechService);
  private readonly auth = inject(AuthService);
  private readonly stats = inject(StatsService);
  private readonly rfqs = inject(RfqService);
  private readonly feed = inject(NotificationFeedService);
  private readonly translate = inject(TranslateService);
  private readonly language = inject(LanguageService);
  private readonly router = inject(Router);
  private readonly ai = inject(AiService);
  private readonly actions = inject(SecretaryActionsService);
  private readonly forms = inject(VoiceFillService);

  protected readonly role = computed<SecretaryRole | null>(() => {
    const r = this.auth.currentUser()?.role as Role | undefined;
    return r && (ROLES as string[]).includes(r) ? (r as SecretaryRole) : null;
  });
  protected readonly expanded = signal(false);
  protected readonly typing = signal(false);
  protected readonly busy = signal(false);
  protected readonly status = signal('');
  protected readonly attention = signal(0);
  protected readonly nudge = signal('');
  protected typed = '';
  /** عملية مؤثرة تنتظر «نعم/لا» من المستخدم قبل أن تُنفَّذ. */
  protected readonly confirm = signal<{ run: () => Observable<unknown>; done: Msg; failBusy?: Msg; ctx: ConfirmContext } | null>(null);
  /** سجل نصي لآخر الأوامر والردود (يُمسح مع تبديل الحساب). */
  protected readonly history = signal<SecretaryEntry[]>([]);
  protected readonly showHistory = signal(false);
  private pendingAsk: string | null = null;
  private entryId = 0;
  private historyOwner: string | undefined;

  private historyKey(id: string): string {
    return `ai.secretary.history.${id}`;
  }

  /** السجل يبقى طوال الجلسة (تحديث الصفحة، تنقّل بين اللوحات) لنفس الحساب فقط. */
  private loadHistory(id?: string): SecretaryEntry[] {
    if (!id) return [];
    try {
      const v: unknown = JSON.parse(sessionStorage.getItem(this.historyKey(id)) ?? '[]');
      return Array.isArray(v)
        ? (v as SecretaryEntry[]).filter((e) => e && typeof e.id === 'number' && Array.isArray(e.replies)).slice(-8)
        : [];
    } catch {
      return [];
    }
  }

  private saveHistory(): void {
    const id = this.auth.currentUser()?.id;
    if (!id) return;
    try {
      sessionStorage.setItem(this.historyKey(id), JSON.stringify(this.history()));
    } catch {
      // التخزين ممتلئ أو ممنوع: السجل يبقى في الذاكرة فقط.
    }
  }

  private readonly msgs = signal<Msg[]>([]);
  /** الجملة المعروضة الآن (تتقدّم مع الصوت). */
  protected readonly shown = signal(0);
  protected readonly total = computed(() => this.msgs().length);
  protected readonly dots = computed(() => this.msgs().map((_, i) => i));
  /** تُترجَم عند العرض، فيتبدّل نصها مع لغة الواجهة دون إعادة جلب. */
  protected readonly caption = computed(() => {
    this.language.lang();
    const m = this.msgs()[this.shown()];
    return m ? { text: m.text ?? this.tl(m.key!, m.params), link: m.link, tone: m.tone, icon: m.icon } : null;
  });
  private readonly voiceVersion = signal(0);
  /** صوت السكرتيرة مفعّل (يُحفظ لكل حساب). إن كُتم فالكلام يظهر مكتوباً فقط. */
  protected readonly voiceOn = computed(() => {
    this.voiceVersion();
    const id = this.auth.currentUser()?.id;
    return !id || localStorage.getItem(`ai.secretary.voice.${id}`) !== 'off';
  });
  private sub?: Subscription;
  private listenSub?: Subscription;
  private nudgeTimer?: ReturnType<typeof setTimeout>;
  private stepTimer?: ReturnType<typeof setInterval>;
  private warnedVoice = false;

  constructor() {
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(() => {
      this.sub?.unsubscribe();
      this.listenSub?.unsubscribe();
      clearTimeout(this.nudgeTimer);
      clearInterval(this.stepTimer);
      this.speech.stopSpeaking();
    });
    // تبديل اللغة أثناء القراءة: نوقف الصوت (كان بلغة قديمة)، والنص المعروض يُعاد ترجمته وحده.
    let first = true;
    effect(() => {
      this.language.lang();
      if (first) {
        first = false;
        return;
      }
      untracked(() => {
        this.speech.stopSpeaking();
        clearInterval(this.stepTimer);
        this.nudge.set('');
      });
    });
    // تبديل الحساب: لا سجل ولا تأكيد معلّق من حساب آخر.
    effect(() => {
      const id = this.auth.currentUser()?.id;
      untracked(() => {
        // خروج أو تبديل حساب: يُمسح سجل الحساب السابق من التخزين، ويُحمَّل سجل الحساب الجديد.
        if (this.historyOwner && this.historyOwner !== id) {
          try {
            sessionStorage.removeItem(this.historyKey(this.historyOwner));
          } catch {
            // لا شيء
          }
        }
        this.historyOwner = id;
        this.history.set(this.loadHistory(id));
        this.entryId = Math.max(0, ...this.history().map((e) => e.id));
        this.confirm.set(null);
        this.pendingAsk = null;
      });
    });
    // بعد تسجيل الدخول: تحديث «ما ينتظرك» بصمت، ثم كل 5 دقائق، وتحية نصية مرة واحدة في الجلسة.
    effect((onCleanup) => {
      const user = this.auth.currentUser();
      const role = this.role();
      if (!user || !role) return;
      const first = setTimeout(() => this.refresh(user, role, true), 1500);
      const every = setInterval(() => this.refresh(user, role, false), REFRESH_MS);
      onCleanup(() => {
        clearTimeout(first);
        clearInterval(every);
      });
    });
  }

  /** الضغط على الشخصية يُظهر شريط التحكم أو يخفيه. */
  protected toggle(): void {
    if (this.expanded()) return this.close();
    this.dismissNudge();
    this.expanded.set(true);
  }

  protected dismissNudge(): void {
    clearTimeout(this.nudgeTimer);
    this.nudge.set('');
  }

  protected toggleVoice(): void {
    const id = this.auth.currentUser()?.id;
    if (!id) return;
    const next = !this.voiceOn();
    localStorage.setItem(`ai.secretary.voice.${id}`, next ? 'on' : 'off');
    this.voiceVersion.update((v) => v + 1);
    if (!next) this.speech.stopSpeaking();
  }

  /** ● الموجز: يجمع الأرقام من الحساب ثم يقرؤها جملة جملة. */
  protected play(): void {
    const user = this.auth.currentUser();
    const role = this.role();
    if (!user || !role) return;
    this.stop();
    this.dismissNudge();
    this.expanded.set(true);
    this.msgs.set([]);
    this.status.set(this.t('secretary.preparing'));
    this.busy.set(true);
    this.sub = this.collect(user, role).subscribe({
      next: (data) => {
        this.busy.set(false);
        this.status.set('');
        this.attention.set(attentionCount(data));
        const key = `ai.secretary.last.${user.id}`;
        let previous: BriefingData['previous'] = null;
        try {
          previous = JSON.parse(localStorage.getItem(key) ?? 'null');
        } catch {
          previous = null;
        }
        const lines = buildBriefing({ ...data, previous });
        localStorage.setItem(key, JSON.stringify({ pending: data.pending, at: new Date().toISOString() }));
        this.say(lines.map((l) => ({ key: l.key, params: l.params, link: l.link, tone: l.tone, icon: l.icon })));
      },
      error: () => {
        this.busy.set(false);
        this.status.set('');
        this.say([{ key: 'secretary.error', tone: 'plain', icon: 'error_outline' }]);
      },
    });
  }

  protected stop(): void {
    this.sub?.unsubscribe();
    clearInterval(this.stepTimer);
    this.busy.set(false);
    this.speech.stopSpeaking();
  }

  protected close(): void {
    this.stop();
    this.stopListening();
    this.expanded.set(false);
    this.confirm.set(null);
    this.typing.set(false);
    this.status.set('');
    this.msgs.set([]);
  }

  protected submit(): void {
    const text = this.typed.trim();
    this.typed = '';
    if (text) this.command(text);
  }

  /** 🎤 أمر صوتي: «افتحي الطلبات»، «عروض الأسعار»، «شو عندي؟». */
  protected listen(): void {
    if (this.speech.listening()) return this.stopListening();
    if (!this.speech.canListen) {
      this.say([{ text: this.t('ai.voice.errors.unsupported'), tone: 'plain', icon: 'mic_off' }]);
      return;
    }
    this.stop();
    this.expanded.set(true);
    this.status.set(this.t('secretary.listening'));
    let heard = '';
    this.listenSub = this.speech.listen(this.language.lang()).subscribe({
      next: (c) => {
        heard = c.text;
        this.status.set(`🎤 ${c.text}`);
      },
      error: (e: unknown) => {
        this.status.set('');
        const code = e instanceof SpeechError ? e.code : 'failed';
        this.say([{ text: this.t(`ai.voice.errors.${code}`), tone: 'plain', icon: 'mic_off' }]);
      },
      complete: () => {
        this.status.set('');
        if (heard.trim()) this.command(heard);
      },
    });
  }

  private stopListening(): void {
    this.speech.stop();
    this.listenSub?.unsubscribe();
    this.status.set('');
  }

  private links(): { path: string; label: string; aliases: string }[] {
    const role = this.role();
    return (SIDEBAR_ITEMS[role as Role] ?? []).map((i) => ({
      path: i.path,
      label: this.t(i.label),
      aliases: ALIASES[i.path.split('/').pop() ?? ''] ?? '',
    }));
  }

  /**
   * طلب لم يطابق أمراً بسيطاً: النموذج يقرر ما الإجراء المطلوب (فتح صفحة، إنشاء وتعبئة نموذج، تعبئة
   * الصفحة الحالية، حفظ، حذف، قبول أو رفض) وتنفّذه السكرتيرة عبر خدمات المنصة، وتسأل قبل أي أمر مؤثر.
   */
  private askAi(text: string): void {
    const user = this.auth.currentUser();
    const role = this.role();
    if (!user || !role) return;
    const links = this.links();
    const arabic = this.language.lang() === 'ar';
    const creates = CREATE_PAGES[role];
    const system = [
      `OUTPUT LANGUAGE: ${arabic ? 'Arabic' : 'English'}. Write the reply in that language only.`,
      'You are Riva, the voice secretary of a business dashboard for an events marketplace. The user may speak Arabic dialect or English.',
      'Pick exactly one action for the user request:',
      '- open: open one of the pages below (path).',
      creates.length
        ? `- create: the user wants to add something new. path must be one of: ${creates.map((c) => `${c.path} (${c.what})`).join('; ')}. details = everything the user said about it (name, price, quantity, description...), in the user's own words.`
        : '',
      '- fill: fill the form that is already open on the current page. details = what the user wants to put in the fields.',
      '- save: save or submit the open form.',
      role === 'Admin'
        ? '- accept / reject: approve or reject a business account waiting for approval. target = business name if mentioned, else null.'
        : '- delete: delete a product, service or package of the user. target = its name.\n- accept / reject: accept or reject a waiting customer request. target = item name if mentioned, else null.',
      '- reply: anything else (questions, chat): answer briefly.',
      `Pages (path: name): ${links.map((l) => `${l.path}: ${l.label}`).join('; ')}`,
      'reply: one short friendly sentence in the user language saying what you are about to do (or the answer for reply). Never claim an action is finished.',
      'Use null for fields that do not apply.',
    ]
      .filter(Boolean)
      .join('\n');
    this.stop();
    this.status.set(this.t('secretary.thinking'));
    this.sub = this.ai
      .ask<Decision>(system, text, DECISION_SCHEMA)
      .subscribe({
        next: (d) => {
          this.status.set('');
          this.execute(d, text, user, role, links);
        },
        error: () => {
          this.status.set('');
          this.say([{ key: 'secretary.notUnderstood', params: { text }, tone: 'plain', icon: 'help_outline' }]);
        },
      });
  }

  /** «اعرض الطلبات المرفوضة»: تُفتح القائمة على تلك الحالة، لا على «المفتوحة». */
  private withViewStatus(path: string, text: string): string {
    const status = isViewRequest(text) && acceptsStatus(path) ? statusOfView(text) : null;
    return status ? `${path}${path.includes('?') ? '&' : '?'}status=${status}` : path;
  }

  private execute(d: Decision, text: string, user: User, role: SecretaryRole, links: { path: string; label: string }[]): void {
    // «اعرض الطلبات المرفوضة» طلب عرض: لا يتحوّل لرفض أو حذف أو حفظ مهما قرر النموذج.
    if ((d.action === 'delete' || d.action === 'accept' || d.action === 'reject' || d.action === 'save') && (isViewRequest(text) || isNegatedAction(text))) {
      const orders = links.find((l) => /order|booking|rfq/.test(l.path));
      if (orders && isViewRequest(text)) {
        void this.router.navigateByUrl(this.withViewStatus(orders.path, text));
        return this.say([{ key: 'secretary.opening', params: { page: orders.label }, tone: 'plain', icon: 'open_in_new' }]);
      }
      return this.say([{ key: 'secretary.noAction', tone: 'plain', icon: 'do_not_disturb_on' }]);
    }
    const reply = (d.reply ?? '').trim();
    const line = (tone: Msg['tone'] = 'info', icon = 'support_agent'): Msg[] => (reply ? [{ text: reply, tone, icon }] : []);
    switch (d.action) {
      case 'open': {
        const target = links.find((l) => l.path === d.path);
        if (!target) return this.say(line());
        this.say(line('info', 'open_in_new').length ? line('info', 'open_in_new') : [{ key: 'secretary.opening', params: { page: target.label }, tone: 'plain', icon: 'open_in_new' }]);
        void this.router.navigateByUrl(this.withViewStatus(target.path, text));
        return;
      }
      case 'create': {
        const page = CREATE_PAGES[role].find((p) => p.path === d.path);
        if (!page) return this.say(line());
        this.fillThen(text, d.details, reply, () => this.router.navigateByUrl(page.path));
        return;
      }
      case 'fill':
        return this.fillThen(text, d.details, reply);
      case 'save':
        return this.askConfirm(
          { key: 'secretary.confirmSave', tone: 'info', icon: 'save' },
          () => this.submitOpenForm(),
          { key: 'secretary.saved', tone: 'info', icon: 'check_circle' },
        );
      case 'delete':
        return this.startDelete(user, role, d.target ?? text);
      case 'accept':
      case 'reject':
        return this.startDecision(user, role, d.action === 'accept', d.target, d.details);
      default:
        return this.say(
          reply
            ? line()
            : [{ key: 'secretary.notUnderstood', params: { text }, tone: 'plain', icon: 'help_outline' }],
        );
    }
  }

  /** ينتقل إن لزم، ينتظر ظهور النموذج، ثم يملؤه مما قاله المستخدم ويقول النتيجة. */
  private fillThen(text: string, details: string | null, reply: string, navigate?: () => Promise<unknown>): void {
    this.status.set(this.t('secretary.filling'));
    const ready$ = navigate
      ? from(navigate()).pipe(switchMap(() => this.forms.whenReady()))
      : of(true);
    this.sub = ready$
      .pipe(switchMap((ok) => (ok ? this.forms.fill(details?.trim() || text) : of(-1))))
      .subscribe({
        next: (n) => {
          this.status.set('');
          const intro: Msg[] = reply ? [{ text: reply, tone: 'info', icon: 'support_agent' }] : [];
          const result: Msg =
            n > 0
              ? { key: 'secretary.filled', params: { n }, tone: 'info', icon: 'edit_note' }
              : n === 0
                ? { key: 'secretary.fillNothing', tone: 'plain', icon: 'edit_off' }
                : { key: 'secretary.noForm', tone: 'plain', icon: 'description' };
          this.say([...intro, result]);
        },
        error: () => {
          this.status.set('');
          this.say([{ key: 'secretary.actionFailed', tone: 'plain', icon: 'error_outline' }]);
        },
      });
  }

  /** يضغط زر الحفظ في النموذج المفتوح إن كان قابلاً للإرسال. */
  private submitOpenForm(): Observable<unknown> {
    const btn = document.querySelector<HTMLButtonElement>('main form button[type="submit"]:not([disabled])');
    if (!btn) return throwError(() => new Error('NO_SUBMIT'));
    btn.click();
    return of(true);
  }

  private startDelete(user: User, role: SecretaryRole, name: string): void {
    this.status.set(this.t('secretary.thinking'));
    this.sub = this.actions.ownedItems(user, role).subscribe({
      next: (items) => {
        this.status.set('');
        const hits = bestMatches(name, items);
        if (!hits.length) return this.say([{ key: 'secretary.notFound', params: { name }, tone: 'plain', icon: 'search_off' }]);
        if (hits.length > 1) {
          return this.say([{ key: 'secretary.ambiguous', params: { items: hits.slice(0, 4).map((h) => h.name).join('، ') }, tone: 'info', icon: 'help_outline' }]);
        }
        const item: OwnedItem = hits[0];
        this.askConfirm(
          { key: 'secretary.confirmDelete', params: { name: item.name }, tone: 'urgent', icon: 'delete' },
          () => this.actions.remove(item),
          { key: 'secretary.deleted', params: { name: item.name }, tone: 'info', icon: 'check_circle' },
          { key: 'secretary.deleteBusy', params: { name: item.name }, tone: 'urgent', icon: 'block' },
        );
      },
      error: () => {
        this.status.set('');
        this.say([{ key: 'secretary.actionFailed', tone: 'plain', icon: 'error_outline' }]);
      },
    });
  }

  private startDecision(user: User, role: SecretaryRole, accept: boolean, target: string | null, details: string | null): void {
    this.status.set(this.t('secretary.thinking'));
    this.sub = this.actions.pending(user, role).subscribe({
      next: (list: PendingItem[]) => {
        this.status.set('');
        if (!list.length) return this.say([{ key: 'secretary.nothingPending', tone: 'plain', icon: 'task_alt' }]);
        // الهدف الدقيق فقط: بلا اسم وأكثر من طلب، أو اسم يطابق أكثر من واحد = سؤال توضيح.
        const order = orderSelector(target);
        const byDate = [...list].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        const r = order
          ? ({ kind: 'one', item: order === 'oldest' ? byDate[0] : byDate[byDate.length - 1] } as const)
          : resolveTarget(target, list);
        if (r.kind === 'none') return this.say([{ key: 'secretary.notFound', params: { name: target ?? '' }, tone: 'plain', icon: 'search_off' }]);
        if (r.kind !== 'one') {
          return this.say([{ key: 'secretary.whichOne', params: { n: list.length, items: r.items.map((h) => h.name).join('، ') }, tone: 'info', icon: 'help_outline' }]);
        }
        const item = r.item;
        const reason = details?.trim() || this.t('secretary.rejectReason');
        this.askConfirm(
          {
            key: accept ? 'secretary.confirmAccept' : 'secretary.confirmReject',
            params: { name: item.name, n: list.length },
            tone: 'urgent',
            icon: accept ? 'check_circle' : 'cancel',
          },
          () => (accept ? this.actions.approve(item) : this.actions.reject(item, reason)),
          { key: accept ? 'secretary.accepted' : 'secretary.rejected', params: { name: item.name }, tone: 'info', icon: 'task_alt' },
        );
      },
      error: () => {
        this.status.set('');
        this.say([{ key: 'secretary.actionFailed', tone: 'plain', icon: 'error_outline' }]);
      },
    });
  }

  /** تعرض سؤال التأكيد (مكتوباً ومنطوقاً) وتنتظر «نعم/لا» بالأزرار أو بالصوت أو الكتابة. */
  private askConfirm(question: Msg, run: () => Observable<unknown>, done: Msg, failBusy?: Msg): void {
    this.say([question]);
    const ctx: ConfirmContext = { url: this.router.url, userId: this.auth.currentUser()?.id ?? '', at: Date.now() };
    this.confirm.set({ run, done, failBusy, ctx });
  }

  protected answer(yes: boolean): void {
    const c = this.confirm();
    this.confirm.set(null);
    if (!c) return;
    if (!yes) return this.say([{ key: 'secretary.cancelled', tone: 'plain', icon: 'undo' }]);
    // «نعم» بعد تغيّر الصفحة أو الحساب أو بعد وقت طويل: الهدف قديم، لا ننفّذ.
    if (!confirmStillValid(c.ctx, { url: this.router.url, userId: this.auth.currentUser()?.id ?? null, at: Date.now() })) {
      return this.say([{ key: 'secretary.confirmStale', tone: 'urgent', icon: 'history_toggle_off' }]);
    }
    this.status.set(this.t('secretary.working'));
    this.sub = c.run().subscribe({
      next: () => {
        this.status.set('');
        this.say([c.done]);
        const user = this.auth.currentUser();
        const role = this.role();
        if (user && role) this.refresh(user, role, false);
      },
      error: (e: unknown) => {
        this.status.set('');
        const code = (e as { code?: string; message?: string })?.code ?? (e as Error)?.message;
        if (code === 'HAS_OPEN_REQUESTS' && c.failBusy) this.say([c.failBusy]);
        else if (code === 'NO_SUBMIT') this.say([{ key: 'secretary.cannotSave', tone: 'urgent', icon: 'error_outline' }]);
        else this.say([{ key: 'secretary.actionFailed', tone: 'plain', icon: 'error_outline' }]);
      },
    });
  }

  /** شرح درجة المورّد بالأوزان والمستويات الفعلية (stats.utils / supplier-score.utils). */
  private explainScore(): void {
    const pct = (x: number) => Math.round(x * 100);
    const level = (l: string) => LEVEL_THRESHOLDS.find((x) => x.level === l)!.min;
    this.say([
      { key: 'secretary.score.what', params: { rating: pct(QUALITY_WEIGHTS.rating), completion: pct(QUALITY_WEIGHTS.completion), acceptance: pct(QUALITY_WEIGHTS.acceptance) }, tone: 'info', icon: 'insights' },
      { key: 'secretary.score.parts', tone: 'plain', icon: 'functions' },
      { key: 'secretary.score.levels', params: { excellent: level('excellent'), good: level('good'), fair: level('fair'), min: MIN_DECIDED_REQUESTS }, tone: 'plain', icon: 'military_tech' },
      { key: 'secretary.score.improve', tone: 'info', icon: 'trending_up' },
    ]);
  }

  /** يفتح صفحة من قائمة الاختصارات. */
  protected go(path: string, label: string): void {
    void this.router.navigateByUrl(path);
    this.say([{ key: 'secretary.opening', params: { page: label }, tone: 'plain', icon: 'open_in_new' }]);
  }

  /** أمر مكتوب أو منطوق. */
  protected command(text: string): void {
    this.expanded.set(true);
    this.pendingAsk = text.trim().slice(0, 200);
    if (this.confirm()) {
      const a = matchConfirm(text);
      if (a) return this.answer(a === 'yes');
      this.confirm.set(null); // كلام آخر يُلغي السؤال المعلّق
    }
    // «لا تحذف»، «ما ترفض»: نفي، لا تنفيذ ولا سؤال تأكيد.
    if (isNegatedAction(text)) return this.say([{ key: 'secretary.noAction', tone: 'plain', icon: 'do_not_disturb_on' }]);
    // درجة المورّد: شرح ثابت من صيغة الموقع نفسها، لا ردّ نموذج عام ولا تمهيد فارغ.
    if (isScoreQuestion(text)) return this.explainScore();
    const cmd = matchCommand(text, this.links());
    // «أضف منتج جديد» تشبه «افتح المنتجات»، لكنها طلب تنفيذ: يقرره النموذج.
    if (!cmd || (cmd.kind === 'go' && ACTION_VERBS.test(foldText(text)))) return this.askAi(text);
    switch (cmd.kind) {
      case 'brief':
        return this.play();
      case 'stop':
        this.stop();
        this.stopListening();
        return;
      case 'thanks':
        return this.say([{ key: 'secretary.thanks', tone: 'plain', icon: 'favorite' }]);
      case 'hello':
        return this.say([{ key: 'secretary.hello', tone: 'plain', icon: 'waving_hand' }]);
      case 'help':
        return this.say([{ key: 'secretary.help', tone: 'info', icon: 'lightbulb' }]);
      case 'go': {
        const label = this.links().find((l) => l.path === cmd.path)?.label ?? '';
        return this.go(cmd.path, label);
      }
    }
  }

  /**
   * تعرض الجمل واحدة بعد الأخرى فوق الشخصية وتقرؤها بلغة الواجهة (وكل جملة بلغتها إن اختلطت).
   * بصوت: التعليق يتقدّم مع بدء كل جملة. مكتوم: يتقدّم كل بضع ثوانٍ لتتسع القراءة.
   */
  /** إعادة قراءة رد سابق من السجل: عرض ونطق فقط، بلا تنفيذ. */
  protected replay(e: SecretaryEntry): void {
    this.say(e.replies.map((text) => ({ text, tone: 'plain' as const, icon: 'replay' })), false);
  }

  private say(lines: Msg[], record = true): void {
    if (record && lines.length) {
      const replies = lines.map((l) => l.text ?? this.tl(l.key!, l.params));
      const time = new Date().toLocaleTimeString(this.language.lang() === 'ar' ? 'ar-JO' : 'en-GB', { hour: '2-digit', minute: '2-digit' });
      this.history.update((h) => [...h.slice(-7), { id: ++this.entryId, ask: this.pendingAsk ?? undefined, replies, time }]);
      this.pendingAsk = null;
      this.saveHistory();
    }
    clearInterval(this.stepTimer);
    this.expanded.set(true);
    this.msgs.set(lines);
    this.shown.set(0);
    const lang = this.language.lang();
    if (!this.voiceOn()) {
      if (lines.length > 1) {
        this.stepTimer = setInterval(() => {
          if (this.shown() >= lines.length - 1) return clearInterval(this.stepTimer);
          this.shown.update((i) => i + 1);
        }, 4500);
      }
      return;
    }
    const parts: { text: string; lang: 'ar' | 'en' }[] = [];
    const owner: number[] = [];
    lines.forEach((l, i) => {
      for (const p of speechParts(l.text ?? this.tl(l.key!, l.params), lang)) {
        parts.push(p);
        owner.push(i);
      }
    });
    this.speech.speakParts(parts, (i) => this.shown.set(owner[i] ?? 0));
    if (this.speech.hasAnyVoice && !this.speech.hasVoice(lang) && !this.warnedVoice) {
      this.warnedVoice = true;
      this.nudge.set(this.t('secretary.noVoice'));
    }
  }

  private t(key: string, params?: Record<string, unknown>): string {
    return this.translate.instant(key, params) as string;
  }

  /** ترجمة بصيغة الجمع الصحيحة إن وُجدت (المفرد والمثنى والقلة والكثرة بالعربية). */
  private tl(key: string, params?: Record<string, unknown>): string {
    const n = params?.['n'];
    if (typeof n === 'number') {
      const pk = pluralKey(key, n, this.language.lang());
      const v = this.t(pk, params);
      if (v !== pk) return v;
    }
    return this.t(key, params);
  }

  /** تحديث صامت لعدد ما ينتظر، وتحية نصية واحدة في الجلسة إن كان هناك ما ينتظر. */
  private refresh(user: User, role: SecretaryRole, greet: boolean): void {
    this.collect(user, role).subscribe({
      next: (data) => {
        const n = attentionCount(data);
        this.attention.set(n);
        const flag = `ai.secretary.nudged.${user.id}`;
        if (!greet || !n || this.expanded() || sessionStorage.getItem(flag)) return;
        sessionStorage.setItem(flag, '1');
        const part = data.hour < 12 ? 'morning' : data.hour < 18 ? 'afternoon' : 'evening';
        this.nudge.set(this.t('secretary.nudge', { greet: this.t(`secretary.greetShort.${part}`, { name: data.name }), n }));
        this.nudgeTimer = setTimeout(() => this.nudge.set(''), 20_000);
      },
      error: () => undefined,
    });
  }

  private collect(user: User, role: SecretaryRole): Observable<Omit<BriefingData, 'previous'>> {
    const lang = this.language.lang();
    const now = new Date();
    const feedItems = this.feed.items();
    // «طلب ناقص» له سطر خاص للأدمن، فلا نعدّه ثانية ضمن الإشعارات غير المقروءة.
    const unreadList = feedItems.filter((n) => !n.read && n.type !== 'MissingDemand');
    const base = {
      role,
      // التحية بالاسم الأول للشخص، لا باسم نشاطه التجاري.
      name: (user.fullName || '').trim().split(/\s+/)[0] ?? '',
      hour: now.getHours(),
      unread: unreadList.length,
    };
    if (role === 'Admin') {
      const missing = missingNames(
        feedItems
          .filter((n) => !n.read && n.type === 'MissingDemand')
          .map((n) => String(n.params?.['missing'] ?? n.params?.['query'] ?? '')),
        lang,
      );
      return this.stats.platformOverview().pipe(
        map((o) => {
          // طلبات الشراء والتأجير تخص الشركات، فالأدمن يرى حجم الجاري فقط لا «ينتظر قرارك».
          const load = workloadFrom(o.requests, now);
          return {
            ...base,
            pending: 0,
            active: load.active,
            pendingBusinesses: o.pendingBusinesses,
            missing,
          };
        }),
      );
    }
    return forkJoin({
      requests: this.stats.businessRequests(user).pipe(catchError(() => of([]))),
      rfqs: this.rfqs.forBusiness(user).pipe(catchError(() => of([]))),
    }).pipe(
      map(({ requests, rfqs }) => ({
        ...base,
        ...workloadFrom(requests, now),
        openRfqs: openRfqCount(rfqs, user.id, todayLocal()),
      })),
    );
  }
}

export type { BriefingLine };
