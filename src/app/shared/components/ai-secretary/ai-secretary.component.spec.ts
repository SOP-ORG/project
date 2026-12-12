import { ThemeService } from '../../../core/services/theme.service';
import { SecretaryWakeService } from './secretary-wake.service';
import { SecretaryStageService } from './secretary-stage.service';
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
      { provide: LanguageService, useValue: { lang: () => 'ar', setLanguage: vi.fn() } },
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
  it('switches at the pull and respects explicit theme choices',()=>{
    const {fixture}=setup();
    vi.useFakeTimers();
    try {
    const component=fixture.componentInstance as unknown as {command(text:string):void};
    const theme=TestBed.inject(ThemeService);
    theme.set('light');
    component.command('dark mode');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.pendant.lit')).toBeTruthy();
    vi.advanceTimersByTime(799);
    expect(theme.theme()).toBe('light');
    vi.advanceTimersByTime(701);
    component.command('dark mode');
    expect(theme.theme()).toBe('dark');
    component.command('light mode');
    vi.advanceTimersByTime(1500);
    expect(theme.theme()).toBe('light');
    component.command('switch to English');
    expect(TestBed.inject(LanguageService).setLanguage).toHaveBeenCalledWith('en');
    } finally {
      fixture.destroy();
      vi.useRealTimers();
    }
  });

  it('cancels a pending pull and returns to the dock on a hide command',()=>{
    const {fixture}=setup();
    const component=fixture.componentInstance as unknown as {command(text:string):void};
    const theme=TestBed.inject(ThemeService);
    theme.set('light');
    vi.useFakeTimers();
    try {
      component.command('dark mode');
      component.command('ارجع على مكانك');
      expect(TestBed.inject(SecretaryStageService).hideRequest()).toBe(1);
      vi.advanceTimersByTime(1600);
      expect(theme.theme()).toBe('light');
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('.bar, .pendant')).toBeNull();
    } finally {
      fixture.destroy();
      vi.useRealTimers();
    }
  });

  it('enables wake listening by default and remembers when the user turns it off',()=>{
    localStorage.removeItem('ai.secretary.wake.c1');
    vi.stubGlobal('SpeechRecognition',class {start(){} abort(){}});
    const {fixture}=setup();
    const wake=TestBed.inject(SecretaryWakeService);
    expect(wake.enabled()).toBe(true);
    (fixture.componentInstance as unknown as {toggleWake():void}).toggleWake();
    expect(wake.enabled()).toBe(false);
    expect(localStorage.getItem('ai.secretary.wake.c1')).toBe('off');
    fixture.destroy();
    vi.unstubAllGlobals();
    localStorage.removeItem('ai.secretary.wake.c1');
  });

  it('opens and requests center positioning when the wake name is recognized',()=>{
    const {fixture,speech}=setup();
    const stage=TestBed.inject(SecretaryStageService);
    const wake=TestBed.inject(SecretaryWakeService);
    vi.spyOn(wake,'enable').mockImplementation((_lang,called)=>called());
    (fixture.componentInstance as unknown as {toggleWake():void}).toggleWake();
    fixture.detectChanges();
    expect(stage.centerRequest()).toBe(1);
    expect(speech.speakParts).toHaveBeenCalled();
    expect((fixture.nativeElement as HTMLElement).querySelector('.bar')).toBeTruthy();
    fixture.destroy();
  });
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
