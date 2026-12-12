import { Injectable, NgZone, inject, signal } from '@angular/core';
import { Observable } from 'rxjs';
import { humanizeForSpeech } from '../utils/speech-text.utils';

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
const FEMALE_VOICE = /(female|hoda|salma|sana|rana|reem|laila|layla|zira|amira|noura|hala|sara|maryam|zariyah|samantha|hazel|susan|aria|jenny|emma|libby|sonia|karen|moira)/i;
const MALE_VOICE = /(\bmale\b|naayf|hamed|taim|tarik|shakir|maged|majed|david|mark|george|james|daniel|ravi|guy|ryan|alex|fred)/i;
const LOCALES: Record<SpeechLang, string> = { ar: 'ar-JO', en: 'en-US' };
/** مدة السكوت بعد آخر كلمة قبل اعتماد الكلام وإرساله. */
const SILENCE_MS = 2500;
/** مهلة انتظار أول كلمة قبل اعتبار أنه لم يُقَل شيء. */
const NO_SPEECH_MS = 8000;
/** أقصى مدة للتسجيل الواحد. */
const MAX_LISTEN_MS = 120_000;

/**
 * التعرّف عبر Web Speech API، والقراءة عبر خادم TTS عند توفره أو صوت المتصفح.
 * خادم Edge-TTS يرسل نص القراءة إلى Microsoft لتوليد الصوت.
 * Chrome و Edge و Safari تدعم التعرّف؛ Firefox لا.
 */
@Injectable({ providedIn: 'root' })
export class SpeechService {
  private readonly zone = inject(NgZone);

  constructor() {
    this.probeCloud();
  }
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
    if (!list.length) return;
    // الصوت السحابي البشري إن كان السيرفر جاهزاً، وإلا صوت المتصفح.
    if (this.cloud === true) return this.speakCloud(list, 0, onPartStart);
    if (!this.canSpeak) return;
    this.speakBrowser(list, 0, onPartStart);
  }

  /** هل خادم الصوت السحابي (/api/tts) مضبوط؟ يُفحص مرة واحدة ويُتجاهل بصمت إن غاب. */
  private cloud: boolean | null = null;
  private audio?: HTMLAudioElement;
  private fetches?: AbortController;

  probeCloud(): void {
    if (this.cloud !== null || typeof fetch === 'undefined') return;
    this.cloud = false;
    try {
      fetch('/api/tts', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((j: { configured?: boolean } | null) => (this.cloud = j?.configured === true))
        .catch(() => (this.cloud = false));
    } catch {
      this.cloud = false;
    }
  }

  /**
   * صوت الخادم: كل مقطع طلب واحد (نبرة متصلة أطبع من جمل مقطّعة). نطلب كل المقاطع معاً ونشغّلها
   * بالترتيب؛ وإن فشل أي مقطع تُكمل القراءة بصوت المتصفح من المقطع الذي فشل.
   */
  private speakCloud(list: { text: string; lang: SpeechLang }[], from: number, onPartStart?: (index: number) => void): void {
    const gen = ++this.speakGen;
    if (this.canSpeak) speechSynthesis.cancel();
    this.audio?.pause();
    this.fetches?.abort();
    const ctrl = (this.fetches = new AbortController());
    const clips = list.map((p) =>
      fetch('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: humanizeForSpeech(p.text, p.lang === 'ar' ? 'ar' : 'en'), lang: p.lang }),
        signal: ctrl.signal,
      }).then((r) => {
        if (!r.ok) throw new Error('tts');
        return r.blob();
      }),
    );
    clips.forEach((c) => c.catch(() => undefined));
    void (async () => {
      for (let i = from; i < list.length; i++) {
        let url = '';
        try {
          url = URL.createObjectURL(await clips[i]);
          if (gen !== this.speakGen) return URL.revokeObjectURL(url);
          const audio = (this.audio = new Audio(url));
          await new Promise<void>((resolve, reject) => {
            audio.onplaying = () =>
              this.zone.run(() => {
                if (gen !== this.speakGen) return;
                this.speaking.set(true);
                onPartStart?.(i);
              });
            audio.onended = () => resolve();
            audio.onerror = () => reject(new Error('audio'));
            audio.play().catch(reject);
          });
          URL.revokeObjectURL(url);
        } catch {
          if (url) URL.revokeObjectURL(url);
          if (gen !== this.speakGen) return;
          // الصوت السحابي تعطّل: نكمل من هذا المقطع بصوت المتصفح
          this.zone.run(() => this.speaking.set(false));
          if (this.canSpeak) this.speakBrowser(list, i, onPartStart);
          return;
        }
      }
      this.zone.run(() => gen === this.speakGen && this.speaking.set(false));
    })();
  }

  private speakBrowser(parts: { text: string; lang: SpeechLang }[], from: number, onPartStart?: (index: number) => void): void {
    const list = parts.slice(from);
    const gen = ++this.speakGen;
    this.audio?.pause();
    speechSynthesis.cancel();
    // Chrome يُسقط أول جملة إن أُرسلت مباشرة بعد cancel()، وقد يبقى الصوت متوقفاً (paused) من قراءة سابقة.
    setTimeout(() => {
      if (gen !== this.speakGen) return;
      speechSynthesis.resume();
      // نقسّم كل مقطع إلى جمل، ولكل جملة نبرتها: السؤال أرفع، والتعجب أبهج وأسرع، والبقية دافئة
      const sentences = list.flatMap((p, i) =>
        humanizeForSpeech(p.text, p.lang === 'ar' ? 'ar' : 'en')
          .split(/(?<=[.!؟?!…،:])\s+/)
          .map((t) => t.trim())
          .filter(Boolean)
          .map((text) => ({ text, lang: p.lang, part: i + from })),
      );
      sentences.forEach((p, n) => {
        const u = new SpeechSynthesisUtterance(p.text);
        u.lang = LOCALES[p.lang];
        const voice = this.voiceFor(p.lang);
        if (voice) u.voice = voice;
        const ask = /[؟?]$/.test(p.text);
        const cheer = /!$/.test(p.text);
        const soft = /[،,:]$/.test(p.text);
        // دلع: طبقة أعلى وإيقاع أبطأ قليلاً، مع تلوين خفيف يتبدل بين الجمل حتى لا تبدو رتيبة
        u.pitch = Math.min(2, 1.22 + (ask ? 0.12 : cheer ? 0.14 : soft ? -0.03 : 0) + (n % 2 ? 0.04 : 0));
        u.rate = ask ? 0.97 : cheer ? 1.04 : soft ? 0.98 : 0.94;
        u.onstart = () =>
          this.zone.run(() => {
            if (gen !== this.speakGen) return;
            this.speaking.set(true);
            onPartStart?.(p.part);
          });
        const done = () =>
          this.zone.run(() => {
            // بقايا قراءة قديمة أُلغيت لا يجوز أن توقف القراءة الجديدة.
            if (gen === this.speakGen && n === sentences.length - 1) this.speaking.set(false);
          });
        u.onend = done;
        u.onerror = () => this.zone.run(() => gen === this.speakGen && this.speaking.set(false));
        speechSynthesis.speak(u);
      });
    }, 80);
  }

  /** هل حُمّلت أصوات الجهاز أصلاً؟ (تتأخر في أول لحظات الصفحة، فلا نحكم قبلها). */
  get hasAnyVoice(): boolean {
    return this.cloud === true || (this.canSpeak && speechSynthesis.getVoices().length > 0);
  }

  /** هل على الجهاز صوت للغة؟ (قد لا يوجد صوت عربي في ويندوز دون تثبيت حزمة اللغة). */
  hasVoice(lang: SpeechLang): boolean {
    return (
      this.cloud === true ||
      (this.canSpeak && speechSynthesis.getVoices().some((v) => v.lang.toLowerCase().startsWith(lang)))
    );
  }

  /**
   * أحسن صوت متاح: نقيّم كل صوت — «طبيعي» (Natural/Online/Neural) أهم شيء، ثم أنثوي، ثم لهجة قريبة
   * من الأردن (ar-JO ثم مصر/السعودية)، ونستبعد الذكوري. أصوات Edge العصبية أقرب للبشر من أصوات ويندوز المحلية.
   */
  private voiceFor(lang: SpeechLang): SpeechSynthesisVoice | undefined {
    const voices = speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().replace('_', '-').startsWith(lang));
    const score = (v: SpeechSynthesisVoice) => {
      const region = v.lang.toLowerCase().replace('_', '-');
      return (
        (/natural|online|neural/i.test(v.name) ? 8 : 0) +
        (FEMALE_VOICE.test(v.name) ? 4 : 0) -
        (MALE_VOICE.test(v.name) ? 10 : 0) +
        (region.endsWith('-jo') ? 2 : region.endsWith('-eg') || region.endsWith('-sa') ? 1 : 0)
      );
    };
    return [...voices].sort((a, b) => score(b) - score(a))[0];
  }

  private speakGen = 0;

  stopSpeaking(): void {
    this.speakGen++;
    this.fetches?.abort();
    this.audio?.pause();
    if (this.canSpeak) speechSynthesis.cancel();
    this.speaking.set(false);
  }
}
