import { JORDAN_ENTRIES } from '../../../core/data/jordan-catalog';
import { JordanCatalogComponent } from '../discover/jordan-catalog.component';
import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatIconModule } from '@angular/material/icon';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { catchError, forkJoin, of } from 'rxjs';
import {
  Category,
  Package,
  Product,
  Review,
  ServiceItem,
  ServiceType,
  User,
} from '../../../core/models';
import { silentContext } from '../../../core/http/http-context';
import { ReviewsApiService } from '../../../core/services/api';
import { isOutOfStock } from '../../../core/services/availability.service';
import { CatalogService } from '../../../core/services/catalog.service';
import { PackageService } from '../../../core/services/package.service';
import { StatsService } from '../../../core/services/stats.service';
import { rentDisplay } from '../../../core/utils/rent-price.utils';
import { SupplierScore } from '../../../core/utils/supplier-score.utils';
import { ItemCardPrice } from '../../../shared/components/item-card/item-card.component';
import { MarketCardComponent } from '../../../shared/components/market-card/market-card.component';
import { PackageCardComponent } from '../../../shared/components/package-card/package-card.component';
import { SupplierScoreComponent } from '../../../shared/components/supplier-score/supplier-score.component';
import { LanguageService } from '../../../core/services/language.service';
import { AI_TOOLS } from '../../ai/ai-hub.page';
import { priceUnitKey } from '../catalog/service-list.page';
import { ParallaxCarouselItem } from '../../../shared/components/parallax-carousel/parallax-carousel.component';
import { EnsembleHeroComponent } from './ensemble-hero/ensemble-hero.component';
import { SectionTransitionComponent } from './section-transition.component';
import { EquipmentProductCardComponent } from '../../../shared/components/equipment-product-card/equipment-product-card.component';
import {
  featuredReviews,
  featuredSuppliers,
  mostRequested,
  productsFor,
  topServices,
} from './home.utils';

/** تعليق في جدار الإعجابات. `demo` = نص توضيحي للعرض وليس رأي عميل حقيقي. */
interface WallComment {
  handle: string;
  text: string;
  link: unknown[] | null;
  demo: boolean;
}

/**
 * تعليقات تجريبية لتجربة الواجهة فقط (أسماء ونصوص مختلقة). لا تُحفظ ولا تُحتسب تقييماً،
 * وتظهر تحتها عبارة «تعليقات توضيحية». تُستبدل بآراء العملاء الحقيقية حين تتوفر.
 */
const DEMO_COMMENTS: Record<'ar' | 'en', { handle: string; text: string }[]> = {
  en: [
    { handle: 'lina.events', text: 'You know my taste exactly. Wow.' },
    { handle: 'omar_sets', text: 'Those chairs are gorgeous, perfect for a long dinner table.' },
    { handle: 'rasha.weddings', text: 'I love that I can rent everything I see. Brilliant.' },
    { handle: 'studio.nour', text: 'The colors work so well together. Chef’s kiss.' },
    { handle: 'hadi_h', text: 'Delivered on time and set up exactly like the photo.' },
    { handle: 'maya.plans', text: 'This is the setup I want for my sister’s engagement!' },
    { handle: 'tariq.cater', text: 'Such a warm, elegant look. High positive energy.' },
    { handle: 'dina_a', text: 'Finally one place for furniture, catering and venues.' },
    { handle: 'fadi.decor', text: 'Those lanterns are stunning at night.' },
    { handle: 'sara.k', text: 'This is my literal dream table.' },
    { handle: 'yazan_events', text: 'Insanely perfect in every inch.' },
    { handle: 'hala.m', text: 'Love this style. Saving it for my graduation party.' },
  ],
  ar: [
    { handle: 'lina.events', text: 'تعرفون ذوقي تماماً، رائع!' },
    { handle: 'omar_sets', text: 'الكراسي فخمة جداً ومناسبة لطاولة عشاء طويلة.' },
    { handle: 'rasha.weddings', text: 'أحب أنني أستطيع استئجار كل ما أراه. فكرة ممتازة.' },
    { handle: 'studio.nour', text: 'الألوان متناسقة بشكل مذهل.' },
    { handle: 'hadi_h', text: 'وصل في الموعد وتم التركيب مثل الصورة تماماً.' },
    { handle: 'maya.plans', text: 'هذا بالضبط ما أريده لخطوبة أختي!' },
    { handle: 'tariq.cater', text: 'إطلالة دافئة وأنيقة، طاقة إيجابية.' },
    { handle: 'dina_a', text: 'أخيراً مكان واحد للأثاث والضيافة والقاعات.' },
    { handle: 'fadi.decor', text: 'الفوانيس مذهلة في الليل.' },
    { handle: 'sara.k', text: 'هذه طاولة أحلامي حرفياً.' },
    { handle: 'yazan_events', text: 'كامل ومتقن في كل تفصيلة.' },
    { handle: 'hala.m', text: 'أحببت هذا الستايل، سأحفظه لحفل تخرجي.' },
  ],
};

/** بطاقة في معرض الرئيسية: صورة أجواء راقية تقود إلى قسم من الكتالوج. */
interface ShowcaseCard {
  id: string;
  src: string;
  link: string;
  tag: 'offer.sale' | 'offer.rent' | 'home.cat_catering' | 'home.cat_services' | 'home.cat_venues';
  ar: { title: string; sub: string };
  en: { title: string; sub: string };
}

/** صور من Unsplash (ترخيص Unsplash: استخدام حر بلا نسب). أضف بطاقات هنا وسيتبدّل المعرض بينها كلما زادت عن ثلاث. */
const SHOWCASE_CARDS: ShowcaseCard[] = [
  {
    id: 'table-styling',
    src: 'images/showcase/table-styling.webp',
    link: '/products',
    tag: 'offer.rent',
    en: { title: 'Candlelit table styling', sub: 'Linens, candles and tableware' },
    ar: { title: 'تنسيق طاولة على ضوء الشموع', sub: 'مفارش وشموع وأدوات مائدة' },
  },
  {
    id: 'banquet',
    src: 'images/showcase/banquet.webp',
    link: '/catering',
    tag: 'home.cat_catering',
    en: { title: 'Banquets, beautifully set', sub: 'Plated dinners and hospitality' },
    ar: { title: 'ولائم بتنسيق أنيق', sub: 'عشاء مقدَّم وضيافة' },
  },
  {
    id: 'florals',
    src: 'images/showcase/florals.webp',
    link: '/services',
    tag: 'home.cat_services',
    en: { title: 'Fresh floral touches', sub: 'Florists and event stylists' },
    ar: { title: 'لمسات زهور طازجة', sub: 'منسقو زهور وديكور' },
  },
  {
    id: 'colorful-setting',
    src: 'images/showcase/colorful-setting.webp',
    link: '/services',
    tag: 'home.cat_services',
    en: { title: 'Invitations and table design', sub: 'Stationery, styling and details' },
    ar: { title: 'دعوات وتصميم طاولات', sub: 'مطبوعات وتنسيق وتفاصيل' },
  },
  {
    id: 'long-table',
    src: 'images/showcase/long-table.webp',
    link: '/venues',
    tag: 'home.cat_venues',
    en: { title: 'Long tables, warm light', sub: 'Venues for shared dinners' },
    ar: { title: 'طاولات طويلة بضوء دافئ', sub: 'أماكن لعشاء جماعي' },
  },
  {
    id: 'golden-hour',
    src: 'images/showcase/golden-hour.webp',
    link: '/products',
    tag: 'offer.rent',
    en: { title: 'Golden-hour dinners', sub: 'Long tables and wooden chairs' },
    ar: { title: 'عشاء وقت الغروب', sub: 'طاولات طويلة وكراسي خشبية' },
  },
  {
    id: 'garden-ceremony',
    src: 'images/showcase/garden-ceremony.webp',
    link: '/venues',
    tag: 'home.cat_venues',
    en: { title: 'Garden ceremonies', sub: 'Open-air aisles and seating' },
    ar: { title: 'حفلات في الحديقة', sub: 'ممرات ومقاعد في الهواء الطلق' },
  },
  {
    id: 'mic',
    src: 'images/showcase/mic.webp',
    link: '/products',
    tag: 'offer.rent',
    en: { title: 'Sound that carries', sub: 'Microphones and speakers' },
    ar: { title: 'صوت واضح', sub: 'ميكروفونات ومكبرات' },
  },
  {
    id: 'canapes',
    src: 'images/showcase/canapes.webp',
    link: '/catering',
    tag: 'home.cat_catering',
    en: { title: 'Canap\u00e9s and sweets', sub: 'Trays for receptions' },
    ar: { title: 'كانابيه وحلويات', sub: 'صواني للاستقبال' },
  },
  {
    id: 'curtain',
    src: 'images/showcase/curtain.webp',
    link: '/venues',
    tag: 'home.cat_venues',
    en: { title: 'Grand stages', sub: 'Classic halls with curtains' },
    ar: { title: 'مسارح فخمة', sub: 'قاعات كلاسيكية بستائر' },
  },
  {
    id: 'tableware',
    src: 'images/showcase/tableware.webp',
    link: '/products',
    tag: 'offer.rent',
    en: { title: 'Tableware details', sub: 'Plates, glasses and cutlery' },
    ar: { title: 'تفاصيل أدوات المائدة', sub: 'صحون وكؤوس وأدوات' },
  },
  {
    id: 'concert-lights',
    src: 'images/showcase/concert-lights.webp',
    link: '/services',
    tag: 'home.cat_services',
    en: { title: 'Concert-grade lighting', sub: 'Beams, haze and color' },
    ar: { title: 'إضاءة بمستوى الحفلات', sub: 'أشعة ودخان وألوان' },
  },
  {
    id: 'plated-starters',
    src: 'images/showcase/plated-starters.webp',
    link: '/catering',
    tag: 'home.cat_catering',
    en: { title: 'Chef-plated starters', sub: 'Hospitality for any guest count' },
    ar: { title: 'مقبلات بتقديم الشيف', sub: 'ضيافة لأي عدد من الضيوف' },
  },
  {
    id: 'theatre',
    src: 'images/showcase/theatre.webp',
    link: '/venues',
    tag: 'home.cat_venues',
    en: { title: 'Theatres and halls', sub: 'Seating for hundreds' },
    ar: { title: 'مسارح وقاعات', sub: 'مقاعد لمئات الحضور' },
  },
  {
    id: 'lighting-rigs',
    src: 'images/showcase/lighting-rigs.webp',
    link: '/products',
    tag: 'offer.rent',
    en: { title: 'Stage lighting rigs', sub: 'Trusses and moving heads' },
    ar: { title: 'أنظمة إضاءة المسارح', sub: 'هياكل ورؤوس متحركة' },
  },
  {
    id: 'banquet-service',
    src: 'images/showcase/banquet-service.webp',
    link: '/catering',
    tag: 'home.cat_catering',
    en: { title: 'Banquet service', sub: 'Dozens of plates, one team' },
    ar: { title: 'خدمة الولائم', sub: 'عشرات الأطباق بفريق واحد' },
  },
  {
    id: 'red-carpet',
    src: 'images/showcase/red-carpet.webp',
    link: '/services',
    tag: 'home.cat_services',
    en: { title: 'Red-carpet entrances', sub: 'Stages, steps and drapes' },
    ar: { title: 'مداخل السجاد الأحمر', sub: 'منصات ودرج وستائر' },
  },
  {
    id: 'band-stage',
    src: 'images/showcase/band-stage.webp',
    link: '/services',
    tag: 'home.cat_services',
    en: { title: 'Live band setups', sub: 'Stage, mics and monitors' },
    ar: { title: 'تجهيزات الفرق الحية', sub: 'مسرح وميكروفونات ومراقبات' },
  },
];

interface TypeLink {
  key: string;
  icon: string;
  link: string;
}

const SERVICE_BASE: Record<ServiceType, string> = {
  venue: '/venues',
  service: '/services',
  catering: '/catering',
};

/** أدوات الذكاء الاصطناعي المعروضة في الرئيسية (كلها في /ai). */
const HOME_AI_TOOLS = ['designer', 'budget', 'visualSearch', 'analyzer'];

/**
 * الرئيسية: البحث، نظرة على المنصّة، التصنيفات، المنتجات للبيع والإيجار، الأكثر طلباً،
 * القاعات والخدمات والتموين، الباقات، الشركات المميزة، آراء العملاء، الذكاء الاصطناعي، والتواصل.
 * كل قسم يظهر حين تصل بياناته، ويختفي إن لم تكن له بيانات. [الدليل: الصفحة الرئيسية]
 */
@Component({
  selector: 'app-home-page',
  imports: [
    JordanCatalogComponent,
    MatButtonToggleModule,
    MatIconModule,
    RouterLink,
    TranslatePipe,
    EnsembleHeroComponent,
    SectionTransitionComponent,
  ],
  templateUrl: './home.page.html',
  styleUrl: './home.page.scss',
})
export class HomePage implements OnInit {
  private readonly catalog = inject(CatalogService);
  private readonly packageService = inject(PackageService);
  private readonly reviewsApi = inject(ReviewsApiService);
  private readonly stats = inject(StatsService);
  private readonly language = inject(LanguageService);
  protected readonly planningTeams = computed(() => {
    const lang = this.language.lang();
    const photos = new Map([
      ['hyper-wedding-planning', 'images/showcase/wedding-courtyard.webp'],
      ['jv-conference-planning', 'images/jordan/conference-registration.webp'],
      ['extreme-event-production', 'images/jordan/lighting.webp'],
    ]);
    return JORDAN_ENTRIES.filter((item) => photos.has(item.id)).map((item) => ({
      id: item.id,
      title: item.name[lang],
      description: item.description[lang],
      company: JORDAN_ENTRIES.find((company) => company.id === item.companyId)?.name[lang],
      image: photos.get(item.id),
    }));
  });
  private readonly router = inject(Router);

  protected readonly occasion = signal<'wedding' | 'conference' | 'graduation'>('wedding');
  protected readonly occasions = ['wedding', 'conference', 'graduation'] as const;
  protected readonly occasionImage = computed(
    () =>
      ({
        wedding: 'images/showcase/wedding-courtyard.webp',
        conference: 'images/jordan/conference-registration.webp',
        graduation: 'images/jordan/lighting.webp',
      })[this.occasion()],
  );
  protected readonly occasionLinks = computed(
    () =>
      ({
        wedding: [
          { key: 'venues', path: '/venues' },
          { key: 'flowers', path: '/services' },
          { key: 'catering', path: '/catering' },
        ],
        conference: [
          { key: 'venues', path: '/venues' },
          { key: 'equipment', path: '/products' },
          { key: 'catering', path: '/catering' },
        ],
        graduation: [
          { key: 'packages', path: '/packages' },
          { key: 'photography', path: '/services' },
          { key: 'catering', path: '/catering' },
        ],
      })[this.occasion()],
  );

  protected search(event: Event, value: string): void {
    event.preventDefault();
    const q = value.trim();
    void this.router.navigate(['/search'], { queryParams: q ? { q } : {} });
  }

  protected readonly types: TypeLink[] = [
    { key: 'products', icon: 'inventory_2', link: '/products' },
    { key: 'services', icon: 'business_center', link: '/services' },
    { key: 'venues', icon: 'apartment', link: '/venues' },
    { key: 'catering', icon: 'restaurant', link: '/catering' },
    { key: 'packages', icon: 'redeem', link: '/packages' },
  ];
  /** شرائح «ماذا تحتاج فعاليتك؟»: صورة أجواء لكل قسم. */
  protected readonly categoryItems: ParallaxCarouselItem[] = [
    { ...this.types[0], image: 'images/showcase/cat-equipment.webp' },
    { ...this.types[1], image: 'images/showcase/cat-services.webp' },
    { ...this.types[2], image: 'images/showcase/cat-venues.webp' },
    { ...this.types[3], image: 'images/showcase/cat-catering.webp' },
    { ...this.types[4], image: 'images/showcase/cat-packages.webp' },
  ].map((c) => ({
    id: c.key,
    image: c.image,
    icon: c.icon,
    link: c.link,
    titleKey: 'home.cat_' + c.key,
    textKey: 'home.cat_' + c.key + '_d',
  }));
  protected readonly aiTools = AI_TOOLS.filter((t) => HOME_AI_TOOLS.includes(t.key));
  protected readonly previewTool = signal(this.aiTools[0]);
  protected readonly toolPhotos: Record<string, string> = {
    designer: 'images/rattiva-courtyard.webp',
    budget: 'images/jordan/dj-reception.webp',
    visualSearch: 'images/jordan/bridal.webp',
    analyzer: 'images/jordan/audio.webp',
  };

  // ===== البيانات =====
  protected readonly products = signal<Product[] | null>(null);
  protected readonly productsFailed = signal(false);
  private readonly categories = signal<Category[]>([]);
  protected readonly owners = signal<Map<string, User>>(new Map());
  protected readonly services = signal<Record<ServiceType, ServiceItem[]> | null>(null);
  protected readonly packages = signal<Package[] | null>(null);
  private readonly reviews = signal<Review[]>([]);
  private readonly scores = signal<Map<string, SupplierScore> | null>(null);

  // ===== الأقسام =====
  protected readonly offer = signal<'sale' | 'rent'>('sale');
  protected readonly serviceType = signal<ServiceType>('venue');
  protected readonly serviceMoodImage = computed(
    () =>
      ({
        venue: 'images/showcase/cat-venues.webp',
        service: 'images/showcase/cat-services.webp',
        catering: 'images/showcase/cat-catering.webp',
      })[this.serviceType()],
  );

  protected readonly offerProducts = computed(() =>
    productsFor(this.products() ?? [], this.offer(), 4),
  );
  protected readonly popular = computed(() => mostRequested(this.products() ?? []));

  /** بطاقات المعرض بلغة الموقع. */
  private readonly showcasePool = computed(() =>
    SHOWCASE_CARDS.map((c) => ({ ...c, ...c[this.language.lang() === 'ar' ? 'ar' : 'en'] })),
  );
  private readonly steps = viewChild.required<ElementRef<HTMLElement>>('steps');
  private readonly gallery = viewChild.required<ElementRef<HTMLElement>>('gallery');
  private readonly galleryVisible = signal(false);
  private readonly gallerySize = signal(3);
  private readonly pageVisible = signal(false);
  private readonly destroy = inject(DestroyRef);
  protected readonly paused = signal(false);
  protected readonly galleryHovered = signal(false);
  protected readonly galleryFocused = signal(false);
  protected readonly showcasePage = signal(0);
  protected readonly showcasePages = computed(() =>
    Math.ceil(this.showcasePool().length / this.gallerySize()),
  );
  protected readonly showcase = computed(() => {
    const start = this.showcasePage() * this.gallerySize();
    return this.showcasePool().slice(start, start + this.gallerySize());
  });

  constructor() {
    afterNextRender(() => {
      if (typeof IntersectionObserver === 'undefined' || typeof matchMedia === 'undefined') return;
      const stepsObserver = new IntersectionObserver(
        ([entry]) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add('in-view');
          stepsObserver.disconnect();
        },
        { threshold: 0.2 },
      );
      stepsObserver.observe(this.steps().nativeElement);
      const compact = matchMedia('(max-width: 760px)');
      const reduced = matchMedia('(prefers-reduced-motion: reduce)');
      const resize = () => {
        const first = this.showcasePage() * this.gallerySize();
        this.gallerySize.set(compact.matches ? 1 : 3);
        this.showcasePage.set(Math.floor(first / this.gallerySize()));
      };
      const visibility = () => this.pageVisible.set(!document.hidden);
      const motion = () => {
        if (reduced.matches) this.paused.set(true);
      };
      resize();
      visibility();
      motion();
      const observer = new IntersectionObserver(
        ([entry]) => {
          this.galleryVisible.set(entry.intersectionRatio >= 0.25);
        },
        { threshold: 0.25 },
      );
      observer.observe(this.gallery().nativeElement);
      compact.addEventListener('change', resize);
      reduced.addEventListener('change', motion);
      document.addEventListener('visibilitychange', visibility);
      this.destroy.onDestroy(() => {
        stepsObserver.disconnect();
        observer.disconnect();
        compact.removeEventListener('change', resize);
        reduced.removeEventListener('change', motion);
        document.removeEventListener('visibilitychange', visibility);
      });
    });
    effect((cleanup) => {
      if (
        !this.galleryVisible() ||
        !this.pageVisible() ||
        this.paused() ||
        this.galleryHovered() ||
        this.galleryFocused() ||
        this.showcasePages() < 2
      )
        return;
      const next = this.showcasePage() + 1;
      const timer = window.setTimeout(() => this.goShowcase(next), 6000);
      cleanup(() => window.clearTimeout(timer));
    });
  }
  protected goShowcase(page: number): void {
    const count = this.showcasePages();
    this.showcasePage.set((page + count) % count);
  }
  protected toggleGallery(): void {
    this.paused.update((value) => !value);
  }
  /** آراء العملاء الحقيقية أولاً ثم التعليقات التوضيحية. */
  protected readonly wall = computed<WallComment[]>(() => {
    const real: WallComment[] = this.testimonials().map((t) => ({
      handle: t.name,
      text: t.review.comment ?? '',
      link: this.reviewLink(t.review),
      demo: false,
    }));
    const demo = DEMO_COMMENTS[this.language.lang() === 'ar' ? 'ar' : 'en'].map((d) => ({
      ...d,
      link: null,
      demo: true,
    }));
    return real.length ? real.slice(0, 3) : demo.slice(0, 3);
  });
  protected initial(handle: string): string {
    return (handle.trim()[0] ?? '?').toUpperCase();
  }
  protected readonly topOfType = computed(() =>
    topServices(this.services()?.[this.serviceType()] ?? []),
  );
  protected readonly featured = computed(() => {
    const scores = this.scores();
    return scores ? featuredSuppliers([...this.owners().values()], scores) : [];
  });
  protected readonly testimonials = computed(() => {
    const products = new Map((this.products() ?? []).map((p) => [p.id, p.name]));
    const services = new Map(
      Object.values(this.services() ?? {})
        .flat()
        .map((s) => [s.id, s.name]),
    );
    const packages = new Map((this.packages() ?? []).map((k) => [k.id, k.name]));
    const owners = this.owners();
    return featuredReviews(this.reviews(), (r) =>
      r.targetType === 'product'
        ? products.get(r.targetId)
        : r.targetType === 'service'
          ? services.get(r.targetId)
          : r.targetType === 'package'
            ? packages.get(r.targetId)
            : owners.get(r.targetId)?.business?.name,
    );
  });

  ngOnInit(): void {
    // كل قسم مستقل: فشل مصدر يُخفي قسمه فقط.
    this.catalog
      .products()
      .pipe(catchError(() => of(null)))
      .subscribe((c) => {
        this.productsFailed.set(c === null);
        this.products.set(c?.items ?? []);
        this.categories.set(c?.categories ?? []);
        if (!c) return;
        this.owners.set(c.owners);
        this.stats
          .supplierScores([...c.owners.keys()])
          .pipe(catchError(() => of(null)))
          .subscribe((m) => this.scores.set(m));
        this.packageService
          .active()
          .pipe(catchError(() => of([] as Package[])))
          .subscribe((list) => this.packages.set(list.filter((k) => c.owners.has(k.ownerId))));
      });

    const items = (type: ServiceType) =>
      this.catalog.services(type).pipe(catchError(() => of({ items: [] as ServiceItem[] })));
    forkJoin({ venue: items('venue'), service: items('service'), catering: items('catering') })
      .pipe(catchError(() => of(null)))
      .subscribe((r) =>
        this.services.set({
          venue: r?.venue.items ?? [],
          service: r?.service.items ?? [],
          catering: r?.catering.items ?? [],
        }),
      );

    this.reviewsApi
      .getAll(undefined, { context: silentContext() })
      .pipe(catchError(() => of([] as Review[])))
      .subscribe((list) => this.reviews.set(list));
  }

  // ===== عرض البطاقات =====
  protected readonly outOfStock = isOutOfStock;

  protected productPrices(p: Product): ItemCardPrice[] {
    const prices: ItemCardPrice[] = [];
    if (p.offerType !== 'rent' && p.salePrice) prices.push({ amount: p.salePrice });
    const rent = rentDisplay(p);
    if (rent) prices.push(rent);
    return prices;
  }

  protected servicePrices(s: ServiceItem): ItemCardPrice[] {
    return [{ amount: s.basePrice, unit: priceUnitKey(s) }];
  }

  protected serviceLink(s: ServiceItem): unknown[] {
    return [SERVICE_BASE[s.type], s.id];
  }

  protected ownerName(id: string): string {
    return this.owners().get(id)?.business?.name ?? '';
  }

  protected reviewLink(r: Review): unknown[] | null {
    if (r.targetType === 'product') return ['/products', r.targetId];
    if (r.targetType === 'package') return ['/packages', r.targetId];
    if (r.targetType === 'business') return ['/businesses', r.targetId];
    const s = Object.values(this.services() ?? {})
      .flat()
      .find((x) => x.id === r.targetId);
    return s ? this.serviceLink(s) : null;
  }
}
