import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import {
  catchError,
  defer,
  finalize,
  map,
  Observable,
  of,
  retry,
  switchMap,
  throwError,
  timeout,
} from 'rxjs';
import { environment } from '../../../environments/environment';
import { silentContext } from '../http/http-context';
import { LanguageService } from './language.service';

/** أسباب فشل الذكاء الاصطناعي، تُعرض بمفاتيح ai.errors.<code>. */
export type AiErrorCode = 'unavailable' | 'badResponse' | 'failed' | 'timeout';

/** أقصى انتظار لرد النموذج (يمكن تغييره من environment.ollama.timeoutMs). الرؤية أبطأ. */
export const DEFAULT_AI_TIMEOUT_MS = 90_000;
export const DEFAULT_VISION_TIMEOUT_MS = 150_000;

export class AiError extends Error {
  constructor(readonly code: AiErrorCode) {
    super(code);
  }
}

/** مفتاح الترجمة لأي خطأ من AiService. */
export function aiErrorKey(err: unknown): string {
  return `ai.errors.${err instanceof AiError ? err.code : 'failed'}`;
}

/** يقرأ JSON من نص النموذج. بعض النماذج تحيط الرد بـ ```json رغم format. */
export function parseAiJson<T>(content: string): T {
  const trimmed = content
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```$/, '')
    .trim();
  try {
    return JSON.parse(trimmed) as T;
  } catch {
    throw new AiError('badResponse');
  }
}

/** يحوّل HttpErrorResponse إلى AiError: status 0 = Ollama غير شغّال أو CORS. */
export function toAiError(err: unknown): AiError {
  if (err instanceof AiError) return err;
  if (err instanceof HttpErrorResponse && (err.status === 0 || err.status === 404)) {
    return new AiError('unavailable');
  }
  return new AiError('failed');
}

/** حروف لغات لا يستخدمها الموقع (سيريلية، صينية/يابانية، كورية، تايلندية، يونانية…). */
const FOREIGN_SCRIPT =
  /[\u0370-\u03FF\u0400-\u052F\u0590-\u05FF\u0E00-\u0E7F\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF]/;
/**
 * نص مولَّد مشوّه: حروف لاتينية بتشكيل فيتنامي (ố، ạ…)، أو حرف لاتيني ملتصق بحرف عربي
 * أو بتشكيل عربي داخل الكلمة نفسها («bốّأ»).
 */
const CORRUPT =
  /[\u1E00-\u1EFF]|[\u0621-\u064A][A-Za-z\u00C0-\u024F]|[A-Za-z\u00C0-\u024F][\u0621-\u064A\u064B-\u0652]/;

function suspicious(word: string): boolean {
  return FOREIGN_SCRIPT.test(word) || CORRUPT.test(word);
}

/**
 * كلمات مريبة في الرد (لغة أخرى أو نص مشوّه). ما ورد حرفياً في المدخلات مسموح: أسماء الكتالوج
 * الحقيقية (مثل منتج اسمه بالروسية) يجوز أن يعيدها النموذج كما هي، ولا تُعدّ خطأ لغة.
 */
export function foreignWords(value: unknown, allowed = '', depth = 0): string[] {
  if (depth > 32) return [];
  if (typeof value === 'string') {
    const allow = allowed.toLowerCase();
    return value
      .split(/[\s,.;:!?()\[\]{}"'«»،؛؟/|-]+/u)
      .filter((w) => w && suspicious(w) && !allow.includes(w.toLowerCase()));
  }
  if (Array.isArray(value)) return value.flatMap((v) => foreignWords(v, allowed, depth + 1));
  if (value && typeof value === 'object')
    return Object.values(value).flatMap((v) => foreignWords(v, allowed, depth + 1));
  return [];
}

/** هل في أي نص داخل الرد حروف من لغة غير العربية والإنجليزية (أو نص مشوّه) لم ترد في المدخلات؟ */
export function hasForeignScript(value: unknown, allowed = ''): boolean {
  return foreignWords(value, allowed).length > 0;
}

/** هل في النص المعروض للمستخدم حرف عربي؟ الكلمات المفتاحية ثنائية اللغة فلا تُحسب. */
export function hasArabic(value: unknown, depth = 0): boolean {
  if (depth > 32) return false;
  if (typeof value === 'string') return /[\u0600-\u06FF]/.test(value);
  if (Array.isArray(value)) return value.some((v) => hasArabic(v, depth + 1));
  if (value && typeof value === 'object')
    return Object.entries(value).some(([k, v]) => !/keywords/i.test(k) && hasArabic(v, depth + 1));
  return false;
}

/**
 * لغة الرد: لغة ما كتبه المستخدم بنفسه إن كان نصاً حراً (عربي أو لاتيني)،
 * وإلا لغة الموقع. البيانات المرسلة كـ JSON لا تحدد اللغة.
 */
export function replyLanguage(userText: string, siteLang: 'ar' | 'en'): 'ar' | 'en' {
  const t = userText.trim();
  if (!t || t.startsWith('{') || t.startsWith('[')) return siteLang;
  const arabic = (t.match(/[\u0600-\u06FF]/g) ?? []).length;
  const latin = (t.match(/[A-Za-z]/g) ?? []).length;
  if (arabic === 0 && latin === 0) return siteLang;
  return arabic >= latin ? 'ar' : 'en';
}

/**
 * أدوات الموقع تعلن لغة ردّها صراحةً بسطر «OUTPUT LANGUAGE: Arabic|English» (من langInstruction):
 * لغة الواجهة. وإلا فلغة ما كتبه المستخدم (الدردشة). بدون هذا كان نص المستخدم الإنجليزي المولَّد
 * من الأرقام والوقائع (مثل «Event type: ... Guests: ...») يجعل الرد إنجليزياً والواجهة عربية.
 */
export function declaredLanguage(system: string): 'ar' | 'en' | null {
  const m = /OUTPUT LANGUAGE:\s*(Arabic|English)\b/.exec(system);
  return m ? (m[1] === 'Arabic' ? 'ar' : 'en') : null;
}

/** قاعدة اللغة التي تُضاف لكل Prompt، وتتقدم على أي تعليمة لغة أخرى فيه. */
export function languageRule(lang: 'ar' | 'en', strict = false): string {
  const name = lang === 'ar' ? 'Arabic' : 'English';
  return [
    `LANGUAGE RULE (overrides any other language instruction): write every human-readable text value in ${name}.`,
    'Never use Russian, Chinese or any other language or script.',
    'Keep enum values, IDs and numbers exactly as given; when a field explicitly asks for words in both Arabic and English, keep both.',
    ...(strict
      ? [`Your previous answer used another language. Rewrite all text in ${name} only.`]
      : []),
  ].join(' ');
}

interface OllamaChatResponse {
  message: { content: string };
}

/** Validate the JSON Schema subset used by this project before feature normalizers run. */
export function matchesAiSchema(value: unknown, schema: object, depth = 0): boolean {
  if (depth > 32) return false;
  const s = schema as {
    type?: string | string[];
    enum?: unknown[];
    properties?: Record<string, object>;
    required?: string[];
    items?: object;
  };
  if (s.enum && !s.enum.includes(value)) return false;
  const types = Array.isArray(s.type) ? s.type : s.type ? [s.type] : [];
  const matches = (type: string) =>
    type === 'null'
      ? value === null
      : type === 'array'
        ? Array.isArray(value)
        : type === 'object'
          ? value !== null && typeof value === 'object' && !Array.isArray(value)
          : type === 'integer'
            ? typeof value === 'number' && Number.isInteger(value)
            : type === 'number'
              ? typeof value === 'number' && Number.isFinite(value)
              : typeof value === type;
  if (types.length && !types.some(matches)) return false;
  if (Array.isArray(value) && s.items)
    return value.every((item) => matchesAiSchema(item, s.items!, depth + 1));
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    const record = value as Record<string, unknown>;
    if (s.required?.some((key) => !Object.prototype.hasOwnProperty.call(record, key))) return false;
    return Object.entries(s.properties ?? {}).every(
      ([key, child]) =>
        !Object.prototype.hasOwnProperty.call(record, key) ||
        matchesAiSchema(record[key], child, depth + 1),
    );
  }
  return true;
}

/**
 * الخدمة الموحّدة لـ Ollama المحلي. [الدليل: الخدمة الموحّدة]
 * - format = JSON Schema يجبر النموذج على شكل الرد.
 * - الصور Base64 بلا بادئة data: وتُرسَل إلى نموذج الرؤية.
 * - الإلغاء: إلغاء الاشتراك يلغي طلب HTTP.
 * - لا Toast عام: كل مكوّن يعرض aiErrorKey بنفسه، مع رسالة واضحة إن لم يكن Ollama شغّالاً.
 */
@Injectable({ providedIn: 'root' })
export class AiService {
  private readonly http = inject(HttpClient);
  private readonly language = inject(LanguageService);
  private readonly pending = signal(0);
  readonly busy = computed(() => this.pending() > 0);

  /**
   * يرسل الطلب بقاعدة لغة واحدة لكل الأدوات: اللغة المعلنة في الـ Prompt (لغة الواجهة)،
   * وإلا لغة نص المستخدم، وإلا لغة الموقع.
   * إن ظهرت في الرد لغة أخرى (مثل الروسية) يعيد الطلب مرة واحدة بتشديد، ثم يرفض الرد.
   */
  ask<T>(
    system: string,
    user: string,
    schema: object,
    images?: string[],
    /** ما كتبه المستخدم بنفسه. الأدوات التي تركّب النص من بيانات تمرر '' فيُتبع لغة الموقع. */
    typed: string = user,
  ): Observable<T> {
    const lang =
      declaredLanguage(system) ?? replyLanguage(typed, this.language.lang() === 'ar' ? 'ar' : 'en');
    const allowed = `${system}\n${user}`;
    // نموذج الرؤية يتجاهل أحياناً تعليمة اللغة في system، فنكررها مع الصورة.
    const prompt = images?.length ? `${user}\n${languageRule(lang)}` : user;
    // النموذج المحلي يخطئ أحياناً (JSON ناقص أو حروف مشوّهة) ثم ينجح في المحاولة التالية:
    // نعيد الطلب كله مرة واحدة قبل أن نُظهر الخطأ للمستخدم.
    return defer(() =>
      this.send<T>(`${system}\n${languageRule(lang)}`, prompt, schema, images).pipe(
        switchMap((value) =>
          hasForeignScript(value, allowed)
            ? this.send<T>(`${system}\n${languageRule(lang, true)}`, prompt, schema, images).pipe(
                map((second) => {
                  if (hasForeignScript(second, allowed)) throw new AiError('badResponse');
                  return second;
                }),
              )
            : of(value),
        ),
        // نموذج الرؤية قد يرد بالإنجليزية كاملاً: يترجمه النموذج النصي، وإن فشل نُبقي الرد كما هو.
        switchMap((value) =>
          images?.length && lang === 'ar' && !hasArabic(value)
            ? this.send<T>(
                [
                  'Translate every human-readable text value of this JSON into Arabic, including item and zone names.',
                  'Keep the structure, keys, enum values, IDs, numbers and any "keywords" arrays unchanged.',
                ].join(' '),
                JSON.stringify(value),
                schema,
              ).pipe(
                map((translated) => (hasForeignScript(translated) ? value : translated)),
                catchError(() => of(value)),
              )
            : of(value),
        ),
      ),
    ).pipe(
      retry({
        count: 1,
        delay: (err: unknown) =>
          err instanceof AiError && err.code === 'badResponse' ? of(0) : throwError(() => err),
      }),
    );
  }

  private send<T>(system: string, user: string, schema: object, images?: string[]): Observable<T> {
    const { url, textModel, visionModel } = environment.ollama;
    const limit =
      environment.ollama.timeoutMs ??
      (images?.length ? DEFAULT_VISION_TIMEOUT_MS : DEFAULT_AI_TIMEOUT_MS);
    return defer(() => {
      this.pending.update((n) => n + 1);
      return this.http
        .post<OllamaChatResponse>(
          url,
          {
            model: images?.length ? visionModel : textModel,
            stream: false,
            format: schema,
            options: { temperature: 0.2 },
            messages: [
              { role: 'system', content: system },
              { role: 'user', content: user, ...(images?.length ? { images } : {}) },
            ],
          },
          { context: silentContext() },
        )
        .pipe(
          // رد لا يصل خلال المهلة: خطأ واضح يعرض زر إعادة المحاولة، بدل انتظار بلا نهاية.
          timeout({ first: limit, with: () => throwError(() => new AiError('timeout')) }),
          map((res) => {
            const value = parseAiJson<T>(res?.message?.content ?? '');
            if (!matchesAiSchema(value, schema)) throw new AiError('badResponse');
            return value;
          }),
          catchError((err) => throwError(() => toAiError(err))),
          finalize(() => this.pending.update((n) => Math.max(0, n - 1))),
        );
    });
  }
}

/** يحوّل data URL إلى Base64 بلا بادئة، كما يطلبه Ollama. */
export function stripDataUrl(dataUrl: string): string {
  const i = dataUrl.indexOf(',');
  return dataUrl.startsWith('data:') && i >= 0 ? dataUrl.slice(i + 1) : dataUrl;
}
