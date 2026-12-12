import { DOCUMENT } from '@angular/common';
import { Injectable, inject, signal } from '@angular/core';

export interface SecretarySelection { title: string; text: string; type: string; path?: string; }

@Injectable({ providedIn: 'root' })
export class SecretaryPickerService {
  private readonly document = inject(DOCUMENT);
  readonly selecting = signal(false);
  readonly selection = signal<SecretarySelection | null>(null);
  private target?: HTMLElement;
  private ring?: HTMLDivElement;
  private events?: AbortController;
  private picked?: () => void;

  start(picked: () => void): void {
    this.clear();
    this.picked = picked;
    this.selecting.set(true);
    this.document.documentElement.classList.add('secretary-picking');
    const ring = this.document.createElement('div');
    ring.setAttribute('aria-hidden', 'true');
    ring.style.cssText = 'position:fixed;pointer-events:none;z-index:1200;border:2px solid var(--primary);background:color-mix(in srgb,var(--primary) 9%,transparent);border-radius:10px;box-sizing:border-box;display:none;';
    this.document.body.append(ring);
    this.ring = ring;
    const controller = this.events = new AbortController();
    const options = { capture: true, signal: controller.signal };
    this.document.addEventListener('pointermove', e => {
      if (!this.selecting()) return;
      this.target = this.resolve(e.target) ?? undefined;
      this.draw();
    }, options);
    this.document.addEventListener('focusin', e => {
      if (this.selecting()) { this.target = this.resolve(e.target) ?? undefined; this.draw(); }
    }, options);
    this.document.addEventListener('click', e => {
      if (!this.selecting()) return;
      const target = this.resolve(e.target);
      if (!target) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      this.choose(target);
    }, options);
    this.document.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        e.preventDefault(); e.stopImmediatePropagation(); this.clear();
      } else if (this.selecting() && e.key === 'Enter' && this.target) {
        e.preventDefault(); e.stopImmediatePropagation(); this.choose(this.target);
      }
    }, options);
    this.document.addEventListener('scroll', () => this.draw(), options);
    this.document.defaultView?.addEventListener('resize', () => this.draw(), { signal: controller.signal });
  }

  private resolve(target: EventTarget | null): HTMLElement | null {
    if (!(target instanceof Element) || target.closest('app-ai-secretary') || ['HTML', 'BODY'].includes(target.tagName)) return null;
    return target.closest<HTMLElement>('button,a,input,textarea,select,app-chart-stat,app-stat-card,app-chart-card,article,fieldset,.section,section,form,[data-secretary-tour]') ?? (target instanceof HTMLElement ? target : target.parentElement);
  }

  private choose(target: HTMLElement): void {
    this.target = target;
    const clone = target.cloneNode(true) as HTMLElement;
    clone.querySelectorAll('input,textarea,select,script,style,[hidden],[aria-hidden="true"],[contenteditable]').forEach(e => e.remove());
    const text = /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable ? '' : (clone.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 1800);
    const title = (target.getAttribute('aria-label') || target.getAttribute('placeholder') || target.querySelector('h1,h2,h3,label')?.textContent || text || target.tagName).trim().slice(0, 100);
    const link = target.closest('a');
    const url = link?.getAttribute('href');
    const path = url?.startsWith('/') && !url.startsWith('//') ? url.split(/[?#]/)[0] : undefined;
    this.selection.set({ title, text, type: target.getAttribute('role') || target.tagName.toLowerCase(), path });
    this.selecting.set(false);
    this.document.documentElement.classList.remove('secretary-picking');
    this.draw();
    this.picked?.();
  }

  private draw(): void {
    if (!this.ring) return;
    if (!this.target?.isConnected) { this.ring.style.display = 'none'; return; }
    const r = this.target.getBoundingClientRect();
    Object.assign(this.ring.style, { display: 'block', left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
  }

  clear(): void {
    this.document.documentElement.classList.remove('secretary-picking');
    this.events?.abort();
    this.ring?.remove();
    this.ring = undefined;
    this.target = undefined;
    this.picked = undefined;
    this.selecting.set(false);
    this.selection.set(null);
  }
}
