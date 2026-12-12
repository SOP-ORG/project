import { DOCUMENT } from '@angular/common';
import { inject, Injectable, signal } from '@angular/core';

const STORAGE_KEY = 'rattiva.sceneSound';
const SRC = 'audio/truck-unload.mp3';

/**
 * صوت إفراغ الشاحنة في صفحات الدخول. [الدليل: AuthSceneComponent]
 * مكتوم افتراضياً، ويحفظ اختيار المستخدم (تشغيل/إطفاء) على الجهاز. تشغيله بالزر هو التفاعل
 * الذي تشترطه المتصفحات للسماح بالصوت.
 */
@Injectable({ providedIn: 'root' })
export class SceneSoundService {
  private readonly view = inject(DOCUMENT).defaultView;
  private audio?: HTMLAudioElement;
  readonly enabled = signal(this.read());
  readonly playing = signal(false);

  toggle(): void {
    this.enabled.update((v) => !v);
    try {
      this.view?.localStorage.setItem(STORAGE_KEY, this.enabled() ? 'on' : 'off');
    } catch {
      // التخزين محجوب (وضع خاص): يبقى الاختيار للجلسة الحالية فقط.
    }
    if (!this.enabled()) this.stop();
  }

  /** يشغّل الصوت من أوله إن كان مفعّلاً ولم يكن شغالاً. */
  play(): void {
    if (!this.enabled() || this.playing() || !this.view) return;
    const audio = (this.audio ??= this.create());
    audio.currentTime = 0;
    this.playing.set(true);
    // رفض المتصفح (منع التشغيل التلقائي) لا يُظهر خطأ: الزر يبقى متاحاً للمستخدم.
    try {
      // بعض البيئات (مثل jsdom) لا تُرجع وعداً من play().
      const started = audio.play() as Promise<void> | undefined;
      started?.catch(() => this.playing.set(false));
    } catch {
      this.playing.set(false);
    }
  }

  stop(): void {
    this.playing.set(false);
    this.audio?.pause();
  }

  private create(): HTMLAudioElement {
    const audio = new Audio(SRC);
    audio.preload = 'auto';
    audio.addEventListener('ended', () => this.playing.set(false));
    return audio;
  }

  private read(): boolean {
    try {
      return this.view?.localStorage.getItem(STORAGE_KEY) === 'on';
    } catch {
      return false;
    }
  }
}
