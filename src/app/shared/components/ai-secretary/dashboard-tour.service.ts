import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';
import { foldText } from '../../../core/utils/text.utils';

export function wantsDashboardTour(text: string): boolean {
  const t = foldText(text);
  return /شرح|اشرح|عرفني|جوله|فهمني|explain|tour|walk.*through|show.*around/.test(t) &&
    /لوحه|تحكم|داشبورد|dashboard/.test(t);
}

const TARGETS = ['quick', 'summary', 'charts', 'requests'];

/** Only explicitly authored dashboard sections can be highlighted. */
@Injectable({ providedIn: 'root' })
export class DashboardTourService {
  private readonly document = inject(DOCUMENT);
  private current?: HTMLElement;

  steps(): string[] {
    return TARGETS.filter(key => !!this.find(key));
  }

  private find(key: string): HTMLElement | null {
    if (!TARGETS.includes(key)) return null;
    return this.document.querySelector<HTMLElement>(`[data-secretary-tour="${key}"]`);
  }

  show(key: string): void {
    const element = this.find(key);
    if (element === this.current) return;
    this.clear();
    if (!element) return;
    this.current = element;
    element.classList.add('secretary-tour-active');
    const reduce = this.document.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    element.scrollIntoView?.({ behavior: reduce ? 'instant' : 'smooth', block: 'center', inline: 'nearest' });
  }

  clear(): void {
    this.current?.classList.remove('secretary-tour-active');
    this.current = undefined;
  }
}
