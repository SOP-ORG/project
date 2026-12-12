import { Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { Package } from '../../../core/models';
import { ImageFallbackDirective } from '../../directives/image-fallback.directive';
import { MoneyPipe } from '../../pipes/money.pipe';

const SHOWN_ITEMS = 4;

/**
 * بطاقة الباقة: تبرز ما يهم قرار الطلب (مناسبة لأي مناسبة، كم ضيفاً، ماذا تتضمن، السعر)
 * بتصميم ناعم يشبه تذكرة المناسبة: صورة، تفاصيل، ثم «قسيمة» بالسعر مفصولة بخط منقّط.
 */
@Component({
  selector: 'app-package-card',
  imports: [RouterLink, TranslatePipe, ImageFallbackDirective, MoneyPipe],
  templateUrl: './package-card.component.html',
  styleUrl: './package-card.component.scss',
})
export class PackageCardComponent {
  readonly pkg = input.required<Package>();
  readonly owner = input('');

  protected readonly shown = computed(() => this.pkg().items.slice(0, SHOWN_ITEMS));
  protected readonly more = computed(() => Math.max(0, this.pkg().items.length - SHOWN_ITEMS));
  protected readonly rent = computed(() => this.pkg().offerType === 'rent');
}
