import { Injectable, signal } from '@angular/core';
import { MAX_COMPARE } from '../utils/ai-compare.utils';

const KEY = 'compare-products';

/** قائمة المقارنة: حتى 4 منتجات، تبقى طوال الجلسة (تتحمل إعادة تحميل الصفحة). */
@Injectable({ providedIn: 'root' })
export class CompareService {
  private readonly _ids = signal<string[]>(this.load());
  readonly ids = this._ids.asReadonly();

  has(id: string): boolean {
    return this._ids().includes(id);
  }

  isFull(): boolean {
    return this._ids().length >= MAX_COMPARE;
  }

  /** يضيف أو يزيل. يرجع false إن امتلأت القائمة ولم يُضَف. */
  toggle(id: string): boolean {
    if (this.has(id)) {
      this.set(this._ids().filter((x) => x !== id));
      return true;
    }
    if (this.isFull()) return false;
    this.set([...this._ids(), id]);
    return true;
  }

  remove(id: string): void {
    this.set(this._ids().filter((x) => x !== id));
  }

  clear(): void {
    this.set([]);
  }

  private set(ids: string[]): void {
    this._ids.set(ids);
    try {
      sessionStorage.setItem(KEY, JSON.stringify(ids));
    } catch {
      /* التخزين غير متاح: تبقى القائمة في الذاكرة فقط */
    }
  }

  private load(): string[] {
    try {
      const raw: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? '[]');
      return Array.isArray(raw) ? raw.map(String).slice(0, MAX_COMPARE) : [];
    } catch {
      return [];
    }
  }
}
