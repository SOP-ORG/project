/** Public-source editorial directory, checked 2026-12-12. Not registered marketplace accounts. */
export type JordanKind = 'business' | 'product' | 'service' | 'venue' | 'catering';
export interface LocalText {
  ar: string;
  en: string;
}
export interface JordanEntry {
  id: string;
  kind: JordanKind;
  name: LocalText;
  description: LocalText;
  image: string;
  source: string;
  checkedAt: string;
  city: LocalText;
  tags: string[];
  illustrative: boolean;
  companyId?: string;
  offer?: 'sale' | 'rent';
  publishedPriceJod?: number;
  phone?: string;
  address?: string;
}
export const JORDAN_ENTRIES: readonly JordanEntry[] = [
  {
    id: 'sedra-flowers',
    kind: 'business',
    name: {
      ar: 'أزهار سيدرا',
      en: 'Sedra Flowers',
    },
    description: {
      ar: 'متجر زهور في شارع الجاردنز، يقدم باقات العرائس وتنسيق زهور المناسبات.',
      en: 'An Amman florist offering bridal bouquets and floral styling for celebrations.',
    },
    image: 'images/jordan/sedra-wedding.webp',
    source: 'https://sedraflowers.com/',
    checkedAt: '2026-12-12',
    city: {
      ar: 'عمّان',
      en: 'Amman',
    },
    tags: ['زهور', 'أعراس', 'Flowers', 'Weddings'],
    illustrative: false,
    phone: '+962796464212',
    address: 'Gardens Street · Al Tawfiq Complex 57',
  },
  {
    id: 'tritec-av',
    kind: 'business',
    name: {
      ar: 'ترايتك للصوتيات والمرئيات',
      en: 'TriTec AV',
    },
    description: {
      ar: 'حلول صوت وإضاءة وفيديو وهياكل للمسارح والفعاليات في عمّان.',
      en: 'Audio, lighting, video and rigging for events and stage productions.',
    },
    image: 'images/jordan/audio.webp',
    source: 'https://tritecav.com/about-us/',
    checkedAt: '2026-12-12',
    city: {
      ar: 'عمّان',
      en: 'Amman',
    },
    tags: ['معدات', 'إضاءة', 'صوت', 'AV', 'Rental'],
    illustrative: false,
    phone: '+962795526000',
    address: '188 Zahran Street · Abujaber Building',
  },
  {
    id: 'fairmont-amman',
    kind: 'business',
    name: {
      ar: 'فيرمونت عمّان',
      en: 'Fairmont Amman',
    },
    description: {
      ar: 'فندق في الدوار الخامس، يضم قاعات للأعراس والاجتماعات والمناسبات.',
      en: 'Hotel at the Fifth Circle with spaces for weddings, meetings and celebrations.',
    },
    image: 'images/jordan/fairmont.webp',
    source: 'https://www.fairmont.com/en/hotels/amman/fairmont-amman.html',
    checkedAt: '2026-12-12',
    city: {
      ar: 'عمّان',
      en: 'Amman',
    },
    tags: ['قاعات', 'أعراس', 'Venues'],
    illustrative: false,
    phone: '+96265106000',
    address: '6 Beirut Street · Fifth Circle · Abdoun',
  },
  {
    id: 'extreme-productions',
    kind: 'business',
    name: {
      ar: 'إكستريم برودكشنز',
      en: 'Extreme Productions',
    },
    description: {
      ar: 'شركة إنتاج تقني بدأت في عمّان، تعمل في تجهيز الفعاليات وتأجير المعدات.',
      en: 'Technical event production and AV equipment rental, founded in Amman.',
    },
    image: 'images/jordan/extreme.webp',
    source: 'https://www.extreme-productions.com/company-profile/',
    checkedAt: '2026-12-12',
    city: {
      ar: 'عمّان',
      en: 'Amman',
    },
    tags: ['إنتاج', 'مسرح', 'صوت', 'Production', 'AV'],
    illustrative: false,
    phone: '+96265530322',
  },
  {
    id: 'landmark-amman',
    kind: 'business',
    name: {
      ar: 'لاندمارك عمّان',
      en: 'Landmark Amman',
    },
    description: {
      ar: 'فندق في شارع الحسين بن علي، يقدم قاعات وفعاليات وتموينًا خارج الفندق.',
      en: 'Amman hotel offering event spaces and outside catering.',
    },
    image: 'images/showcase/banquet.webp',
    source: 'https://landmarkamman.com/outside-catering/',
    checkedAt: '2026-12-12',
    city: {
      ar: 'عمّان',
      en: 'Amman',
    },
    tags: ['ضيافة', 'قاعات', 'تموين', 'Catering'],
    illustrative: true,
    phone: '+96265607100',
    address: 'Al-Hussein Bin Ali Street · Amman',
  },
  {
    id: 'hyper-events',
    kind: 'business',
    name: {
      ar: 'هايبر إيفنتس',
      en: 'Hyper Events',
    },
    description: {
      ar: 'تنظيم أعراس ومناسبات في عمّان، مع تنسيق وديكور وزهور وتصوير.',
      en: 'Wedding and event planning in Amman, with décor, flowers and photography.',
    },
    image: 'images/showcase/wedding-courtyard.webp',
    source: 'https://hyper-events.com/',
    checkedAt: '2026-12-12',
    city: {
      ar: 'عمّان',
      en: 'Amman',
    },
    tags: ['تنظيم', 'زفاف', 'تصوير', 'Planning'],
    illustrative: true,
    phone: '+962795017661',
    address: 'Abdoun · Hamdan Center / Ayass Hotel',
  },
  {
    id: 'jordan-valley',
    kind: 'business',
    name: {
      ar: 'جوردان فالي للمؤتمرات',
      en: 'Jordan Valley',
    },
    description: {
      ar: 'تنظيم مؤتمرات ومعارض، مع التسجيل والإنتاج وخدمات الضيوف.',
      en: 'Conference and exhibition organization with registration, production and guest services.',
    },
    image: 'images/showcase/theatre.webp',
    source: 'https://jordan-valley.com/services',
    checkedAt: '2026-12-12',
    city: {
      ar: 'عمّان',
      en: 'Amman',
    },
    tags: ['مؤتمرات', 'معارض', 'تسجيل', 'Conferences'],
    illustrative: true,
    phone: '+96264618448',
  },
  {
    id: 'blushing-elegance-2',
    kind: 'product',
    name: {
      ar: 'باقة العروس — Blushing Elegance',
      en: 'Blushing Elegance bridal bouquet',
    },
    description: {
      ar: 'باقة عروس بدرجات وردية ناعمة.',
      en: 'A bridal bouquet in soft pink tones.',
    },
    image: 'images/jordan/blushing.webp',
    source: 'https://sedraflowers.com/product/blushing-elegance-2/',
    checkedAt: '2026-12-12',
    city: {
      ar: 'عمّان',
      en: 'Amman',
    },
    tags: ['زهور', 'باقة', 'عروس', 'Bouquet', 'Bridal'],
    illustrative: false,
    companyId: 'sedra-flowers',
    offer: 'sale',
    publishedPriceJod: 40,
  },
  {
    id: 'eternal-grace',
    kind: 'product',
    name: {
      ar: 'باقة العروس — Eternal Grace',
      en: 'Eternal Grace bridal bouquet',
    },
    description: {
      ar: 'باقة عروس من الورد الأبيض الصناعي.',
      en: 'A bridal bouquet of artificial white roses.',
    },
    image: 'images/jordan/eternal.webp',
    source: 'https://sedraflowers.com/product/eternal-grace/',
    checkedAt: '2026-12-12',
    city: {
      ar: 'عمّان',
      en: 'Amman',
    },
    tags: ['زهور', 'باقة', 'عروس', 'Bouquet', 'Bridal'],
    illustrative: false,
    companyId: 'sedra-flowers',
    offer: 'sale',
    publishedPriceJod: 35,
  },
  {
    id: 'bridal-roses',
    kind: 'product',
    name: {
      ar: 'باقة العروس — Bridal Roses',
      en: 'Bridal Roses bouquet',
    },
    description: {
      ar: 'باقة عروس من الورد الأبيض.',
      en: 'A white-rose bridal bouquet.',
    },
    image: 'images/jordan/bridal.webp',
    source: 'https://sedraflowers.com/product/bridal-roses/',
    checkedAt: '2026-12-12',
    city: {
      ar: 'عمّان',
      en: 'Amman',
    },
    tags: ['زهور', 'باقة', 'عروس', 'Bouquet', 'Bridal'],
    illustrative: false,
    companyId: 'sedra-flowers',
    offer: 'sale',
    publishedPriceJod: 35,
  },
  {
    id: 'dreamy-duets',
    kind: 'product',
    name: {
      ar: 'باقة العروس — Dreamy Duets',
      en: 'Dreamy Duets bridal bouquet',
    },
    description: {
      ar: 'باقة عروس من أزهار وردية طبيعية.',
      en: 'A natural pink bridal bouquet.',
    },
    image: 'images/jordan/dreamy.webp',
    source: 'https://sedraflowers.com/product/dreamy-duets/',
    checkedAt: '2026-12-12',
    city: {
      ar: 'عمّان',
      en: 'Amman',
    },
    tags: ['زهور', 'باقة', 'عروس', 'Bouquet', 'Bridal'],
    illustrative: false,
    companyId: 'sedra-flowers',
    offer: 'sale',
    publishedPriceJod: 35,
  },
  {
    id: 'pa-system-rental',
    kind: 'product',
    name: {
      ar: 'أنظمة صوت PA للمناسبات',
      en: 'PA sound systems',
    },
    description: {
      ar: 'أنظمة صوت للإيجار؛ التكوين والموديلات حسب احتياجات الفعالية.',
      en: 'Sound systems for hire; configuration and models depend on the event.',
    },
    image: 'images/jordan/audio.webp',
    source: 'https://tritecav.com/our_services/audio/',
    checkedAt: '2026-12-12',
    city: {
      ar: 'عمّان',
      en: 'Amman',
    },
    tags: ['معدات', 'تأجير', 'مؤتمر', 'Rental', 'AV'],
    illustrative: false,
    companyId: 'tritec-av',
    offer: 'rent',
  },
  {
    id: 'wireless-microphone-rental',
    kind: 'product',
    name: {
      ar: 'ميكروفونات لاسلكية للمؤتمرات',
      en: 'Wireless microphones',
    },
    description: {
      ar: 'ميكروفونات لاسلكية وميكروفونات لاقطة ضمن حلول تأجير الصوت.',
      en: 'Wireless and lapel microphones within the audio rental range.',
    },
    image: 'images/jordan/audio.webp',
    source: 'https://tritecav.com/our_services/audio/',
    checkedAt: '2026-12-12',
    city: {
      ar: 'عمّان',
      en: 'Amman',
    },
    tags: ['معدات', 'تأجير', 'مؤتمر', 'Rental', 'AV'],
    illustrative: false,
    companyId: 'tritec-av',
    offer: 'rent',
  },
  {
    id: 'led-screen-rental',
    kind: 'product',
    name: {
      ar: 'شاشات LED من Absen',
      en: 'Absen LED displays',
    },
    description: {
      ar: 'شاشات LED للإيجار بأشكال وأحجام متعددة؛ المواصفات حسب العرض.',
      en: 'LED screens for hire in different configurations, quoted for the event.',
    },
    image: 'images/jordan/video.webp',
    source: 'https://tritecav.com/our_services/video/',
    checkedAt: '2026-12-12',
    city: {
      ar: 'عمّان',
      en: 'Amman',
    },
    tags: ['معدات', 'تأجير', 'مؤتمر', 'Rental', 'AV'],
    illustrative: false,
    companyId: 'tritec-av',
    offer: 'rent',
  },
  {
    id: 'stage-lighting-rental',
    kind: 'product',
    name: {
      ar: 'معدات إضاءة للفعاليات',
      en: 'Event lighting equipment',
    },
    description: {
      ar: 'حلول تأجير إضاءة مع فريق للتصميم والتشغيل.',
      en: 'Lighting rental with design and operation support.',
    },
    image: 'images/jordan/lighting.webp',
    source: 'https://tritecav.com/our_services/lighting/',
    checkedAt: '2026-12-12',
    city: {
      ar: 'عمّان',
      en: 'Amman',
    },
    tags: ['معدات', 'تأجير', 'مؤتمر', 'Rental', 'AV'],
    illustrative: false,
    companyId: 'tritec-av',
    offer: 'rent',
  },
  {
    id: 'sedra-wedding-styling',
    kind: 'service',
    name: {
      ar: 'تنسيق زهور الأعراس',
      en: 'Wedding floral styling',
    },
    description: {
      ar: 'تنسيق زهور وديكور للمناسبات، من باقة العروس إلى تجهيز المكان.',
      en: 'Floral styling for celebrations, from the bridal bouquet to the venue.',
    },
    image: 'images/jordan/sedra-wedding.webp',
    source: 'https://sedraflowers.com/wedding-events/',
    checkedAt: '2026-12-12',
    city: {
      ar: 'عمّان',
      en: 'Amman',
    },
    tags: ['خدمات', 'فعاليات', 'Events', 'Wedding'],
    illustrative: false,
    companyId: 'sedra-flowers',
  },
  {
    id: 'hyper-wedding-planning',
    kind: 'service',
    name: {
      ar: 'تنظيم وتنسيق الأعراس',
      en: 'Wedding planning & coordination',
    },
    description: {
      ar: 'تخطيط وتنسيق وديكور للمناسبة مع فريق هايبر.',
      en: 'Planning, coordination and décor with the Hyper team.',
    },
    image: 'images/showcase/wedding-courtyard.webp',
    source: 'https://hyper-events.com/',
    checkedAt: '2026-12-12',
    city: {
      ar: 'عمّان',
      en: 'Amman',
    },
    tags: ['خدمات', 'فعاليات', 'Events', 'Wedding'],
    illustrative: true,
    companyId: 'hyper-events',
  },
  {
    id: 'hyper-photo-film',
    kind: 'service',
    name: {
      ar: 'تصوير فوتوغرافي وفيديو',
      en: 'Photography & wedding films',
    },
    description: {
      ar: 'تصوير فوتوغرافي وفيديو ضمن خدمات تنظيم المناسبات.',
      en: 'Photography and film within the event planning services.',
    },
    image: 'images/showcase/cat-services.webp',
    source: 'https://hyper-events.com/',
    checkedAt: '2026-12-12',
    city: {
      ar: 'عمّان',
      en: 'Amman',
    },
    tags: ['خدمات', 'فعاليات', 'Events', 'Photography'],
    illustrative: true,
    companyId: 'hyper-events',
  },
  {
    id: 'jv-conference-planning',
    kind: 'service',
    name: {
      ar: 'تنظيم المؤتمرات والمعارض',
      en: 'Conferences & exhibitions',
    },
    description: {
      ar: 'تنظيم مؤتمرات ومعارض مع تنسيق الإنتاج وخدمات المشاركين.',
      en: 'Conference and exhibition organization with production and delegate support.',
    },
    image: 'images/showcase/theatre.webp',
    source: 'https://jordan-valley.com/services',
    checkedAt: '2026-12-12',
    city: {
      ar: 'عمّان',
      en: 'Amman',
    },
    tags: ['خدمات', 'فعاليات', 'Events', 'Conferences'],
    illustrative: true,
    companyId: 'jordan-valley',
  },
  {
    id: 'jv-registration',
    kind: 'service',
    name: {
      ar: 'إدارة تسجيل المشاركين',
      en: 'Delegate registration',
    },
    description: {
      ar: 'خدمات تسجيل للمؤتمرات وحضور المشاركين عبر الإنترنت وفي الموقع.',
      en: 'Online and on-site event registration and attendance support.',
    },
    image: 'images/jordan/conference-registration.webp',
    source: 'https://jordan-valley.com/services',
    checkedAt: '2026-12-12',
    city: {
      ar: 'عمّان',
      en: 'Amman',
    },
    tags: ['خدمات', 'فعاليات', 'Events', 'Delegate'],
    illustrative: true,
    companyId: 'jordan-valley',
  },
  {
    id: 'extreme-event-production',
    kind: 'service',
    name: {
      ar: 'إنتاج تقني متكامل',
      en: 'Technical event production',
    },
    description: {
      ar: 'صوت وإضاءة وشاشات ومنصات للمؤتمرات والحفلات.',
      en: 'Audio, lighting, screens and staging for conferences and live events.',
    },
    image: 'images/jordan/extreme.webp',
    source: 'https://www.extreme-productions.com/company-profile/',
    checkedAt: '2026-12-12',
    city: {
      ar: 'عمّان',
      en: 'Amman',
    },
    tags: ['خدمات', 'فعاليات', 'Events', 'Technical'],
    illustrative: false,
    companyId: 'extreme-productions',
  },
  {
    id: 'tritec-rigging',
    kind: 'service',
    name: {
      ar: 'هياكل وتجهيز المسارح',
      en: 'Stage rigging & structures',
    },
    description: {
      ar: 'هياكل ألمنيوم وأنظمة رفع وتجهيز فني للمسرح.',
      en: 'Aluminium trusses, hoists and stage rigging systems.',
    },
    image: 'images/jordan/rigging.webp',
    source: 'https://tritecav.com/our_services/rigging-and-structures/',
    checkedAt: '2026-12-12',
    city: {
      ar: 'عمّان',
      en: 'Amman',
    },
    tags: ['خدمات', 'فعاليات', 'Events', 'Stage'],
    illustrative: false,
    companyId: 'tritec-av',
  },
  {
    id: 'fairmont-ballroom',
    kind: 'venue',
    name: {
      ar: 'قاعة فيرمونت للأعراس',
      en: 'Fairmont wedding ballroom',
    },
    description: {
      ar: 'قاعة أعراس بسقف مرتفع وإضاءة نهارية، مع خيارات لتنسيق الضيافة.',
      en: 'A high-ceiling, day-lit wedding ballroom with catering options.',
    },
    image: 'images/jordan/fairmont.webp',
    source: 'https://www.fairmont.com/en/hotels/amman/fairmont-amman/weddings.html',
    checkedAt: '2026-12-12',
    city: {
      ar: 'عمّان',
      en: 'Amman',
    },
    tags: ['قاعة', 'زفاف', 'عرس', 'Wedding', 'Ballroom'],
    illustrative: false,
    companyId: 'fairmont-amman',
  },
  {
    id: 'landmark-weddings',
    kind: 'venue',
    name: {
      ar: 'أعراس لاندمارك عمّان',
      en: 'Weddings at Landmark Amman',
    },
    description: {
      ar: 'مساحات وخدمات أعراس في فندق لاندمارك؛ التفاصيل تؤكد مع الفندق.',
      en: 'Wedding spaces and services at Landmark; details confirmed by the hotel.',
    },
    image: 'images/showcase/banquet.webp',
    source: 'https://landmarkamman.com/weddings/',
    checkedAt: '2026-12-12',
    city: {
      ar: 'عمّان',
      en: 'Amman',
    },
    tags: ['قاعة', 'أعراس', 'Wedding'],
    illustrative: true,
    companyId: 'landmark-amman',
  },
  {
    id: 'landmark-meetings',
    kind: 'venue',
    name: {
      ar: 'اجتماعات لاندمارك',
      en: 'Landmark meeting spaces',
    },
    description: {
      ar: 'مساحات لاجتماعات الأعمال والفعاليات في عمّان.',
      en: 'Spaces for business meetings and events in Amman.',
    },
    image: 'images/showcase/theatre.webp',
    source: 'https://landmarkamman.com/events-conferences/meetings/',
    checkedAt: '2026-12-12',
    city: {
      ar: 'عمّان',
      en: 'Amman',
    },
    tags: ['مؤتمر', 'اجتماع', 'Meeting', 'Conference'],
    illustrative: true,
    companyId: 'landmark-amman',
  },
  {
    id: 'landmark-outside-catering',
    kind: 'catering',
    name: {
      ar: 'تموين لاندمارك الخارجي',
      en: 'Landmark outside catering',
    },
    description: {
      ar: 'تموين للمناسبات الخاصة والأعراس وفعاليات الشركات خارج الفندق.',
      en: 'Outside catering for private celebrations, weddings and corporate events.',
    },
    image: 'images/showcase/banquet-service.webp',
    source: 'https://landmarkamman.com/outside-catering/',
    checkedAt: '2026-12-12',
    city: {
      ar: 'عمّان',
      en: 'Amman',
    },
    tags: ['تموين', 'ضيافة', 'طعام', 'Catering'],
    illustrative: true,
    companyId: 'landmark-amman',
  },
  {
    id: 'fairmont-wedding-menus',
    kind: 'catering',
    name: {
      ar: 'ضيافة أعراس فيرمونت',
      en: 'Fairmont wedding catering',
    },
    description: {
      ar: 'قوائم طعام للمناسبات ضمن تجربة الأعراس في فيرمونت عمّان.',
      en: 'Tailored menus within the Fairmont Amman wedding experience.',
    },
    image: 'images/jordan/fairmont.webp',
    source: 'https://www.fairmont.com/en/hotels/amman/fairmont-amman/weddings.html',
    checkedAt: '2026-12-12',
    city: {
      ar: 'عمّان',
      en: 'Amman',
    },
    tags: ['ضيافة', 'قائمة', 'عرس', 'Wedding', 'Catering'],
    illustrative: false,
    companyId: 'fairmont-amman',
  },
];
