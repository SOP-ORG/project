import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../../core/services/auth.service';
import { LanguageService } from '../../../core/services/language.service';
import { NotificationFeedService } from '../../../core/services/notification-feed.service';
import { RfqService } from '../../../core/services/rfq.service';
import { SpeechService } from '../../../core/services/speech.service';
import { StatsService } from '../../../core/services/stats.service';
import { AiSecretaryComponent } from './ai-secretary.component';

function setup() {
  const speech = {
    speaking: signal(false),
    listening: signal(false),
    canListen: false,
    speakParts: vi.fn(),
    stopSpeaking: vi.fn(),
    stop: vi.fn(),
  };
  TestBed.configureTestingModule({
    imports: [AiSecretaryComponent],
    providers: [
      provideRouter([]),
      provideTranslateService(),
      { provide: SpeechService, useValue: speech },
      { provide: AuthService, useValue: { currentUser: () => ({ id: 'c1', role: 'Company', fullName: 'Sara Ali' }) } },
      { provide: LanguageService, useValue: { lang: () => 'ar' } },
      { provide: NotificationFeedService, useValue: { items: () => [] } },
      { provide: RfqService, useValue: { forBusiness: () => of([]) } },
      { provide: StatsService, useValue: { businessRequests: () => of([]), platformOverview: () => of({ requests: [], pendingBusinesses: 0 }) } },
    ],
  });
  const fixture = TestBed.createComponent(AiSecretaryComponent);
  fixture.detectChanges();
  return { fixture, el: fixture.nativeElement as HTMLElement, speech };
}

describe('AiSecretaryComponent', () => {
  it('stays visible when clicked, and shows a control bar, not a chat panel', () => {
    const { fixture, el } = setup();
    const fab = el.querySelector('button.char') as HTMLButtonElement;
    expect(fab).toBeTruthy();
    fab.click();
    fixture.detectChanges();
    expect(el.querySelector('button.char')).toBeTruthy();
    expect(el.querySelector('.bar')).toBeTruthy();
    expect(el.querySelector('.panel')).toBeNull(); // شخصية وشريط تحكم، لا نافذة دردشة
    // تصادم أسماء الكلاسات كان يخفي الدوك كله عند الفتح (opacity: 0)
    const css = [...document.querySelectorAll('style')].map((e) => e.textContent).join('');
    for (const cls of el.querySelector('.dock')!.classList) expect(css).not.toMatch(new RegExp(`(^|[^\\w-])\\.${cls}\\s*\\{[^}]*opacity:\\s*0`));
    expect(el.querySelector('.char .blob')).toBeTruthy();
    fab.click();
    fixture.detectChanges();
    expect(el.querySelector('.bar')).toBeNull();
    expect(el.querySelector('button.char')).toBeTruthy();
  });
});
