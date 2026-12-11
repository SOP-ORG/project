import { Injectable, NgZone, inject, signal } from '@angular/core';
import { Observable } from 'rxjs';

/** نوع مختصر لـ Web Speech API (غير معرّف في lib.dom لكل المتصفحات). */
interface RecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((e: { resultIndex: number; results: ArrayLike<RecognitionResultLike> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
interface RecognitionResultLike {
  isFinal: boolean;
  0: { transcript: string };
}

export interface SpeechChunk {
  /** النص كاملاً حتى الآن (النهائي + المؤقت). */
  text: string;
  final: boolean;
}

export type SpeechLang = 'ar' | 'en';

/** خطأ التعرّف على الكلام. denied = رفض إذن الميكروفون. */
export class SpeechError extends Error {
  constructor(readonly code: 'denied' | 'noSpeech' | 'unsupported' | 'failed') {
    super(code);
  }
}

const LOCALES: Record<SpeechLang, string> = { ar: 'ar-JO', en: 'en-US' };

/**
 * الكلام إلى نص (SpeechRecognition) والنص إلى كلام (speechSynthesis) في المتصفح نفسه،
 * فلا يُرفع الصوت إلى أي خادم. Chrome و Edge و Safari تدعم التعرّف؛ Firefox لا.
 */
@Injectable({ providedIn: 'root' })
export class SpeechService {
  private readonly zone = inject(NgZone);
  private active: RecognitionLike | null = null;
  readonly listening = signal(false);
  readonly speaking = signal(false);

  private get ctor(): (new () => RecognitionLike) | undefined {
    const w = globalThis as unknown as Record<string, unknown>;
    return (w['SpeechRecognition'] ?? w['webkitSpeechRecognition']) as
      | (new () => RecognitionLike)
      | undefined;
  }

  get canListen(): boolean {
    return !!this.ctor;
  }

  get canSpeak(): boolean {
    return typeof speechSynthesis !== 'undefined';
  }

  /**
   * يستمع حتى يتوقف المتكلم (أو stop())، ويبثّ النص أولاً بأول، ثم يكتمل بعد النص النهائي.
   * إلغاء الاشتراك يوقف الميكروفون.
   */
  listen(lang: SpeechLang): Observable<SpeechChunk> {
    return new Observable<SpeechChunk>((sub) => {
      const Ctor = this.ctor;
      if (!Ctor) {
        sub.error(new SpeechError('unsupported'));
        return;
      }
      this.stopSpeaking();
      this.active?.abort();
      const rec = new Ctor();
      this.active = rec;
      rec.lang = LOCALES[lang];
      rec.interimResults = true;
      rec.continuous = false;
      rec.maxAlternatives = 1;
      let finalText = '';
      let lastText = '';
      rec.onresult = (e) =>
        this.zone.run(() => {
          let interim = '';
          for (let i = e.resultIndex; i < e.results.length; i++) {
            const r = e.results[i];
            if (r.isFinal) finalText += r[0].transcript;
            else interim += r[0].transcript;
          }
          lastText = (finalText + interim).trim();
          sub.next({ text: lastText, final: false });
        });
      rec.onerror = (e) =>
        this.zone.run(() => {
          this.listening.set(false);
          const code =
            e.error === 'not-allowed' || e.error === 'service-not-allowed'
              ? 'denied'
              : e.error === 'no-speech' || e.error === 'aborted'
                ? 'noSpeech'
                : 'failed';
          sub.error(new SpeechError(code));
        });
      rec.onend = () =>
        this.zone.run(() => {
          this.listening.set(false);
          if (this.active === rec) this.active = null;
          const text = (finalText || lastText).trim();
          if (!text) {
            sub.error(new SpeechError('noSpeech'));
            return;
          }
          sub.next({ text, final: true });
          sub.complete();
        });
      try {
        rec.start();
        this.listening.set(true);
      } catch {
        sub.error(new SpeechError('failed'));
      }
      return () => {
        rec.onresult = rec.onerror = rec.onend = null;
        if (this.active === rec) {
          rec.abort();
          this.active = null;
        }
        this.listening.set(false);
      };
    });
  }

  /** ينهي الاستماع ويعتمد ما قيل حتى الآن. */
  stop(): void {
    this.active?.stop();
  }

  /** يقرأ النص بصوت مناسب للغة. يقطع أي قراءة سابقة. */
  speak(text: string, lang: SpeechLang): void {
    if (!this.canSpeak || !text.trim()) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text.replace(/[•#*]/g, ' '));
    u.lang = LOCALES[lang];
    const voice = speechSynthesis
      .getVoices()
      .find((v) => v.lang.toLowerCase().startsWith(lang));
    if (voice) u.voice = voice;
    u.onstart = () => this.zone.run(() => this.speaking.set(true));
    u.onend = u.onerror = () => this.zone.run(() => this.speaking.set(false));
    speechSynthesis.speak(u);
  }

  stopSpeaking(): void {
    if (this.canSpeak) speechSynthesis.cancel();
    this.speaking.set(false);
  }
}
