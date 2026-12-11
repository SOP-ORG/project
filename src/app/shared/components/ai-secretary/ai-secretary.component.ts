import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { catchError, forkJoin, map, Observable, of, Subscription } from 'rxjs';
import { Role, User } from '../../../core/models';
import { AuthService } from '../../../core/services/auth.service';
import { LanguageService } from '../../../core/services/language.service';
import { NotificationFeedService } from '../../../core/services/notification-feed.service';
import { RfqService } from '../../../core/services/rfq.service';
import { SpeechError, SpeechService } from '../../../core/services/speech.service';
import { StatsService } from '../../../core/services/stats.service';
import { BriefingData, BriefingLine, buildBriefing, matchCommand } from '../../../core/utils/secretary.utils';
import { SIDEBAR_ITEMS } from '../sidebar/sidebar.component';

type SecretaryRole = BriefingData['role'];
const ROLES: SecretaryRole[] = ['Company', 'ServiceProvider', 'Admin'];
/** طلبات جارية: مقبولة ولم تنتهِ بعد. */
const ACTIVE: string[] = ['AwaitingPayment', 'Confirmed', 'Delivered', 'EarlyReturnRequested'];

/** رسم بكسلي 16×16 (شخصية أصلية: سكرتير روبوت بسماعة رأس). */
const PIXELS = [
  '.....hhhhhh.....',
  '....hHHHHHHh....',
  '...hHffffffHh...',
  '..mhffffffffhm..',
  '..mfeeffffeefm..',
  '..mfekffffekfm..',
  '..mffffffffffm..',
  '...fffcffcfff...',
  '...ffffMMffffa..',
  '....ffffffff.a..',
  '.....ffffffaaa..',
  '...ssssttssss...',
  '..ssssstttsssss.',
  '..sssssttsssss..',
  '..ss.ssttss.ss..',
  '..ss.ssssss.ss..',
];
const COLORS: Record<string, string> = {
  h: '#2b2d42',
  H: '#4a4e69',
  f: '#f2c6a0',
  e: '#ffffff',
  k: '#1d1d1d',
  c: '#e88d8d',
  M: '#9b4d4d',
  m: '#3a86ff',
  a: '#3a86ff',
  s: '#5f4bb6',
  t: '#ffd166',
};
interface Px {
  x: number;
  y: number;
  c: string;
  eye: boolean;
  mouth: boolean;
}
const SPRITE: Px[] = PIXELS.flatMap((row, y) =>
  [...row].flatMap((ch, x) =>
    COLORS[ch] ? [{ x, y, c: COLORS[ch], eye: ch === 'k', mouth: ch === 'M' }] : [],
  ),
);

/**
 * السكرتير الذكي في لوحات الشركات والمزوّدين والأدمن: شخصية بكسلية ثابتة أسفل كل الصفحات.
 * ▶ يقرأ موجزاً صوتياً بما ينتظره (طلبات، عروض أسعار، نقص، إشعارات) وما تغيّر منذ آخر مرة.
 * 🎤 الاستماع للأوامر الصوتية («افتح الطلبات»، «شو عندي؟») حسب إعداد الحساب، ويُحفظ لكل حساب.
 */
@Component({
  selector: 'app-ai-secretary',
  imports: [MatIconModule, RouterLink, TranslatePipe],
  template: `
    @if (role()) {
      <div class="dock" [class.open]="expanded()">
        @if (expanded() && (lines().length || status())) {
          <div class="bubble" role="status" aria-live="polite">
            <button type="button" class="x" (click)="close()" [attr.aria-label]="'secretary.close' | translate">
              <mat-icon>close</mat-icon>
            </button>
            @if (status()) {
              <p class="status">{{ status() }}</p>
            }
            @for (l of lines(); track $index) {
              <p>
                {{ l.text }}
                @if (l.link) {
                  <a [routerLink]="l.link" (click)="close()">{{ 'secretary.go' | translate }} ›</a>
                }
              </p>
            }
          </div>
        }
        <div class="console">
          <button
            type="button"
            class="sprite"
            (click)="expanded() ? close() : play()"
            [class.talking]="speech.speaking()"
            [attr.aria-label]="'secretary.name' | translate"
            [title]="'secretary.name' | translate"
          >
            <svg viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">
              @for (p of sprite; track $index) {
                <rect [attr.x]="p.x" [attr.y]="p.y" width="1" height="1" [attr.fill]="p.c" [class.eye]="p.eye" [class.mouth]="p.mouth" />
              }
            </svg>
          </button>
          <div class="keys">
            <button
              type="button"
              class="key play"
              (click)="speech.speaking() || busy() ? stop() : play()"
              [attr.aria-label]="(speech.speaking() || busy() ? 'secretary.stop' : 'secretary.play') | translate"
              [title]="(speech.speaking() || busy() ? 'secretary.stop' : 'secretary.play') | translate"
            >
              <mat-icon>{{ speech.speaking() || busy() ? 'stop' : 'play_arrow' }}</mat-icon>
            </button>
            <button
              type="button"
              class="key mic"
              [class.on]="micEnabled()"
              [class.live]="speech.listening()"
              (click)="micEnabled() ? listen() : null"
              (contextmenu)="$event.preventDefault(); toggleMic()"
              [attr.aria-label]="(micEnabled() ? 'secretary.listen' : 'secretary.micOff') | translate"
              [title]="(micEnabled() ? 'secretary.listen' : 'secretary.micOff') | translate"
              [disabled]="!micEnabled()"
            >
              <mat-icon>{{ micEnabled() ? 'mic' : 'mic_off' }}</mat-icon>
            </button>
            <button
              type="button"
              class="key toggle"
              role="switch"
              [attr.aria-checked]="micEnabled()"
              (click)="toggleMic()"
              [attr.aria-label]="'secretary.micSetting' | translate"
              [title]="'secretary.micSetting' | translate"
            >
              <span class="led" [class.on]="micEnabled()"></span>
            </button>
          </div>
        </div>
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
      align-items: flex-end;
      gap: 8px;
    }
    .console {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 6px 8px;
      border: 3px solid #1d1d1d;
      border-radius: 6px;
      background: repeating-linear-gradient(0deg, #3b2a1e 0 2px, #4a3626 2px 4px);
      box-shadow:
        0 0 0 2px #c79a5b inset,
        4px 4px 0 rgba(0, 0, 0, 0.35);
      image-rendering: pixelated;
    }
    .sprite {
      width: 56px;
      height: 56px;
      padding: 4px;
      border: 3px solid #1d1d1d;
      background: #0f380f;
      box-shadow: 0 0 0 2px #8bac0f inset;
      cursor: pointer;
      animation: bob 2.4s steps(2) infinite;
    }
    .sprite svg {
      width: 100%;
      height: 100%;
      display: block;
    }
    .eye {
      animation: blink 4s steps(1) infinite;
    }
    .talking .mouth {
      animation: talk 0.25s steps(2) infinite;
    }
    .keys {
      display: grid;
      gap: 4px;
    }
    .key {
      display: grid;
      place-items: center;
      width: 30px;
      height: 22px;
      padding: 0;
      border: 2px solid #1d1d1d;
      border-radius: 3px;
      background: #c0392b;
      color: #fff;
      cursor: pointer;
      box-shadow: 0 2px 0 #1d1d1d;
    }
    .key:active {
      transform: translateY(2px);
      box-shadow: none;
    }
    .key mat-icon {
      font-size: 16px;
      width: 16px;
      height: 16px;
    }
    .key.mic {
      background: #555;
    }
    .key.mic.on {
      background: #e67e22;
    }
    .key.mic.live {
      background: #27ae60;
      animation: pulse 0.8s steps(2) infinite;
    }
    .key:disabled {
      opacity: 0.6;
      cursor: not-allowed;
    }
    .key.toggle {
      height: 14px;
      background: #2d2d2d;
    }
    .led {
      width: 8px;
      height: 8px;
      background: #600;
    }
    .led.on {
      background: #2ecc71;
      box-shadow: 0 0 6px #2ecc71;
    }
    .bubble {
      position: relative;
      max-width: min(340px, calc(100vw - 32px));
      max-height: 50vh;
      overflow: auto;
      padding: 12px 14px;
      padding-inline-end: 32px;
      border: 3px solid #1d1d1d;
      background: #f8f4e3;
      color: #1d1d1d;
      font-size: 0.9rem;
      line-height: 1.6;
      box-shadow: 4px 4px 0 rgba(0, 0, 0, 0.35);
    }
    .bubble p {
      margin: 0 0 6px;
    }
    .bubble a {
      color: #3a3ab5;
      font-weight: 700;
      white-space: nowrap;
    }
    .status {
      font-style: italic;
      color: #555;
    }
    .x {
      position: absolute;
      inset-block-start: 4px;
      inset-inline-end: 4px;
      display: grid;
      place-items: center;
      width: 22px;
      height: 22px;
      padding: 0;
      border: 0;
      background: none;
      cursor: pointer;
    }
    .x mat-icon {
      font-size: 16px;
      width: 16px;
      height: 16px;
    }
    @keyframes bob {
      50% {
        transform: translateY(-2px);
      }
    }
    @keyframes blink {
      0%,
      92% {
        opacity: 1;
      }
      93%,
      100% {
        opacity: 0;
      }
    }
    @keyframes talk {
      50% {
        opacity: 0;
      }
    }
    @keyframes pulse {
      50% {
        filter: brightness(1.4);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .sprite,
      .eye,
      .talking .mouth,
      .key.mic.live {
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

  protected readonly sprite = SPRITE;
  protected readonly role = computed<SecretaryRole | null>(() => {
    const r = this.auth.currentUser()?.role as Role | undefined;
    return r && (ROLES as string[]).includes(r) ? (r as SecretaryRole) : null;
  });
  protected readonly expanded = signal(false);
  protected readonly busy = signal(false);
  protected readonly status = signal('');
  protected readonly lines = signal<{ text: string; link?: string }[]>([]);
  private readonly micVersion = signal(0);
  /** إعداد الحساب: يُحفظ لكل مستخدم. */
  protected readonly micEnabled = computed(() => {
    this.micVersion();
    const id = this.auth.currentUser()?.id;
    return !!id && localStorage.getItem(`ai.secretary.mic.${id}`) === '1';
  });
  private sub?: Subscription;
  private listenSub?: Subscription;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.sub?.unsubscribe();
      this.listenSub?.unsubscribe();
      this.speech.stopSpeaking();
    });
  }

  protected toggleMic(): void {
    const id = this.auth.currentUser()?.id;
    if (!id) return;
    const next = !this.micEnabled();
    localStorage.setItem(`ai.secretary.mic.${id}`, next ? '1' : '0');
    this.micVersion.update((v) => v + 1);
    if (!next) this.stopListening();
    this.say([{ text: this.t(next ? 'secretary.micEnabled' : 'secretary.micDisabled') }]);
  }

  /** ▶ الموجز: يجمع الأرقام من الحساب ثم يعرضها ويقرأها. */
  protected play(): void {
    const user = this.auth.currentUser();
    const role = this.role();
    if (!user || !role) return;
    this.stop();
    this.expanded.set(true);
    this.lines.set([]);
    this.status.set(this.t('secretary.preparing'));
    this.busy.set(true);
    this.sub = this.collect(user, role).subscribe({
      next: (data) => {
        this.busy.set(false);
        this.status.set('');
        const key = `ai.secretary.last.${user.id}`;
        let previous: BriefingData['previous'] = null;
        try {
          previous = JSON.parse(localStorage.getItem(key) ?? 'null');
        } catch {
          previous = null;
        }
        const lines = buildBriefing({ ...data, previous });
        localStorage.setItem(key, JSON.stringify({ pending: data.pending, at: new Date().toISOString() }));
        this.say(lines.map((l) => ({ text: this.t(l.key, l.params), link: l.link })));
        if (this.micEnabled()) this.listenAfterSpeech();
      },
      error: () => {
        this.busy.set(false);
        this.status.set('');
        this.say([{ text: this.t('secretary.error') }]);
      },
    });
  }

  protected stop(): void {
    this.sub?.unsubscribe();
    this.busy.set(false);
    this.speech.stopSpeaking();
  }

  protected close(): void {
    this.stop();
    this.stopListening();
    this.expanded.set(false);
    this.lines.set([]);
    this.status.set('');
  }

  /** 🎤 أمر صوتي: «افتح الطلبات»، «عروض الأسعار»، «شو عندي؟». */
  protected listen(): void {
    if (this.speech.listening()) return this.stopListening();
    if (!this.speech.canListen) {
      this.say([{ text: this.t('ai.voice.errors.unsupported') }]);
      return;
    }
    this.speech.stopSpeaking();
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
        this.say([{ text: this.t(`ai.voice.errors.${code}`) }]);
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
  }

  private command(text: string): void {
    const role = this.role();
    const links = (SIDEBAR_ITEMS[role as Role] ?? []).map((i) => ({
      path: i.path,
      label: this.t(i.label),
    }));
    const cmd = matchCommand(text, links);
    if (!cmd) {
      this.say([{ text: this.t('secretary.notUnderstood', { text }) }]);
      return;
    }
    if (cmd.kind === 'brief') return this.play();
    const label = links.find((l) => l.path === cmd.path)?.label ?? '';
    void this.router.navigateByUrl(cmd.path);
    this.say([{ text: this.t('secretary.opening', { page: label }) }]);
  }

  /** بعد انتهاء القراءة: يستمع لأمر تالٍ إن كان الاستماع مفعّلاً. */
  private listenAfterSpeech(): void {
    const wait = setInterval(() => {
      if (this.speech.speaking() || this.busy()) return;
      clearInterval(wait);
      if (this.expanded() && this.micEnabled() && this.speech.canListen) this.listen();
    }, 400);
    setTimeout(() => clearInterval(wait), 120_000);
  }

  private say(lines: { text: string; link?: string }[]): void {
    this.expanded.set(true);
    this.lines.set(lines);
    this.speech.speak(lines.map((l) => l.text).join('. '), this.language.lang());
  }

  private t(key: string, params?: Record<string, unknown>): string {
    return this.translate.instant(key, params) as string;
  }

  private collect(user: User, role: SecretaryRole): Observable<Omit<BriefingData, 'previous'>> {
    const unreadList = this.feed.items().filter((n) => !n.read);
    const base = {
      role,
      name: (user.business?.name || user.fullName || '').split(' ')[0] ?? '',
      hour: new Date().getHours(),
      unread: unreadList.length,
    };
    if (role === 'Admin') {
      const missing = [
        ...new Set(
          unreadList
            .filter((n) => n.type === 'MissingDemand')
            .map((n) => String(n.params?.['missing'] ?? n.params?.['query'] ?? ''))
            .filter(Boolean),
        ),
      ];
      return this.stats.platformOverview().pipe(
        map((o) => {
          const pending = o.requests.filter((r) => r.r.status === 'Pending').length;
          const active = o.requests.filter((r) =>
            ACTIVE.includes(r.r.status),
          ).length;
          return { ...base, pending, active, pendingBusinesses: o.pendingBusinesses, missing };
        }),
      );
    }
    return forkJoin({
      requests: this.stats.businessRequests(user).pipe(catchError(() => of([]))),
      rfqs: this.rfqs.forBusiness(user).pipe(catchError(() => of([]))),
    }).pipe(
      map(({ requests, rfqs }) => {
        const pending = requests.filter((r) => r.r.status === 'Pending').length;
        const active = requests.filter((r) =>
          ACTIVE.includes(r.r.status),
        ).length;
        const openRfqs = rfqs.filter(
          (r) => r.status === 'Open' && !r.quotes.some((q) => q.businessId === user.id),
        ).length;
        return { ...base, pending, active, openRfqs };
      }),
    );
  }
}

export type { BriefingLine };
