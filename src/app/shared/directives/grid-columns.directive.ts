import { afterNextRender, DestroyRef, Directive, ElementRef, inject, output } from '@angular/core';

/**
 * يقيس عدد أعمدة شبكة CSS ويُبلغ به عند تغيّره، حتى تعرض القوائم المقسّمة («عرض المزيد»)
 * صفوفاً كاملة فقط بدل صف أخير ناقص فيه فراغ بينما بقية العناصر مخفية.
 */
@Directive({ selector: '[appGridColumns]' })
export class GridColumnsDirective {
  readonly columns = output<number>({ alias: 'appGridColumns' });

  constructor() {
    const el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      let last = 0;
      const measure = () => {
        const n = getComputedStyle(el).gridTemplateColumns.split(' ').filter(Boolean).length;
        if (n > 0 && n !== last) this.columns.emit((last = n));
      };
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      measure();
      destroyRef.onDestroy(() => ro.disconnect());
    });
  }
}
