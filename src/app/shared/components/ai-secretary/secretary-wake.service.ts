import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, NgZone, inject, signal } from '@angular/core';
import { foldText } from '../../../core/utils/text.utils';

interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  abort(): void;
}

export function isRetivaCall(text: string): boolean {
  const name = foldText(text).replace(/ڤ/g, 'ف');
  return /(?:^|[^\p{L}\p{N}])(?:r[ae]tt?ive?a|(?:يا\s*)?ر[يا]?ت(?:ي\s?ف|ف)ي?[اه])(?=$|[^\p{L}\p{N}])/u.test(name);
}

/** Wake transcripts are never stored or sent to the app's AI. */
@Injectable({ providedIn: 'root' })
export class SecretaryWakeService {
  private readonly document = inject(DOCUMENT);
  private readonly zone = inject(NgZone);
  readonly enabled = signal(false);
  readonly active = signal(false);
  readonly failed = signal(false);
  private recognition?: Recognition;
  private timer?: ReturnType<typeof setTimeout>;
  private paused = false;
  private lang = 'ar-JO';
  private wake?: () => void;
  private generation = 0;
  private lastWake = 0;
  private get ctor(): (new () => Recognition) | undefined {
    const w = globalThis as unknown as Record<string, unknown>;
    return (w['SpeechRecognition'] ?? w['webkitSpeechRecognition']) as (new () => Recognition) | undefined;
  }
  get supported(): boolean { return !!this.ctor; }

  constructor() {
    const visibility = () => this.restart();
    this.document.addEventListener('visibilitychange', visibility);
    inject(DestroyRef).onDestroy(() => {
      this.disable();
      this.document.removeEventListener('visibilitychange', visibility);
    });
  }

  enable(lang: 'ar' | 'en', wake: () => void): void {
    this.failed.set(false);
    this.lang = lang === 'ar' ? 'ar-JO' : 'en-US';
    this.wake = wake;
    this.enabled.set(this.supported);
    if (!this.supported) { this.failed.set(true); return; }
    this.restart();
  }

  disable(): void { this.enabled.set(false); this.wake = undefined; this.halt(); }
  pause(paused: boolean): void {
    if (this.paused === paused) return;
    this.paused = paused;
    this.restart();
  }
  private halt(): void {
    ++this.generation;
    clearTimeout(this.timer);
    const rec = this.recognition;
    this.recognition = undefined;
    if (rec) { rec.onend = rec.onerror = rec.onresult = null; rec.abort(); }
    this.active.set(false);
  }
  private restart(): void {
    this.halt();
    if (!this.enabled() || this.paused || this.document.hidden) return;
    this.listen();
  }
  private listen(): void {
    const Ctor = this.ctor;
    if (!Ctor || !this.enabled() || this.paused || this.document.hidden) return;
    const rec = this.recognition = new Ctor();
    const gen = this.generation;
    rec.lang = this.lang;
    rec.continuous = true;
    rec.interimResults = false;
    rec.maxAlternatives = 3;
    rec.onresult = e => this.zone.run(() => {
      if (gen !== this.generation || this.paused) return;
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const called = Array.from(e.results[i]).some(alt => isRetivaCall(alt.transcript));
        if (called && Date.now() - this.lastWake > 5000) {
          this.lastWake = Date.now();
          this.halt();
          this.wake?.();
          // If no speech engine starts, still recover after the greeting.
          this.timer = setTimeout(() => this.restart(), 4000);
          break;
        }
      }
    });
    rec.onerror = e => this.zone.run(() => {
      if (gen !== this.generation) return;
      if (!['no-speech', 'aborted'].includes(e.error)) {
        this.disable();
        this.failed.set(true);
      }
    });
    rec.onend = () => this.zone.run(() => {
      if (gen !== this.generation) return;
      this.active.set(false);
      this.timer = setTimeout(() => this.listen(), 800);
    });
    try { rec.start(); this.active.set(true); }
    catch { this.disable(); this.failed.set(true); }
  }
}
