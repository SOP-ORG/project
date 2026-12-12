import { AfterViewInit, Component, DestroyRef, ElementRef, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
@Component({selector:'app-about-page', imports:[RouterLink], templateUrl:'./about.page.html', styleUrl:'./about.page.scss'})
export class AboutPage implements AfterViewInit {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroy = inject(DestroyRef);
  protected readonly reveal = signal(55);
  ngAfterViewInit(): void {
    if (typeof window === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const root: HTMLElement = this.host.nativeElement;
    const update = () => { const el = root.querySelector<HTMLElement>(".assembly"); if (!el) return; const r = el.getBoundingClientRect(); const p = Math.max(0, Math.min(1, (window.innerHeight-r.top)/(window.innerHeight*.75))); el.style.setProperty("--progress", String(p)); };
    window.addEventListener("scroll", update, {passive:true}); window.addEventListener("resize", update); update();
    this.destroy.onDestroy(() => { window.removeEventListener("scroll",update); window.removeEventListener("resize",update); });
  }
  private readonly translate = inject(TranslateService);
  protected t(en:string, ar:string):string { return this.translate.getCurrentLang()?.startsWith('ar') ? ar : en; }
  protected readonly selected = signal(0);
  protected readonly role = signal(0);
  protected readonly roles = [
    ['Customers','العملاء','Compare, buy, rent and book in one place.','قارن واشترِ واستأجر واحجز من مكان واحد.'],
    ['Equipment companies','شركات المعدات','Put available equipment to work through sales and rentals.','استثمر المعدات المتاحة عبر البيع والتأجير.'],
    ['Service providers','مزودو الخدمات','Showcase services and manage bookings.','اعرض خدماتك وأدر الحجوزات.'],
    ['Administrators','الإدارة','Oversee accounts, listings and marketplace operations.','أدر الحسابات والعروض وعمليات المنصة.']
  ];
  protected readonly team = [
    { name: 'Haya Ahmad', role: 'Scrum Master', initials: 'HA', contribution: 'Shapes the rhythm of the product and team.' }, { name: 'Wessam Khraisat', role: 'Product Owner', initials: 'WK', contribution: 'Turns real event needs into a focused platform.' },
    { name: 'Osama Bani Hani', role: 'Quality Assurance', initials: 'OB', contribution: 'Protects the detail behind every experience.' }, { name: 'Amneh Al-Hazaimeh', role: 'Team Member', initials: 'AA', contribution: 'Builds thoughtful interactions across the product.' },
    { name: 'Yasmeen Talafha', role: 'Team Member', initials: 'YT', contribution: 'Connects ideas into a clearer customer journey.' }, { name: 'Lujain Okour', role: 'Team Member', initials: 'LO', contribution: 'Brings care and craft to every screen.' },
    { name: 'Mohammad Mustafa', role: 'Team Member', initials: 'MM', contribution: 'Makes the platform dependable behind the scenes.' },
  ] as const;
  protected readonly offerings = [
    ['Equipment','المعدات','/products','/images/sample-pa-speakers.png'],
    ['Venues','القاعات','/venues','/images/rattiva-courtyard.webp'],
    ['Services','الخدمات','/services','/images/sample-event-audio.png'],
    ['Catering','الضيافة','/catering','/images/occasions/setting.webp'],
    ['Packages','الباقات','/packages','/images/sample-equipment-case.png']
  ];
  protected readonly journey = [
    ['Imagine','تخيّل','Define the occasion, space and budget.','حدد نوع الفعالية والمساحة والميزانية.'],
    ['Discover','اكتشف','Explore equipment, venues and services.','استكشف المعدات والقاعات والخدمات.'],
    ['Choose','اختر','Compare options and decide whether to buy or rent.','قارن الخيارات واختر الشراء أو الاستئجار.'],
    ['Bring it together','جهّز فعاليتك','Book the services and equipment you need.','احجز الخدمات والمعدات التي تحتاجها.']
  ];
  protected readonly values = [
    ['One connected place','مكان واحد مترابط','Discover equipment and services without scattered searches.','اكتشف المعدات والخدمات دون بحث متفرق.'],
    ['Freedom to choose','حرية الاختيار','Compare alternatives and choose buying, renting or booking.','قارن البدائل واختر الشراء أو الاستئجار أو الحجز.'],
    ['Better use of resources','استثمار أفضل للموارد','Give available equipment more opportunities to be used.','امنح المعدات المتاحة فرصاً أكبر للاستخدام.'],
    ['Smarter decisions','قرارات أذكى','Use planning and recommendation tools to explore suitable options.','استخدم أدوات التخطيط والاقتراح لاستكشاف الخيارات المناسبة.']
  ];
}
