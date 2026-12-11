import { inject, Injectable } from '@angular/core';
import {
  catchError,
  defaultIfEmpty,
  filter,
  map,
  Observable,
  of,
  switchMap,
  take,
  takeUntil,
  timer,
} from 'rxjs';
import { AiFeaturesService } from '../../../core/services/ai-features.service';
import type { VoiceFillDirective } from './voice-fill.directive';

const keyOf = (f: { kind: string; label: string }): string => `${f.kind}|${f.label}`;

/**
 * سجلّ النماذج القابلة للتعبئة في الصفحة المفتوحة. كل [appVoiceFill] يسجّل نفسه عند الإنشاء
 * ويخرج عند الإزالة، فتستطيع السكرتيرة أن تملأ «نموذج الصفحة الحالية» مما قاله المستخدم
 * بنفس آلية زر «املأ بالصوت»: القيم تمرّ عبر الحقل نفسه فتعمل كل ربطات الصفحة.
 */
@Injectable({ providedIn: 'root' })
export class VoiceFillService {
  private readonly features = inject(AiFeaturesService);
  private readonly forms: VoiceFillDirective[] = [];

  register(d: VoiceFillDirective): void {
    this.forms.push(d);
  }

  unregister(d: VoiceFillDirective): void {
    const i = this.forms.indexOf(d);
    if (i >= 0) this.forms.splice(i, 1);
  }

  /** أحدث نموذج ظاهر فيه حقول. */
  active(): VoiceFillDirective | null {
    for (let i = this.forms.length - 1; i >= 0; i--) {
      if (this.forms[i].collect().length) return this.forms[i];
    }
    return null;
  }

  /** ينتظر ظهور نموذج بعد التنقل (الصفحات تُحمَّل كسولاً). */
  whenReady(maxMs = 5000): Observable<boolean> {
    return timer(0, 150).pipe(
      map(() => this.active() !== null),
      takeUntil(timer(maxMs)),
      filter(Boolean),
      take(1),
      defaultIfEmpty(false),
    );
  }

  /** عدد الحقول التي مُلئت، أو -1 إن لم يوجد نموذج. */
  fill(text: string): Observable<number> {
    const form = this.active();
    if (!form) return of(-1);
    const first = form.collect();
    return this.round(form, text).pipe(
      switchMap((n) => {
        if (!n) return of(0);
        // حقول تظهر بعد التعبئة الأولى (مثل «عدد الأيام» بعد اختيار الإيجار) تُملأ بجولة ثانية.
        const known = new Set(first.map((f) => keyOf(f.spec)));
        return timer(150).pipe(
          switchMap(() => this.round(form, text, known)),
          catchError(() => of(0)),
          map((m) => n + m),
        );
      }),
    );
  }

  private round(form: VoiceFillDirective, text: string, seen?: Set<string>): Observable<number> {
    const all = form.collect();
    const fields = seen ? all.filter((f) => !seen.has(keyOf(f.spec))) : all;
    if (!fields.length) return of(0);
    return this.features
      .formFill(text, fields.map((f) => f.spec))
      .pipe(
        map((values) => {
          let n = 0;
          fields.forEach((f, i) => {
            const v = values[`f${i}`];
            if (v === null || v === undefined) return;
            f.apply(v);
            n++;
          });
          return n;
        }),
      );
  }
}
