import {
  afterNextRender,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';

@Component({
  selector: 'app-about-page',
  imports: [RouterLink, MatIconModule],
  templateUrl: './about.page.html',
  styleUrl: './about.page.scss',
})
export class AboutPage {
  private readonly translate = inject(TranslateService);
  protected t(en: string, ar: string) {
    return this.translate.currentLang()?.startsWith('ar') ? ar : en;
  }
  protected readonly scene = signal(0);
  protected readonly paused = signal(false);
  protected readonly inView = signal(false);
  private readonly hero = viewChild.required<ElementRef<HTMLElement>>('hero');

  constructor() {
    const destroy = inject(DestroyRef);
    afterNextRender(() => {
      const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
      const syncMotion = () => {
        if (motion.matches) this.paused.set(true);
      };
      syncMotion();
      let visible = false;
      const syncVisibility = () => this.inView.set(visible && !document.hidden);
      const observer = new IntersectionObserver(([entry]) => {
        visible = entry.isIntersecting;
        syncVisibility();
      });
      observer.observe(this.hero().nativeElement);
      motion.addEventListener('change', syncMotion);
      document.addEventListener('visibilitychange', syncVisibility);
      destroy.onDestroy(() => {
        observer.disconnect();
        document.removeEventListener('visibilitychange', syncVisibility);
        motion.removeEventListener('change', syncMotion);
      });
    });
    effect((cleanup) => {
      if (this.paused() || !this.inView()) return;
      const next = (this.scene() + 1) % this.scenes.length;
      const timer = window.setTimeout(() => this.scene.set(next), 6500);
      cleanup(() => window.clearTimeout(timer));
    });
  }
  protected readonly role = signal(0);
  protected readonly reveal = signal(43);
  protected readonly scenes = [
    ['courtyard', 'Courtyard reception', 'استقبال في الهواء الطلق'],
    ['live', 'Live production', 'عروض حيّة'],
    ['tables', 'Dinner service', 'ضيافة المناسبات'],
  ];
  protected readonly roles = [
    [
      'Customers',
      'العملاء',
      'Compare venues, check rental prices and follow your order through delivery.',
      'قارن القاعات وأسعار التأجير، وتابع طلبك حتى التسليم.',
      'visitors',
      'person',
    ],
    [
      'Equipment companies',
      'شركات المعدات',
      'List equipment for sale or rent and manage requests for each item.',
      'اعرض معداتك للبيع أو التأجير وتابع الطلبات على كل قطعة.',
      'equipment',
      'speaker',
    ],
    [
      'Service providers',
      'مزوّدو الخدمات',
      'Show customers your work and manage bookings for the services you offer.',
      'عرّف العملاء بأعمالك وأدر حجوزات الخدمات التي تقدّمها.',
      'florist',
      'room_service',
    ],
    [
      'Delivery companies',
      'شركات التوصيل',
      'Coordinate delivery, setup and collection with your drivers.',
      'نسّق مع السائقين مواعيد توصيل المعدات وتركيبها واسترجاعها.',
      'delivery',
      'local_shipping',
    ],
    [
      'Administrators',
      'إدارة المنصة',
      'Review company applications and monitor listings and orders.',
      'راجع طلبات انضمام الشركات وتابع العروض والطلبات.',
      'admin',
      'verified_user',
    ],
  ];
  protected readonly offerings = [
    ['Venues', 'القاعات', '/venues', 'rattiva-courtyard'],
    ['Equipment', 'المعدات', '/products', 'jordan/audio'],
    ['Services', 'الخدمات', '/services', 'showcase/florals'],
    ['Catering', 'الضيافة', '/catering', 'showcase/canapes'],
    ['Packages', 'الباقات', '/packages', 'showcase/cat-packages'],
  ];
  protected readonly journey = [
    [
      'Plan your event',
      'حدّد المناسبة',
      'Start with a date, guest count and budget.',
      'ابدأ بالتاريخ وعدد الضيوف والميزانية.',
    ],
    [
      'Explore venues',
      'استكشف الأماكن',
      'Browse local venues, services and equipment.',
      'تصفّح القاعات والخدمات والمعدات المحلية.',
    ],
    [
      'Compare options',
      'قارن الخيارات',
      'Check prices and decide what to buy or rent.',
      'قارن الأسعار واختر ما تشتريه أو تستأجره.',
    ],
    [
      'Book and track',
      'احجز وتابع',
      'Send your requests and track each booking.',
      'أرسل طلباتك وتابع حالة كل حجز.',
    ],
  ];
}
