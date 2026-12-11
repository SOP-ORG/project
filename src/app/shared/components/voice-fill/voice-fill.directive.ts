import { contentChildren, DestroyRef, Directive, ElementRef, inject } from '@angular/core';
import { NgControl } from '@angular/forms';
import { MatSelect } from '@angular/material/select';
import { VoiceFieldSpec } from '../../../core/utils/voice-fill.utils';
import { VoiceFillService } from './voice-fill.service';

/** حقل اكتُشف في النموذج: وصفه للنموذج، وطريقة وضع القيمة فيه كأن المستخدم كتبها. */
export interface VoiceField {
  spec: VoiceFieldSpec;
  apply(value: string | number | boolean): void;
}

const TEXT_TYPES = new Set(['text', 'search', 'email', 'tel', 'url', '']);

function clean(s: string | null | undefined): string {
  return (s ?? '').replace(/[*\s]+/g, ' ').trim().slice(0, 80);
}

function isPrimitive(v: unknown): v is string | number | boolean {
  return typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean';
}

/** يومض إطار الحقل بعد تعبئته ليرى المستخدم ما تغيّر. */
function flash(el: HTMLElement): void {
  const target = (el.closest('mat-form-field') as HTMLElement | null) ?? el;
  if (typeof target.animate !== 'function') return;
  if (matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  target.animate(
    [
      { boxShadow: '0 0 0 0 transparent', borderRadius: '8px' },
      { boxShadow: '0 0 0 3px var(--primary, #7c2d4a)', borderRadius: '8px' },
      { boxShadow: '0 0 0 0 transparent', borderRadius: '8px' },
    ],
    { duration: 1400, easing: 'ease-out' },
  );
}

/** يضع القيمة في عنصر أصلي ويطلق الحدث الذي يستمع له ngModel. */
function setNative(el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string): void {
  el.value = value;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

/**
 * يُوضع على حاوية نموذج أداة ذكاء اصطناعي. يكتشف كل حقول ngModel بداخلها (نص، رقم، تاريخ،
 * قائمة، مربع اختيار) مع تسمياتها، فيملؤها زر <app-voice-fill> مما قاله المستخدم.
 * القيم تمرّ عبر الحقل نفسه (حدث input أو اختيار الخيار)، فتعمل كل ربطات الصفحة كما هي.
 */
@Directive({ selector: '[appVoiceFill]', exportAs: 'voiceFill' })
export class VoiceFillDirective {
  private readonly models = contentChildren(NgControl, { descendants: true });
  private readonly elements = contentChildren(NgControl, { descendants: true, read: ElementRef });

  constructor() {
    const registry = inject(VoiceFillService);
    registry.register(this);
    inject(DestroyRef).onDestroy(() => registry.unregister(this));
  }

  /** الحقول الظاهرة القابلة للتعبئة الآن. */
  collect(): VoiceField[] {
    const models = this.models();
    const els = this.elements();
    const fields: VoiceField[] = [];
    models.forEach((m, i) => {
      const el = els[i]?.nativeElement as HTMLElement | undefined;
      if (!el || m.disabled || !el.getClientRects().length) return;
      const field = this.describe(m, el);
      if (field) fields.push(field);
    });
    return fields;
  }

  private describe(m: NgControl, el: HTMLElement): VoiceField | null {
    const label = this.labelOf(m, el);
    const accessor = m.valueAccessor;

    if (accessor instanceof MatSelect) {
      if (accessor.multiple) return null;
      const options = accessor.options.toArray().filter((o) => !o.disabled);
      const values = options.map((o, j) => (isPrimitive(o.value) ? String(o.value) : `option${j}`));
      const current = options.find((o) => o.selected)?.viewValue;
      return {
        spec: {
          kind: 'select',
          label,
          current,
          options: options.map((o, j) => ({ value: values[j], label: clean(o.viewValue) })),
        },
        apply: (v) => {
          const j = values.indexOf(String(v));
          if (j >= 0) {
            options[j].select();
            flash(el);
          }
        },
      };
    }

    if (el instanceof HTMLSelectElement) {
      if (el.multiple) return null;
      const options = Array.from(el.options).filter((o) => !o.disabled);
      return {
        spec: {
          kind: 'select',
          label,
          current: el.selectedOptions[0]?.text,
          options: options.map((o) => ({ value: o.value, label: clean(o.text) })),
        },
        apply: (v) => {
          setNative(el, String(v));
          flash(el);
        },
      };
    }

    if (el instanceof HTMLTextAreaElement) {
      return {
        spec: {
          kind: 'textarea',
          label,
          current: clean(el.value),
          maxLength: el.maxLength > 0 ? el.maxLength : null,
        },
        apply: (v) => {
          setNative(el, String(v));
          flash(el);
        },
      };
    }

    if (el instanceof HTMLInputElement) {
      const type = el.type.toLowerCase();
      if (type === 'checkbox') {
        return {
          spec: { kind: 'boolean', label, current: String(el.checked) },
          apply: (v) => {
            if (typeof v !== 'boolean' || el.checked === v) return;
            el.checked = v;
            el.dispatchEvent(new Event('change', { bubbles: true }));
            flash(el);
          },
        };
      }
      const kind =
        type === 'number'
          ? 'number'
          : type === 'date'
            ? 'date'
            : type === 'time'
              ? 'time'
              : TEXT_TYPES.has(type)
                ? 'text'
                : null;
      if (!kind || el.readOnly) return null;
      const num = (s: string) => (s === '' || Number.isNaN(+s) ? null : +s);
      return {
        spec: {
          kind,
          label,
          current: clean(el.value),
          min: kind === 'number' ? num(el.min) : null,
          max: kind === 'number' ? num(el.max) : null,
          maxLength: el.maxLength > 0 ? el.maxLength : null,
        },
        apply: (v) => {
          setNative(el, String(v));
          flash(el);
        },
      };
    }
    return null;
  }

  private labelOf(m: NgControl, el: HTMLElement): string {
    const field = el.closest('mat-form-field');
    const byFor = el.id
      ? el.ownerDocument.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.textContent
      : null;
    return (
      clean(el.getAttribute('aria-label')) ||
      clean(field?.querySelector('mat-label')?.textContent) ||
      clean(byFor) ||
      clean(el.closest('label')?.childNodes[0]?.textContent) ||
      clean(el.closest('label')?.textContent) ||
      clean(el.getAttribute('placeholder')) ||
      clean(m.name == null ? '' : String(m.name)) ||
      'field'
    );
  }
}
