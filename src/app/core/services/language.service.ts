import { Directionality } from '@angular/cdk/bidi';
import { DOCUMENT } from '@angular/common';
import { computed, effect, inject, Injectable, signal } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';

export type AppLanguage = 'ar' | 'en';
export const LANGUAGES: readonly AppLanguage[] = ['ar', 'en'];

const STORAGE_KEY = 'lang';

/** اللغة واتجاه الصفحة. يضبط <html lang dir>، ويحدّث اتجاه Angular Material، ويحفظ الاختيار. */
@Injectable({ providedIn: 'root' })
export class LanguageService {
  private readonly translate = inject(TranslateService);
  private readonly document = inject(DOCUMENT);
  private readonly directionality = inject(Directionality);

  readonly lang = signal<AppLanguage>(readStoredLanguage());
  readonly dir = computed(() => (this.lang() === 'ar' ? 'rtl' : 'ltr'));
  /**
   * اللغة لـ Intl (التواريخ والأرقام والعملات).
   * نستخدم الأرقام اللاتينية في العربية أيضاً (nu-latn) لتوحيد العرض مع الأسعار والجداول.
   */
  readonly locale = computed(() => (this.lang() === 'ar' ? 'ar-JO-u-nu-latn' : 'en-US'));

  constructor() {
    this.translate.addLangs([...LANGUAGES]);
    effect(() => {
      const lang = this.lang();
      const dir = this.dir();
      const html = this.document.documentElement;
      html.lang = lang;
      html.dir = dir;
      // يقلب القوائم والحوارات والـ Overlays في Angular Material.
      this.directionality.valueSignal.set(dir);
      this.translate.use(lang);
      localStorage.setItem(STORAGE_KEY, lang);
    });
  }

  setLanguage(lang: AppLanguage): void {
    this.lang.set(lang);
  }

  toggle(): void {
    this.lang.update((l) => (l === 'ar' ? 'en' : 'ar'));
  }
}

function readStoredLanguage(): AppLanguage {
  const stored = localStorage.getItem(STORAGE_KEY);
  return stored === 'en' || stored === 'ar' ? stored : 'ar';
}
