import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { catchError, finalize, map, Observable, throwError } from 'rxjs';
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
        map((res) => parseAiJson<T>(res?.message?.content ?? '')),
        catchError((err) => throwError(() => toAiError(err))),
        finalize(() => this.pending.update((n) => Math.max(0, n - 1))),
      );
  }
}

/** يحوّل data URL إلى Base64 بلا بادئة، كما يطلبه Ollama. */
export function stripDataUrl(dataUrl: string): string {
  const i = dataUrl.indexOf(',');
  return dataUrl.startsWith('data:') && i >= 0 ? dataUrl.slice(i + 1) : dataUrl;
}
