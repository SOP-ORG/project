import { HttpClient, HttpContext } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, map, Observable, of, switchMap, throwError } from 'rxjs';

export interface ApiOptions {
  /** مثل silentContext() لطلبات الـ Polling. */
  context?: HttpContext;
}

/**
 * Service عامة يرثها كل مورد بدل تكرار الكود 14 مرة.
 * MockAPI يخزّن فقط ولا يحتوي منطقاً: القواعد في خدمات المنطق.
 */
export abstract class BaseApiService<T extends { id: string }> {
  protected readonly http = inject(HttpClient);
  protected abstract readonly url: string;

  /**
   * جلب كل السجلات، مع فلترة اختيارية بالتطابق التام.
   * - MockAPI يرجع 404 عندما لا توجد نتائج، فنحوّلها إلى مصفوفة فارغة.
   * - MockAPI قد يفلتر بـ «يحتوي» (?productId=1 يطابق 10 و 11)، فنعيد الفلترة بالتطابق التام.
   */
  getAll(query?: Record<string, string>, options: ApiOptions = {}): Observable<T[]> {
    return this.http.get<T[]>(this.url, { params: query, context: options.context }).pipe(
      catchError((err) => (err?.status === 404 ? of([] as T[]) : throwError(() => err))),
      map((items) => (query ? filterExact(items, query) : items)),
    );
  }

  getById(id: string, options: ApiOptions = {}): Observable<T> {
    return this.http.get<T>(`${this.url}/${id}`, { context: options.context });
  }

  create(item: Omit<T, 'id'>, options: ApiOptions = {}): Observable<T> {
    return this.http.post<T>(this.url, item, { context: options.context });
  }

  /**
   * يحفظ السجل كاملاً. [ملحق §13]
   * لا نرسل بيانات جزئية مع PUT: json-server يستبدل السجل كاملاً فتضيع بقية الحقول.
   */
  update(item: T, options: ApiOptions = {}): Observable<T> {
    return this.http.put<T>(`${this.url}/${item.id}`, item, { context: options.context });
  }

  /**
   * «اقرأ، ثم ادمج، ثم اكتب». [ملحق §13]
   * يقرأ السجل الحالي من الخادم، يدمج التغييرات، ثم يحفظ السجل كاملاً.
   * `check` اختياري: يُستدعى على السجل الحالي قبل الكتابة، ويرمي خطأً لإيقافها
   * (مثلاً: الحالة لم تعد AwaitingPayment).
   */
  patch(
    id: string,
    changes: Partial<Omit<T, 'id'>>,
    check?: (current: T) => void,
    options: ApiOptions = {},
  ): Observable<T> {
    return this.getById(id, options).pipe(
      switchMap((current) => {
        check?.(current);
        return this.update({ ...current, ...changes, id }, options);
      }),
    );
  }

  delete(id: string, options: ApiOptions = {}): Observable<T> {
    return this.http.delete<T>(`${this.url}/${id}`, { context: options.context });
  }
}

/** فلترة بالتطابق التام بعد MockAPI. مُصدَّرة للاختبار. */
export function filterExact<T>(items: T[], query: Record<string, string>): T[] {
  const entries = Object.entries(query);
  return items.filter((i) =>
    entries.every(([k, v]) => String((i as Record<string, unknown>)[k]) === v),
  );
}
