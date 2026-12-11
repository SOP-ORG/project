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

/** أسماء أصوات معروفة على Windows وmacOS وChrome، لاختيار صوت أنثوي للسكرتيرة. */
const FEMALE_VOICE = /(female|hoda|salma|laila|layla|zira|amira|noura|hala|sara|maryam|zariyah|samantha|hazel|susan|aria|jenny|emma|libby|sonia|karen|moira)/i;
const MALE_VOICE = /(\bmale\b|naayf|hamed|tarik|shakir|maged|majed|david|mark|george|james|daniel|ravi|guy|ryan|alex|fred)/i;
const LOCALES: Record<SpeechLang, string> = { ar: 'ar-JO', en: 'en-US' };
/** مدة السكوت بعد آخر كلمة قبل اعتماد الكلام وإرساله. */
const SILENCE_MS = 2500;
/** مهلة انتظار أول كلمة قبل اعتبار أنه لم يُقَل شيء. */
const NO_SPEECH_MS = 8000;
/** أقصى مدة للتسجيل الواحد. */
const MAX_LISTEN_MS = 120_000;

/**
 * الكلام إلى نص (SpeechRecognition) والنص إلى كلام (speechSynthesis) في المتصفح نفسه،
 * فلا يُرفع الصوت إلى أي خادم. Chrome و Edge و Safari تدعم التعرّف؛ Firefox لا.
 */
@Injectable({ providedIn: 'root' })
export class SpeechService {
  private readonly zone = inject(NgZone);
  private active: RecognitionLike | null = null;
  /** ينهي الجلسة الحالية دون استئناف تلقائي. */
  private finishActive: (() => void) | null = null;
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
   * يستمع حتى يسكت المتكلم مدة SILENCE_MS (أو stop())، ويبثّ النص أولاً بأول، ثم يكتمل.
   * الوقفات القصيرة بين الجمل لا تنهي التسجيل.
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
      rec.continuous = true;
      rec.maxAlternatives = 1;
      const startedAt = Date.now();
      let lastHeardAt = startedAt;
      let committed = ''; // نص الجلسات السابقة (بعد الاستئناف)
      let finalText = ''; // النص النهائي في الجلسة الحالية
      let lastText = '';
      let ending = false;
      let silenceTimer: ReturnType<typeof setTimeout> | undefined;

      const finish = () => {
        ending = true;
        clearTimeout(silenceTimer);
        rec.stop();
      };
      const armSilence = (ms: number) => {
        clearTimeout(silenceTimer);
        silenceTimer = setTimeout(finish, ms);
      };
      armSilence(NO_SPEECH_MS);
      this.finishActive = finish;

      rec.onresult = (e) =>
        this.zone.run(() => {
          let interim = '';
          for (let i = e.resultIndex; i < e.results.length; i++) {
            const r = e.results[i];
            if (r.isFinal) finalText += r[0].transcript + ' ';
            else interim += r[0].transcript;
          }
          lastText = (committed + finalText + interim).replace(/\s+/g, ' ').trim();
          lastHeardAt = Date.now();
          armSilence(SILENCE_MS); // كل كلمة جديدة تؤجّل الإرسال
          sub.next({ text: lastText, final: false });
        });
      rec.onerror = (e) =>
        this.zone.run(() => {
          // no-speech/aborted في وقفة بعد كلام: نتركها لـ onend ليعتمد ما قيل.
          if ((e.error === 'no-speech' || e.error === 'aborted') && lastText) return;
          clearTimeout(silenceTimer);
          ending = true;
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
          const now = Date.now();
          const pause = lastText ? SILENCE_MS : NO_SPEECH_MS;
          // المتصفح أنهى الجلسة وحده (بعض الأجهزة تتجاهل continuous): نستأنف ما دام المتكلم لم يسكت بعد.
          if (!ending && now - lastHeardAt < pause && now - startedAt < MAX_LISTEN_MS) {
            committed = lastText ? lastText + ' ' : '';
            finalText = '';
            try {
              rec.start();
              return;
            } catch {
              /* نكمل للإنهاء */
            }
          }
          clearTimeout(silenceTimer);
          this.listening.set(false);
          if (this.active === rec) {
            this.active = null;
            this.finishActive = null;
          }
          const text = lastText.trim();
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
        clearTimeout(silenceTimer);
        sub.error(new SpeechError('failed'));
      }
      return () => {
        clearTimeout(silenceTimer);
        rec.onresult = rec.onerror = rec.onend = null;
        if (this.active === rec) {
          rec.abort();
          this.active = null;
          this.finishActive = null;
        }
        this.listening.set(false);
      };
    });
  }

  /** ينهي الاستماع ويعتمد ما قيل حتى الآن. */
  stop(): void {
    if (this.finishActive) this.finishActive();
    else this.active?.stop();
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

  /**
   * يقرأ عدة مقاطع بالتتابع، لكل مقطع لغته وصوتها (للسكرتيرة: جملة عربية ثم اسم إنجليزي).
   * يفضّل صوتاً أنثوياً إن وُجد على الجهاز، وإلا أي صوت غير ذكوري معروف.
   */
  speakParts(parts: { text: string; lang: SpeechLang }[], onPartStart?: (index: number) => void): void {
    const list = parts.filter((p) => p.text.trim());
    if (!this.canSpeak || !list.length) return;
    const gen = ++this.speakGen;
    speechSynthesis.cancel();
    // Chrome يُسقط أول جملة إن أُرسلت مباشرة بعد cancel()، وقد يبقى الصوت متوقفاً (paused) من قراءة سابقة.
    setTimeout(() => {
      if (gen !== this.speakGen) return;
      speechSynthesis.resume();
      list.forEach((p, i) => {
        const u = new SpeechSynthesisUtterance(p.text);
        u.lang = LOCALES[p.lang];
        const voice = this.voiceFor(p.lang);
        if (voice) u.voice = voice;
        u.pitch = 1.08;
        u.onstart = () =>
          this.zone.run(() => {
            if (gen !== this.speakGen) return;
            this.speaking.set(true);
            onPartStart?.(i);
          });
        const done = () =>
          this.zone.run(() => {
            // بقايا قراءة قديمة أُلغيت لا يجوز أن توقف القراءة الجديدة.
            if (gen === this.speakGen && i === list.length - 1) this.speaking.set(false);
          });
        u.onend = done;
        u.onerror = () => this.zone.run(() => gen === this.speakGen && this.speaking.set(false));
        speechSynthesis.speak(u);
      });
    }, 80);
  }

  /** هل حُمّلت أصوات الجهاز أصلاً؟ (تتأخر في أول لحظات الصفحة، فلا نحكم قبلها). */
  get hasAnyVoice(): boolean {
    return this.canSpeak && speechSynthesis.getVoices().length > 0;
  }

  /** هل على الجهاز صوت للغة؟ (قد لا يوجد صوت عربي في ويندوز دون تثبيت حزمة اللغة). */
  hasVoice(lang: SpeechLang): boolean {
    return (
      this.canSpeak && speechSynthesis.getVoices().some((v) => v.lang.toLowerCase().startsWith(lang))
    );
  }

  private voiceFor(lang: SpeechLang): SpeechSynthesisVoice | undefined {
    const voices = speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith(lang));
    return (
      voices.find((v) => FEMALE_VOICE.test(v.name)) ??
      voices.find((v) => !MALE_VOICE.test(v.name)) ??
      voices[0]
    );
  }

  private speakGen = 0;

  stopSpeaking(): void {
    this.speakGen++;
    if (this.canSpeak) speechSynthesis.cancel();
    this.speaking.set(false);
  }
}
