import { Directive, ElementRef, HostListener, inject, input } from '@angular/core';

/** يضع صورة بديلة عندما يفشل تحميل الصورة: <img [src]="url" appImageFallback>. */
@Directive({ selector: 'img[appImageFallback]' })
export class ImageFallbackDirective {
  private readonly el = inject<ElementRef<HTMLImageElement>>(ElementRef);
  readonly appImageFallback = input<string>('');

  @HostListener('error')
  onError(): void {
    const fallback = this.appImageFallback() || 'images/placeholder.svg';
    // نمنع حلقة لا نهائية إذا فشلت الصورة البديلة نفسها.
    if (!this.el.nativeElement.src.endsWith(fallback)) {
      this.el.nativeElement.src = fallback;
    }
  }
}
