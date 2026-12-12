import { afterNextRender, Component, DestroyRef, ElementRef, inject, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';

@Component({
  selector: 'app-about-page',
  imports: [RouterLink],
  templateUrl: './about.page.html',
  styleUrl: './about.page.scss',
})
export class AboutPage {
  private readonly translate = inject(TranslateService);

  private readonly timeline = viewChild.required<ElementRef<HTMLOListElement>>('timeline');
  private readonly destroyRef = inject(DestroyRef);
  protected readonly journeyProgress = signal(0);
  protected readonly currentStep = signal(-1);

  constructor() {
    afterNextRender(() => {
      const timeline = this.timeline().nativeElement;
      const steps = Array.from(timeline.children);
      let frame = 0;

      const update = () => {
        frame = 0;
        const start = steps[0].getBoundingClientRect().top + 18;
        const end = steps[steps.length - 1].getBoundingClientRect().top + 18;
        timeline.style.setProperty('--journey-track-height', (end - start) + 'px');
        const readingLine = window.innerHeight * 0.58;
        this.journeyProgress.set(Math.max(0, Math.min(1, (readingLine - start) / (end - start))));
        this.currentStep.set(
          steps.reduce((active, step, index) => step.getBoundingClientRect().top + 18 <= readingLine ? index : active, -1),
        );
      };
      const scheduleUpdate = () => {
        if (!frame) frame = requestAnimationFrame(update);
      };

      window.addEventListener('scroll', scheduleUpdate, { passive: true });
      window.addEventListener('resize', scheduleUpdate);
      const observer = new ResizeObserver(scheduleUpdate);
      observer.observe(document.body);
      update();

      this.destroyRef.onDestroy(() => {
        window.removeEventListener('scroll', scheduleUpdate);
        window.removeEventListener('resize', scheduleUpdate);
        observer.disconnect();
        cancelAnimationFrame(frame);
      });
    });
  }

  protected t(en: string, ar: string): string {
    return this.translate.getCurrentLang()?.startsWith('ar') ? ar : en;
  }

  protected readonly roles = [
    { no: '01', en: 'Customers', ar: 'العملاء', textEn: 'Bring every part of an occasion into one considered plan.', textAr: 'اجمع كل تفاصيل الفعالية في خطة واحدة مدروسة.', pointsEn: ['Discover', 'Compare', 'Book'], pointsAr: ['اكتشف', 'قارن', 'احجز'] },
    { no: '02', en: 'Equipment companies', ar: 'شركات المعدات', textEn: 'Turn available inventory into sales and flexible rentals.', textAr: 'حوّل المعدات المتاحة إلى مبيعات وتأجيرات مرنة.', pointsEn: ['List', 'Rent', 'Grow'], pointsAr: ['اعرض', 'أجّر', 'نمِّ'] },
    { no: '03', en: 'Service providers', ar: 'مزودو الخدمات', textEn: 'Showcase a craft clearly and manage every booking with confidence.', textAr: 'اعرض خبرتك بوضوح وأدر كل حجز بثقة.', pointsEn: ['Present', 'Schedule', 'Deliver'], pointsAr: ['اعرض', 'نظّم', 'نفّذ'] },
    { no: '04', en: 'Operations', ar: 'الإدارة', textEn: 'Keep a trusted marketplace moving through one connected overview.', textAr: 'حافظ على سوق موثوق من خلال نظرة تشغيلية مترابطة.', pointsEn: ['Review', 'Coordinate', 'Improve'], pointsAr: ['راجع', 'نسّق', 'طوّر'] },
  ] as const;

  protected readonly journey = [
    ['01', 'Imagine', 'تخيّل', 'Define the occasion, space and budget.', 'حدّد الفعالية والمساحة والميزانية.'],
    ['02', 'Discover', 'اكتشف', 'Explore equipment, venues and specialist services.', 'استكشف المعدات والقاعات والخدمات المتخصصة.'],
    ['03', 'Decide', 'قرّر', 'Compare details and choose what works for you.', 'قارن التفاصيل واختر ما يناسبك.'],
    ['04', 'Make it happen', 'نفّذ فعاليتك', 'Book, coordinate and bring the occasion to life.', 'احجز ونسّق وحوّل الفكرة إلى واقع.'],
  ] as const;

  protected readonly offerings = [
    ['Equipment', 'المعدات', '/products', '/images/sample-pa-speakers.png'],
    ['Venues', 'القاعات', '/venues', '/images/rattiva-courtyard.webp'],
    ['Services', 'الخدمات', '/services', '/images/sample-event-audio.png'],
    ['Catering', 'الضيافة', '/catering', '/images/occasions/setting.webp'],
    ['Packages', 'الباقات', '/packages', '/images/sample-equipment-case.png'],
  ] as const;

  protected readonly values = [
    ['One connected place', 'مكان واحد مترابط', 'Discovery, comparison and booking in a shared place.', 'اكتشاف ومقارنة وحجز في مساحة واحدة.'],
    ['Freedom to choose', 'حرية الاختيار', 'Buy, rent or book around what the occasion needs.', 'اشترِ أو استأجر أو احجز وفق ما تحتاجه الفعالية.'],
    ['Resources in motion', 'موارد تتحرك', 'Give excellent equipment and services more opportunities to work.', 'امنح المعدات والخدمات المميزة فرصاً أكثر للعمل.'],
  ] as const;
}
