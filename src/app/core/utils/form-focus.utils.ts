/**
 * أول عنصر فيه خطأ في الصفحة بترتيب ظهوره: حقل غير صالح، أو حاوية حقل Material غير صالحة،
 * أو رسالة خطأ على مستوى النموذج (مثل «سعر البيع مطلوب»).
 */
const INVALID_SELECTOR = [
  'input.ng-invalid',
  'textarea.ng-invalid',
  'select.ng-invalid',
  'mat-select.ng-invalid',
  '.mat-form-field-invalid',
  'mat-error',
  'p.error',
].join(',');

/** أول عنصر خطأ داخل root، أو null. */
export function firstInvalidElement(root: ParentNode): HTMLElement | null {
  return root.querySelector<HTMLElement>(INVALID_SELECTOR);
}

/**
 * ينزّل الصفحة إلى أول حقل فيه خطأ ويضع عليه التركيز، فلا يفوت المستخدم حقل تحت الشاشة.
 * يُنادى بعد markAllAsTouched؛ ينتظر رسم رسائل الخطأ قبل البحث.
 */
export function scrollToFirstInvalid(root: ParentNode = document): void {
  setTimeout(() => {
    requestAnimationFrame(() => {
      const el = firstInvalidElement(root);
      if (!el) return;
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
      const target = el.matches('input,textarea,select,mat-select')
        ? el
        : el.querySelector<HTMLElement>('input,textarea,select,mat-select');
      target?.focus({ preventScroll: true });
    });
  }, 0);
}
