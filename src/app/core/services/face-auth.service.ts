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

interface EnrollmentResponse {
  request_id?: string;
  face_added?: number;
  failure_detail?: { face_token: string; reason: string }[];
}

interface CompareResponse {
  confidence?: number;
  thresholds?: Record<string, number>;
}

/** يزيل البادئة data:image/jpeg;base64, لأن Face++ يريد Base64 خاماً. */
export function stripDataUrl(image: string): string {
  const i = image.indexOf('base64,');
  return i >= 0 ? image.slice(i + 'base64,'.length) : image;
}

/** Accept only a valid comparison at Face++'s strict 1e-5 threshold. */
export function isFaceMatch({ confidence, thresholds }: CompareResponse): boolean {
  const threshold = thresholds?.['1e-5'];
  return (
    typeof threshold === 'number' &&
    threshold > 0 &&
    threshold <= 100 &&
    typeof confidence === 'number' &&
    confidence >= threshold &&
    confidence <= 100
  );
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
    return this.detectOne(imageDataUrl).pipe(
      switchMap((token) =>
        this.post<EnrollmentResponse>('faceset/create', {
          outer_id: this.cfg.outerId,
          face_tokens: token,
          force_merge: '1',
        }).pipe(
          map((res) => {
            // Face++ يرجع 200 حتى لو لم يُضف الوجه، ويضع السبب في failure_detail.
            if (!res.face_added) {
              const reason = res.failure_detail?.[0]?.reason ?? 'UNKNOWN';
              console.warn('[Face++] face enrollment failed', {
                reason,
                requestId: res.request_id,
              });
              throw new FaceError(
                reason === 'INTERNAL_ERROR' ? 'INTERNAL_ERROR' : 'ENROLLMENT_FAILED',
                reason,
                res.request_id,
              );
            }
            return token;
          }),
          // Retry an explicit provider error without re-detecting or retrying an ambiguous write.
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

  verify(imageDataUrl: string, enrolledToken: string): Observable<void> {
    return this.detectOne(imageDataUrl).pipe(
      switchMap((token) =>
        this.post<CompareResponse>('compare', {
          face_token1: enrolledToken,
          face_token2: token,
        }),
      ),
      map((response) => {
        if (!isFaceMatch(response)) throw new FaceError('NO_MATCH');
      }),
    );
  }

  private detectOne(imageDataUrl: string): Observable<string> {
    return this.post<DetectResponse>('detect', { image_base64: stripDataUrl(imageDataUrl) }).pipe(
      map(({ faces = [] }) => {
        if (faces.length === 0) throw new FaceError('NO_FACE');
        if (faces.length > 1) throw new FaceError('MANY_FACES');
        if (!faces[0].face_token) throw new FaceError('SERVICE');
        return faces[0].face_token;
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
    // بعض رسائل المزوّد تتضمّن معرّف الوجه، لذلك نسجّل رمز الخطأ فقط.
    const code = /^[A-Z0-9_]+/.exec(msg)?.[0];
    console.warn('[Face++]', err.status, code ?? 'SERVICE');
    if (err.status === 403 && msg.includes('CONCURRENCY_LIMIT')) return new FaceError('RATE_LIMIT');
    if (msg.includes('NO_FACE') || msg.includes('IMAGE_ERROR')) return new FaceError('NO_FACE');
    if (msg.includes('INVALID_FACE_TOKEN')) return new FaceError('NO_MATCH');
  }
  return new FaceError('SERVICE');
}
