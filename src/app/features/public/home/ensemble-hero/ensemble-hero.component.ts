import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  NgZone,
  ViewEncapsulation,
} from '@angular/core';
import { Router } from '@angular/router';
import { LanguageService } from '../../../../core/services/language.service';
import { prefetchHero } from './experience/engine/assets';
import { mountExperience } from './experience/page';

/**
 * هيرو الصفحة الرئيسية: مشهد ثلاثي الأبعاد (Three.js + GSAP) تُبنى فيه المناسبة قطعةً قطعة،
 * وكل فصل يقابل تصنيفاً في السوق. المنطق في ./experience، وهذا المكوّن يربطه بلغة الموقع والراوتر.
 * الأنماط بلا تغليف (ViewEncapsulation.None) لكنها كلها مسبوقة بـ app-ensemble-hero.
 */
@Component({
  selector: 'app-ensemble-hero',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  templateUrl: './ensemble-hero.component.html',
  styleUrl: './ensemble-hero.scss',
})
export class EnsembleHeroComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly router = inject(Router);
  private readonly zone = inject(NgZone);
  private readonly language = inject(LanguageService);
  private experience: { setLanguage(lang: string): void; dispose(): void } | null = null;

  constructor() {
    // ابدأ تنزيل أول مشهد فوراً (الموديلات + الإضاءة) بدل انتظار أول رسم للصفحة
    prefetchHero('sunset', '/ensemble/');
    afterNextRender(() => {
      // الرسم والتمرير يعملان بإطارات متواصلة، فلا نُدخلهما في دورة كشف التغييرات.
      this.zone.runOutsideAngular(() => {
        this.experience = mountExperience(this.host, {
          lang: this.language.lang(),
          assetBase: '/ensemble/',
          go: (target: string) => this.zone.run(() => void this.router.navigateByUrl(target)),
        });
      });
    });
    effect(() => {
      const lang = this.language.lang(); // يُقرأ أولاً حتى يُسجَّل الاعتماد حتى قبل تركيب المشهد
      this.experience?.setLanguage(lang);
    });
    inject(DestroyRef).onDestroy(() => {
      this.experience?.dispose();
      this.experience = null;
    });
  }
}
