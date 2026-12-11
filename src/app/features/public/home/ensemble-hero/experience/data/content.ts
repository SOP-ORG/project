// @ts-nocheck
/* eslint-disable */
// Content model. Two separate axes:
//  CATEGORIES — what customers can obtain (marketplace), each a chapter of the story.
//  EVENTS     — what customers can organise; each restyles every category.
// Add an event by adding an entry here and (optionally) a tableware preset in kits.js.

export const CATEGORIES = [
  { id: 'delivery', href: '/services', en: { name: 'Delivery & Setup', items: 'Road cases, crews, install and strike on the day' }, ar: { name: 'التوصيل والتجهيز', items: 'صناديق النقل، فرق التركيب، والتجهيز والفك يوم الحدث' } },
  { id: 'furniture', href: '/products', en: { name: 'Furniture & Equipment', items: 'Tables, chairs, lounges, linens, rentals or purchase' }, ar: { name: 'الأثاث والمعدات', items: 'طاولات، كراسي، جلسات، ومفارش للإيجار أو الشراء' } },
  { id: 'decoration', href: '/products', en: { name: 'Decoration & Styling', items: 'Florals, candles, linens, stationery, themed décor' }, ar: { name: 'الديكور والتنسيق', items: 'زهور، شموع، مفارش، مطبوعات، وديكورات حسب الطابع' } },
  { id: 'catering', href: '/catering', en: { name: 'Food & Catering', items: 'Plated dinners, cakes, coffee breaks, buffets, tableware' }, ar: { name: 'الطعام والضيافة', items: 'عشاء مقدّم، كيك، استراحات قهوة، بوفيهات، وأدوات المائدة' } },
  { id: 'stage', href: '/services', en: { name: 'Stages & Exhibitions', items: 'Stage decks, dance floors, booths, display stands' }, ar: { name: 'المسارح والمعارض', items: 'منصات مسرح، حلبات رقص، أجنحة، ومنصات عرض' } },
  { id: 'sound', href: '/services', en: { name: 'Sound & Lighting', items: 'Line arrays, microphones, moving heads, truss, ambient light' }, ar: { name: 'الصوت والإضاءة', items: 'أنظمة صوت، ميكروفونات، إضاءة متحركة، هياكل، وإضاءة محيطة' } },
  { id: 'screens', href: '/services', en: { name: 'Screens & Displays', items: 'LED walls, projection, confidence monitors, signage' }, ar: { name: 'الشاشات والعرض', items: 'جدران LED، عرض ضوئي، شاشات مساندة، ولافتات' } },
  { id: 'photo', href: '/services', en: { name: 'Photography & Media', items: 'Photographers, videographers, live streaming, lighting kits' }, ar: { name: 'التصوير والإعلام', items: 'مصورون، صناع فيديو، بث مباشر، ومعدات إضاءة' } },
  { id: 'venue', href: '/venues', en: { name: 'Venues & Spaces', items: 'Ballrooms, halls, gardens, rooftops, studios' }, ar: { name: 'القاعات والمساحات', items: 'قاعات احتفالات، صالات، حدائق، أسطح، واستوديوهات' } },
  { id: 'planning', href: '/ai', en: { name: 'Event Planning', items: 'Floor plans, timelines, budgets and the AI planner' }, ar: { name: 'تخطيط الفعاليات', items: 'مخططات القاعة، الجداول الزمنية، الميزانيات، والمخطط الذكي' } },
];

// layout: seating style used by the venue chapter and the planner
export const EVENTS = [
  {
    id: 'wedding', en: { name: 'Wedding', line: 'Celebrate beautifully.' }, ar: { name: 'زفاف', line: 'احتفلوا بجمال.' },
    table: { a: 0.95, b: 0.95, n: 2 }, seats: 8, sidesOnly: false, layout: 'rounds', perTable: 8,
    cloth: { kind: 'linen', color: '#f4f1ea', drop: 0.74 }, chair: { type: 'chiavari', frame: 'gold', cushion: '#f5f4f5' },
    ware: 'wedding', centre: { type: 'roses', palette: ['#f2dfe0', '#e7c6cc', '#fbf7f4', '#cfa3ad', '#f6efe9'], hyd: '#f4eff3' }, candles: 'votive', napkin: '#f5f4f5',
    floor: 'herringbone', walls: '#efe9e4', env: 'studio', envI: 0.9, exposure: 1.0, key: '#fff0dc', keyI: 80, gobo: 'window', candle: 0.99, bg: '#1a1416',
    stage: 'dance', light: ['#ffd6b0', '#f2c7d0'], screen: { title: 'Lina & Omar', sub: 'Twelve June · The Garden Ballroom' }, lounge: true,
  },
  {
    id: 'conference', en: { name: 'Conference', line: 'Meet with purpose.' }, ar: { name: 'مؤتمر', line: 'اجتماعات بهدف.' },
    table: { a: 1.9, b: 0.62, n: 10 }, seats: 10, sidesOnly: true, layout: 'classroom', perTable: 10,
    cloth: { kind: 'felt', color: '#3c3843', drop: 0.7 }, chair: { type: 'conference', cushion: '#4a4552' },
    ware: 'conference', centre: { type: 'plant' }, candles: null, napkin: null,
    floor: 'carpet', walls: '#d9dbe0', env: 'studio', envI: 1.0, exposure: 1.05, key: '#f4f6ff', keyI: 75, gobo: 'window', candle: 0.0, bg: '#15161a',
    stage: 'keynote', light: ['#e9eefc', '#C5C9CE'], screen: { title: 'Future of Work Summit', sub: 'Main stage · 09:30 Opening keynote' }, booths: true,
  },
  {
    id: 'birthday', en: { name: 'Birthday', line: 'Make the moment.' }, ar: { name: 'عيد ميلاد', line: 'اصنعوا اللحظة.' },
    table: { a: 0.9, b: 0.9, n: 2 }, seats: 8, sidesOnly: false, layout: 'rounds', perTable: 8,
    cloth: { kind: 'linen', color: '#EEE7EC', drop: 0.5 }, chair: { type: 'chiavari', frame: 'silver', cushion: '#EEE7EC' },
    ware: 'birthday', centre: { type: 'cake' }, candles: null, napkin: '#C5C9CE', confetti: true, balloons: ['#4C2030', '#EEE7EC', '#C5C9CE', '#d9b77a'],
    floor: 'herringbone', walls: '#f2ebee', env: 'studio', envI: 1.0, exposure: 1.05, key: '#fff4e6', keyI: 85, gobo: 'window', candle: 0.63, bg: '#1b1518',
    stage: 'dance', light: ['#f6b6c8', '#d9b77a'], screen: { title: 'Happy 30th, Sara', sub: 'Saturday night · Dress up' },
  },
  {
    id: 'gala', en: { name: 'Gala dinner', line: 'Set the stage for the evening.' }, ar: { name: 'عشاء رسمي', line: 'هيّئوا المسرح للأمسية.' },
    table: { a: 2.1, b: 0.62, n: 9 }, seats: 12, sidesOnly: true, layout: 'banquet', perTable: 12,
    cloth: { kind: 'velvet', color: '#4C2030', drop: 0.74 }, chair: { type: 'tufted' },
    ware: 'gala', centre: { type: 'candelabra', palette: ['#4C2030', '#6e2a40', '#f2dfe0', '#3B1724', '#ffffff'], hyd: '#e9dfe5' }, candles: 'taper', napkin: '#C5C9CE',
    floor: 'marble-dark', walls: '#2a2026', env: 'sunset', envI: 0.6, exposure: 1.0, key: '#ffd9b0', keyI: 85, gobo: 'window', candle: 1.44, bg: '#0e0a0c',
    stage: 'keynote', light: ['#ffb070', '#4C2030'], screen: { title: 'The Annual Gala', sub: 'An evening in support of the arts' }, lounge: true,
  },
  {
    id: 'outdoor', en: { name: 'Garden gathering', line: 'Gather under open sky.' }, ar: { name: 'تجمّع في الحديقة', line: 'اجتمعوا تحت السماء.' },
    table: { a: 1.75, b: 0.55, n: 8 }, seats: 10, sidesOnly: true, layout: 'family', perTable: 10,
    cloth: { kind: 'none', color: '#e9e2d6', drop: 0 }, chair: { type: 'crossback' }, tableWood: '#8a6440',
    ware: 'garden', centre: { type: 'garland' }, candles: 'lantern', napkin: '#d8d2c4',
    floor: 'lawn', walls: null, env: 'garden', envI: 1.0, exposure: 1.0, key: '#ffe7c2', keyI: 95, gobo: 'leaves', candle: 0.54, bg: '#1d2018',
    stage: 'acoustic', light: ['#ffd9a0', '#ffe6c0'], screen: { title: 'Summer Long Table', sub: 'Sunset supper · Olive grove' }, stringLights: true,
  },
  {
    id: 'concert', en: { name: 'Concert', line: 'Turn it up.' }, ar: { name: 'حفل موسيقي', line: 'ارفعوا الصوت.' },
    table: { a: 0.5, b: 0.5, n: 2 }, seats: 0, sidesOnly: false, layout: 'cocktail', perTable: 6,
    cloth: { kind: 'velvet', color: '#1d1a20', drop: 0.74 }, chair: null,
    ware: 'concert', centre: { type: 'none' }, candles: null, napkin: null,
    floor: 'concrete', walls: '#141216', env: 'night', envI: 0.7, exposure: 1.05, key: '#e4d8ff', keyI: 85, gobo: 'none', candle: 0.0, bg: '#08070a',
    stage: 'band', light: ['#ff3d7f', '#6b5bff'], screen: { title: 'LIVE', sub: 'Doors 20:00 · Main hall' }, beamsAlways: true,
  },
  {
    id: 'exhibition', en: { name: 'Exhibition', line: 'Bring ideas to the floor.' }, ar: { name: 'معرض', line: 'اعرضوا أفكاركم.' },
    table: { a: 1.25, b: 0.42, n: 12 }, seats: 3, sidesOnly: true, layout: 'booths', perTable: 0,
    cloth: { kind: 'felt', color: '#4C2030', drop: 0.75 }, chair: { type: 'conference', cushion: '#C5C9CE' },
    ware: 'exhibition', centre: { type: 'none' }, candles: null, napkin: null,
    floor: 'carpet-light', walls: '#e4e5e9', env: 'studio', envI: 1.0, exposure: 1.05, key: '#f6f8ff', keyI: 80, gobo: 'window', candle: 0.0, bg: '#16171b',
    stage: 'keynote', light: ['#ffffff', '#C5C9CE'], screen: { title: 'Design Week Expo', sub: 'Hall B · 120 exhibitors' }, booths: true, boothsMany: true,
  },
  {
    id: 'graduation', en: { name: 'Graduation', line: 'Honour the milestone.' }, ar: { name: 'تخرّج', line: 'احتفوا بالإنجاز.' },
    table: { a: 0.95, b: 0.95, n: 2 }, seats: 8, sidesOnly: false, layout: 'rounds', perTable: 8,
    cloth: { kind: 'linen', color: '#f5f4f5', drop: 0.74 }, chair: { type: 'chiavari', frame: 'silver', cushion: '#4C2030' },
    ware: 'graduation', centre: { type: 'roses', palette: ['#ffffff', '#f4ecec', '#4C2030', '#e9e4e6'], hyd: '#f5f4f5' }, candles: 'pillar', napkin: '#4C2030',
    floor: 'herringbone', walls: '#ece6e2', env: 'studio', envI: 0.95, exposure: 1.0, key: '#fff3e2', keyI: 80, gobo: 'window', candle: 0.72, bg: '#171315',
    stage: 'keynote', light: ['#ffe3b8', '#C5C9CE'], screen: { title: 'Class of 2027', sub: 'Commencement dinner' },
  },
];

// selector order: formal and professional occasions first, celebrations after
const EVENT_ORDER = ['gala', 'conference', 'wedding', 'birthday', 'exhibition', 'concert', 'outdoor', 'graduation'];
EVENTS.sort((a, b) => EVENT_ORDER.indexOf(a.id) - EVENT_ORDER.indexOf(b.id));

export const UI = {
  en: {
    dir: 'ltr', nav: ['Occasions', 'Marketplace', 'Venues', 'AI planner'], signIn: 'Sign in', lang: 'العربية',
    eyebrow: 'Event marketplace', h1: 'Everything your occasion needs.', bookAll: 'you can book all of this', prev: 'Previous', next: 'Next', stops: 'Categories',
    lede: 'Furniture, catering and venues, all in one place.',
    cta: 'Plan an occasion', cta2: 'Explore marketplace', skip: 'Skip to marketplace', play: 'Watch it come together', pause: 'Pause',
    occasion: 'Occasion', scroll: 'Scroll to build the event', browse: 'Browse', from: 'Shown for', sourced: 'Sourced on Ensemble',
    plannerTitle: 'Sketch a plan', plannerNote: 'A preset arrangement that shows how the AI planner composes a layout. Your real plan is generated after you describe your event.',
    guests: 'Guests', style: 'Style', styles: ['Classic', 'Modern', 'Natural'], apply: 'Rearrange the room', tables: 'tables', seats: 'seats',
    marketTitle: 'Every piece you just watched is on the marketplace.', marketLede: 'Rent, buy or book by category, or start from the occasion and let the planner assemble the list.',
    occTitle: 'Start from the occasion', loading: 'Setting the scene', noGL: 'Your browser can’t show the 3D scene, so here is the marketplace directly.',
    credits: '3D models: Khronos glTF Sample Assets (CC0 / CC-BY 4.0: Eric Chadwick, Wayfair, Rico Cilliers, Poly Haven). Lighting: Poly Haven HDRIs (CC0). Everything else is modelled in code.',
    sample: 'Names and event details in the scene are sample content.', hint: 'Hover or tap objects to see what can be sourced',
  },
  ar: {
    dir: 'rtl', nav: ['المناسبات', 'السوق', 'القاعات', 'المخطط الذكي'], signIn: 'تسجيل الدخول', lang: 'English',
    eyebrow: 'سوق الفعاليات', h1: 'كل ما تحتاجه مناسبتك.', bookAll: 'كل هذا متاح للحجز', prev: 'السابق', next: 'التالي', stops: 'الفئات',
    lede: 'الأثاث والضيافة والقاعات، كلها في مكان واحد.',
    cta: 'خطّط لمناسبة', cta2: 'تصفّح السوق', skip: 'انتقل إلى السوق', play: 'شاهد اكتمال المشهد', pause: 'إيقاف',
    occasion: 'المناسبة', scroll: 'مرّر لبناء الحدث', browse: 'تصفّح', from: 'معروض لـ', sourced: 'متوفر على إنسمبل',
    plannerTitle: 'ارسم مخططاً', plannerNote: 'ترتيب جاهز يوضح كيف يركّب المخطط الذكي توزيع القاعة. يُنشأ مخططك الفعلي بعد أن تصف فعاليتك.',
    guests: 'الضيوف', style: 'الطابع', styles: ['كلاسيكي', 'عصري', 'طبيعي'], apply: 'أعد ترتيب القاعة', tables: 'طاولات', seats: 'مقاعد',
    marketTitle: 'كل قطعة شاهدتها متوفرة في السوق.', marketLede: 'استأجر أو اشترِ أو احجز حسب الفئة، أو ابدأ من المناسبة ودع المخطط يجمع القائمة.',
    occTitle: 'ابدأ من المناسبة', loading: 'نجهّز المشهد', noGL: 'متصفحك لا يدعم المشهد ثلاثي الأبعاد، إليك السوق مباشرة.',
    credits: 'النماذج ثلاثية الأبعاد: Khronos glTF Sample Assets (CC0 / CC-BY 4.0). الإضاءة: Poly Haven (CC0). بقية العناصر مصممة برمجياً.',
    sample: 'الأسماء وتفاصيل الحدث في المشهد محتوى توضيحي.', hint: 'مرّر أو المس العناصر لترى ما يمكن طلبه',
  },
};
