import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { catchError, Observable, throwError } from 'rxjs';
import { silentContext } from '../http/http-context';

/** مصدر من نتائج البحث فيه أسعار بالدينار. */
export interface PriceSource {
  title: string;
  url: string;
  prices: number[];
}

/** ملخص أسعار الويب في الأردن: الوسيط هو المقترح، والنطاق بين الربعين. */
export interface WebPriceReport {
  summary: { count: number; median: number; low: number; high: number } | null;
  sources: PriceSource[];
}

/** مفاتيح ترجمة الأخطاء: priceSearch.errors.<code>. */
export type PriceSearchError = 'notConfigured' | 'unavailable' | 'badKey' | 'failed';

/**
 * يبحث عن أسعار منتج في الأردن عبر السيرفر المحلي (npm run price:server)،
 * الذي يحمل مفتاح Ollama Web Search. لا يحفظ شيئاً ولا يغيّر السعر بنفسه.
 */
@Injectable({ providedIn: 'root' })
export class PriceSearchService {
  private readonly http = inject(HttpClient);

  search(name: string, mode: 'sale' | 'rent'): Observable<WebPriceReport> {
    return this.http
      .post<WebPriceReport>('/api/price-search', { name, mode }, { context: silentContext() })
      .pipe(catchError((err) => throwError(() => priceSearchError(err))));
  }
}

export function priceSearchError(err: unknown): PriceSearchError {
  if (!(err instanceof HttpErrorResponse)) return 'failed';
  if (err.status === 503) return 'notConfigured';
  // السيرفر المحلي غير مشغّل: الـ proxy يرد 500/502/504 أو 0.
  if (err.status === 0 || err.status === 504 || (err.status >= 500 && !err.error?.error))
    return 'unavailable';
  if (err.error?.error === 'BAD_KEY') return 'badKey';
  return 'failed';
}
