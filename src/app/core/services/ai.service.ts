import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { catchError, defer, finalize, map, Observable, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { silentContext } from '../http/http-context';

/** أسباب فشل الذكاء الاصطناعي، تُعرض بمفاتيح ai.errors.<code>. */
export type AiErrorCode = 'unavailable' | 'badResponse' | 'failed';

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
  private readonly pending = signal(0);
  readonly busy = computed(() => this.pending() > 0);

  ask<T>(system: string, user: string, schema: object, images?: string[]): Observable<T> {
    const { url, textModel, visionModel } = environment.ollama;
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
