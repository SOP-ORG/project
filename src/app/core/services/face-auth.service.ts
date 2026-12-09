import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { catchError, map, Observable, retry, switchMap, throwError, timer } from 'rxjs';
import { environment } from '../../../environments/environment';
import { silentContext } from '../http/http-context';

/** أخطاء Face++ التي تعرضها الصفحات: errors.face.<code>. */
export type FaceErrorCode =
  | 'NO_FACE'
  | 'MANY_FACES'
  | 'NO_MATCH'
  | 'RATE_LIMIT'
  | 'SERVICE'
  | 'INTERNAL_ERROR'
  | 'ENROLLMENT_FAILED';

export class FaceError extends Error {
  constructor(
    readonly code: FaceErrorCode,
    readonly reason?: string,
    readonly requestId?: string,
  ) {
    super(code);
    this.name = 'FaceError';
  }
}

interface DetectResponse {
  faces?: { face_token: string }[];
}

interface AddFaceResponse {
  request_id?: string;
  face_added?: number;
  failure_detail?: { face_token: string; reason: string }[];
}

interface SearchResponse {
  results?: { face_token: string; confidence: number }[];
  thresholds?: Record<string, number>;
  faces?: unknown[];
}

/** يزيل البادئة data:image/jpeg;base64, لأن Face++ يريد Base64 خاماً. */
export function stripDataUrl(image: string): string {
  const i = image.indexOf('base64,');
  return i >= 0 ? image.slice(i + 'base64,'.length) : image;
}

/**
 * أقل نسبة ثقة (0–100) لقبول الدخول بالوجه.
 * 60 أسهل من عتبات Face++ الجاهزة (1e-3 ≈ 62، 1e-5 ≈ 74): رفض أقل لصاحب الوجه، وقبول خاطئ أكثر.
 * مناسبة لمشروع تدريبي، والبريد وكلمة المرور يبقيان متاحين.
 */
export const FACE_MATCH_MIN_CONFIDENCE = 60;

/** المطابقة مقبولة إذا كانت confidence >= FACE_MATCH_MIN_CONFIDENCE. */
export function bestMatch(res: SearchResponse): string | null {
  const best = res.results?.[0];
  return best && best.confidence >= FACE_MATCH_MIN_CONFIDENCE ? best.face_token : null;
}

/**
 * الكاميرا + Face++: تسجيل الوجه والبحث عنه. [الدليل: الدخول بالوجه]
 * الطلبات تمر عبر proxy.conf.json (/facepp) لتجنّب CORS.
 * أخطاء Face++ تُعرض داخل الصفحة، لذلك نستخدم silentContext (بلا Toast عام).
 */
@Injectable({ providedIn: 'root' })
export class FaceAuthService {
  private readonly http = inject(HttpClient);
  private readonly cfg = environment.facepp;

  /** التسجيل: صورة ← face_token مضاف إلى الـ FaceSet (وإلا ينتهي بعد 72 ساعة). */
  enroll(imageDataUrl: string): Observable<string> {
    return this.post<DetectResponse>('detect', { image_base64: stripDataUrl(imageDataUrl) }).pipe(
      map((res) => {
        const count = res.faces?.length ?? 0;
        if (count === 0) throw new FaceError('NO_FACE');
        if (count > 1) throw new FaceError('MANY_FACES');
        return res.faces![0].face_token;
      }),
      switchMap((token) =>
        this.post<AddFaceResponse>('faceset/addface', {
          outer_id: this.cfg.outerId,
          face_tokens: token,
        }).pipe(
          map((res) => {
            // Face++ يرجع 200 حتى لو لم يُضف الوجه، ويضع السبب في failure_detail.
            if (!res.face_added) {
              const reason = res.failure_detail?.[0]?.reason ?? 'UNKNOWN';
              console.warn('[Face++] addface failed', { reason, requestId: res.request_id });
              throw new FaceError(
                reason === 'INTERNAL_ERROR' ? 'INTERNAL_ERROR' : 'ENROLLMENT_FAILED',
                reason,
                res.request_id,
              );
            }
            return token;
          }),
          // Retry only an explicit provider internal error; never repeat face detection or an ambiguous network failure.
          retry({
            count: 2,
            delay: (error, index) =>
              error instanceof FaceError && error.code === 'INTERNAL_ERROR'
                ? timer(index * 1000)
                : throwError(() => error),
          }),
        ),
      ),
    );
  }

  /** الدخول: صورة ← face_token المطابق، أو خطأ NO_MATCH. */
  identify(imageDataUrl: string): Observable<string> {
    return this.post<SearchResponse>('search', {
      image_base64: stripDataUrl(imageDataUrl),
      outer_id: this.cfg.outerId,
    }).pipe(
      map((res) => {
        const token = bestMatch(res);
        if (!token) throw new FaceError('NO_MATCH');
        return token;
      }),
    );
  }

  private post<T>(path: string, extra: Record<string, string>): Observable<T> {
    const form = new FormData();
    form.append('api_key', this.cfg.key);
    form.append('api_secret', this.cfg.secret);
    Object.entries(extra).forEach(([k, v]) => form.append(k, v));
    return this.http
      .post<T>(`${this.cfg.baseUrl}/${path}`, form, { context: silentContext() })
      .pipe(catchError((err: unknown) => throwError(() => toFaceError(err))));
  }
}

function toFaceError(err: unknown): FaceError {
  if (err instanceof FaceError) return err;
  if (err instanceof HttpErrorResponse) {
    const msg = String(err.error?.error_message ?? '');
    // الرسالة الأصلية من Face++ للتشخيص (لا تحتوي المفاتيح).
    console.warn('[Face++]', err.status, msg || err.message);
    if (err.status === 403 && msg.includes('CONCURRENCY_LIMIT')) return new FaceError('RATE_LIMIT');
    if (msg.includes('NO_FACE') || msg.includes('IMAGE_ERROR')) return new FaceError('NO_FACE');
    // search على FaceSet فارغ يرجع خطأ: نعامله كعدم تطابق.
    if (msg.includes('EMPTY_FACESET')) return new FaceError('NO_MATCH');
  }
  return new FaceError('SERVICE');
}
