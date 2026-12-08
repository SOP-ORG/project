import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';

/** أقصى حجم للصورة قبل الرفع. */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/**
 * رفع الصور إلى Cloudinary (Upload Preset من نوع Unsigned) وإرجاع الرابط.
 * MockAPI لا يخزّن ملفات، فنحفظ الرابط فقط. [الدليل: UploadService]
 */
@Injectable({ providedIn: 'root' })
export class UploadService {
  private readonly http = inject(HttpClient);

  /** هل الإعداد مكتمل؟ الصفحات تخفي زر الرفع إن لم يكن. */
  get configured(): boolean {
    const c = environment.cloudinary;
    return !!c.cloudName && !!c.uploadPreset && !c.cloudName.includes('REPLACE_ME');
  }

  /** يقبل File أو Data URL (مثل صورة الكاميرا أو التوقيع). */
  upload(file: File | string, folder = 'event-platform'): Observable<string> {
    if (!this.configured) return throwError(() => new Error('CLOUDINARY_NOT_CONFIGURED'));
    if (file instanceof File && file.size > MAX_IMAGE_BYTES) {
      return throwError(() => new Error('FILE_TOO_LARGE'));
    }
    const { cloudName, uploadPreset } = environment.cloudinary;
    const body = new FormData();
    body.append('file', file);
    body.append('upload_preset', uploadPreset);
    body.append('folder', folder);
    return this.http
      .post<{ secure_url: string }>(
        `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`,
        body,
      )
      .pipe(map((res) => res.secure_url));
  }
}
