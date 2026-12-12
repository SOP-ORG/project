// =====================================================================
// بيانات تجريبية لـ MockAPI: تصنيفات + منتجات لشركة + خدمات وقاعات وتموين لمزوّد.
// يقرأ الروابط من src/environments/environment.local.ts (لا مفاتيح في هذا الملف).
//
// الاستخدام:
//   node scripts/seed.mjs --company <userId> --provider <userId> [--dry-run]
//   --dry-run لا يتصل بـ MockAPI أبداً: يطبع ما سيُضاف فقط (ومع --print يطبع السجلات).
//
// userId = رقم الحساب في مورد users على MockAPI (يُسجَّل من صفحة /register كشركة ومزوّد).
// آمن للتكرار: لا يضيف تصنيفاً أو منتجاً أو خدمة موجودة بنفس الاسم لنفس المالك. لا يحذف شيئاً.
// =====================================================================

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = parseArgs(process.argv.slice(2));
const dryRun = args['dry-run'] === true;

if (!args.company && !args.provider) {
  console.error(
    'الاستخدام: node scripts/seed.mjs [--company <userId>] [--provider <userId>] [--dry-run] (واحد منهما على الأقل)',
  );
  process.exit(1);
}

const api = readApiUrls();
const now = new Date().toISOString();
const ALL_WEEK_BUT_FRIDAY = [0, 1, 2, 3, 4, 6]; // 0 = الأحد

// ---------------------------------------------------------------------
// البيانات
// ---------------------------------------------------------------------

const categories = [
  {
    key: 'chairs',
    nameAr: 'كراسي وطاولات',
    nameEn: 'Chairs & Tables',
    appliesTo: 'product',
    icon: 'chair',
  },
  {
    key: 'sound',
    nameAr: 'صوت وإضاءة',
    nameEn: 'Sound & Lighting',
    appliesTo: 'product',
    icon: 'speaker',
  },
  {
    key: 'tents',
    nameAr: 'خيام ومظلات',
    nameEn: 'Tents & Canopies',
    appliesTo: 'product',
    icon: 'camping',
  },
  { key: 'decor', nameAr: 'ديكور', nameEn: 'Decor', appliesTo: 'product', icon: 'local_florist' },
  {
    key: 'photo',
    nameAr: 'تصوير',
    nameEn: 'Photography',
    appliesTo: 'service',
    icon: 'photo_camera',
  },
  {
    key: 'dj',
    nameAr: 'دي جي وموسيقى',
    nameEn: 'DJ & Music',
    appliesTo: 'service',
    icon: 'music_note',
  },
  {
    key: 'halls',
    nameAr: 'قاعات أفراح',
    nameEn: 'Wedding Halls',
    appliesTo: 'venue',
    icon: 'apartment',
  },
  {
    key: 'gardens',
    nameAr: 'حدائق خارجية',
    nameEn: 'Outdoor Gardens',
    appliesTo: 'venue',
    icon: 'park',
  },
  {
    key: 'buffet',
    nameAr: 'بوفيه مفتوح',
    nameEn: 'Open Buffet',
    appliesTo: 'catering',
    icon: 'restaurant',
  },
  {
    key: 'sweets',
    nameAr: 'حلويات وضيافة',
    nameEn: 'Sweets & Hospitality',
    appliesTo: 'catering',
    icon: 'cake',
  },
];

/** المنتج: الحقول الثابتة تُكمَّل في productRecord. */
const products = [
  {
    cat: 'chairs',
    name: 'كرسي تيفاني ذهبي',
    offerType: 'both',
    salePrice: 35,
    dailyPrice: 2,
    weeklyPrice: 10,
    deposit: 5,
    totalQuantity: 200,
    condition: 'Excellent',
    description: 'كرسي تيفاني بإطار ذهبي ومقعد أبيض، مناسب للأعراس والحفلات.',
    specifications: [
      { key: 'المادة', value: 'ريزن' },
      { key: 'اللون', value: 'ذهبي' },
    ],
    keywords: ['كرسي', 'تيفاني', 'عرس', 'chair'],
  },
  {
    cat: 'chairs',
    name: 'طاولة دائرية 10 أشخاص',
    offerType: 'rent',
    dailyPrice: 8,
    weeklyPrice: 40,
    deposit: 20,
    totalQuantity: 30,
    condition: 'Good',
    description: 'طاولة دائرية بقطر 180 سم تتسع لعشرة أشخاص، مع غطاء أبيض.',
    specifications: [{ key: 'القطر', value: '180 سم' }],
    keywords: ['طاولة', 'دائرية', 'table'],
  },
  {
    cat: 'sound',
    name: 'سماعة JBL احترافية',
    offerType: 'both',
    salePrice: 450,
    dailyPrice: 25,
    weeklyPrice: 120,
    deposit: 100,
    totalQuantity: 8,
    condition: 'New',
    description: 'سماعة 1000 واط مع حامل، مناسبة للقاعات والحدائق حتى 300 شخص.',
    specifications: [
      { key: 'القدرة', value: '1000 واط' },
      { key: 'الاتصال', value: 'بلوتوث / XLR' },
    ],
    keywords: ['سماعة', 'صوت', 'jbl', 'speaker'],
  },
  {
    cat: 'sound',
    name: 'إضاءة LED ملونة (طقم 4)',
    offerType: 'rent',
    dailyPrice: 15,
    weeklyPrice: 75,
    deposit: 40,
    totalQuantity: 10,
    condition: 'Excellent',
    description: 'أربع وحدات LED بألوان قابلة للبرمجة مع جهاز تحكم.',
    specifications: [{ key: 'عدد الوحدات', value: '4' }],
    keywords: ['إضاءة', 'led', 'light'],
  },
  {
    cat: 'tents',
    name: 'خيمة 6×12 متر',
    offerType: 'rent',
    dailyPrice: 120,
    weeklyPrice: 600,
    deposit: 300,
    totalQuantity: 3,
    condition: 'Good',
    description: 'خيمة بيضاء مقاومة للمطر تتسع لـ 80 شخصاً، تشمل التركيب.',
    specifications: [{ key: 'المساحة', value: '72 م²' }],
    rentalTerms: 'التركيب والفك على الشركة. أي تلف في القماش يُخصم من التأمين.',
    keywords: ['خيمة', 'tent'],
  },
  {
    cat: 'decor',
    name: 'قوس ورد صناعي',
    offerType: 'sale',
    salePrice: 90,
    deposit: 0,
    totalQuantity: 15,
    condition: 'New',
    description: 'قوس معدني مزيّن بورد صناعي أبيض ووردي، ارتفاع 2.2 متر.',
    specifications: [{ key: 'الارتفاع', value: '2.2 م' }],
    keywords: ['ورد', 'قوس', 'ديكور', 'decor'],
  },
  {
    cat: 'chairs',
    name: 'كرسي بلاستيك أبيض',
    offerType: 'both',
    salePrice: 9,
    dailyPrice: 0.5,
    weeklyPrice: 2.5,
    deposit: 1,
    totalQuantity: 500,
    condition: 'Good',
    description: 'كرسي خفيف قابل للتكديس للمناسبات الكبيرة.',
    specifications: [],
    keywords: ['كرسي', 'أبيض', 'chair'],
  },
  {
    cat: 'chairs',
    name: 'طاولة مستطيلة 8 أشخاص',
    offerType: 'both',
    salePrice: 60,
    dailyPrice: 6,
    weeklyPrice: 30,
    deposit: 15,
    totalQuantity: 40,
    condition: 'Excellent',
    description: 'طاولة قابلة للطي بطول 240 سم.',
    specifications: [],
    keywords: ['طاولة', 'مستطيلة', 'table'],
  },
  {
    cat: 'chairs',
    name: 'طاولة كوكتيل عالية',
    offerType: 'rent',
    dailyPrice: 5,
    weeklyPrice: 22,
    deposit: 10,
    totalQuantity: 25,
    condition: 'Excellent',
    description: 'طاولة وقوف بارتفاع 110 سم مع غطاء مطاطي.',
    specifications: [],
    keywords: ['طاولة', 'كوكتيل', 'cocktail'],
  },
  {
    cat: 'sound',
    name: 'ميكروفون لاسلكي (طقم 2)',
    offerType: 'both',
    salePrice: 90,
    dailyPrice: 10,
    weeklyPrice: 45,
    deposit: 30,
    totalQuantity: 12,
    condition: 'Excellent',
    description: 'ميكروفونان لاسلكيان مع وحدة استقبال.',
    specifications: [],
    keywords: ['ميكروفون', 'لاسلكي', 'microphone'],
  },
  {
    cat: 'sound',
    name: 'شاشة عرض مع بروجكتر',
    offerType: 'rent',
    dailyPrice: 25,
    weeklyPrice: 110,
    deposit: 60,
    totalQuantity: 6,
    condition: 'Good',
    description: 'بروجكتر 4000 لومن مع شاشة 3 أمتار.',
    specifications: [],
    keywords: ['بروجكتر', 'شاشة', 'projector'],
  },
  {
    cat: 'tents',
    name: 'مظلة مربعة 3×3',
    offerType: 'both',
    salePrice: 120,
    dailyPrice: 12,
    weeklyPrice: 55,
    deposit: 30,
    totalQuantity: 20,
    condition: 'Good',
    description: 'مظلة سريعة الفتح مقاومة للشمس.',
    specifications: [],
    keywords: ['مظلة', 'canopy'],
  },
  {
    cat: 'tents',
    name: 'دفاية خارجية غاز',
    offerType: 'rent',
    dailyPrice: 9,
    weeklyPrice: 40,
    deposit: 20,
    totalQuantity: 15,
    condition: 'Good',
    description: 'دفاية عمودية للجلسات الخارجية في الشتاء.',
    specifications: [],
    keywords: ['دفاية', 'heater'],
  },
  {
    cat: 'decor',
    name: 'ستاند ورد للمدخل',
    offerType: 'both',
    salePrice: 45,
    dailyPrice: 8,
    weeklyPrice: 35,
    deposit: 10,
    totalQuantity: 14,
    condition: 'Excellent',
    description: 'ستاند معدني ذهبي مع تنسيق ورد صناعي.',
    specifications: [],
    keywords: ['ورد', 'مدخل', 'flowers'],
  },
  {
    cat: 'decor',
    name: 'سجادة حمراء 10 أمتار',
    offerType: 'rent',
    dailyPrice: 12,
    weeklyPrice: 50,
    deposit: 25,
    totalQuantity: 8,
    condition: 'Good',
    description: 'سجادة استقبال مع حواجز ذهبية.',
    specifications: [],
    keywords: ['سجادة', 'red carpet'],
  },
];

const services = [
  {
    cat: 'photo',
    type: 'service',
    name: 'تصوير فوتوغرافي للحفلات',
    pricingModel: 'perHour',
    basePrice: 40,
    capacity: 2,
    openTime: '10:00',
    closeTime: '23:00',
    paymentDeadlineHours: 24,
    description: 'مصوّران محترفان مع تعديل الصور وتسليمها خلال أسبوع.',
    tiers: [
      { name: 'أساسية', price: 40, features: ['مصوّر واحد', '100 صورة معدّلة'] },
      { name: 'مميزة', price: 65, features: ['مصوّران', '300 صورة معدّلة', 'ألبوم مطبوع'] },
    ],
  },
  {
    cat: 'dj',
    type: 'service',
    name: 'دي جي مع نظام صوت',
    pricingModel: 'perBooking',
    basePrice: 250,
    capacity: 1,
    openTime: '16:00',
    closeTime: '23:59',
    paymentDeadlineHours: 24,
    description: 'دي جي لمدة الحفلة كاملة مع سماعات وإضاءة أساسية.',
    tiers: [],
  },
  {
    cat: 'halls',
    type: 'venue',
    name: 'قاعة الياسمين',
    pricingModel: 'perBooking',
    basePrice: 1500,
    capacity: 1,
    maxGuests: 400,
    openTime: '12:00',
    closeTime: '23:59',
    paymentDeadlineHours: 48,
    description: 'قاعة مكيّفة بمسرح وإضاءة جاهزة ومواقف سيارات.',
    amenities: ['تكييف', 'مسرح', 'مواقف سيارات', 'غرفة عروس'],
    tiers: [
      { name: 'القاعة فقط', price: 1500, features: ['القاعة 6 ساعات'] },
      { name: 'القاعة مع الكوشة', price: 2100, features: ['القاعة 6 ساعات', 'كوشة وتنسيق ورد'] },
    ],
    bookingTerms: 'الإلغاء قبل الحفل بأقل من 7 أيام غير مسترد.',
  },
  {
    cat: 'gardens',
    type: 'venue',
    name: 'حديقة الزيتون',
    pricingModel: 'perHour',
    basePrice: 120,
    capacity: 1,
    maxGuests: 250,
    openTime: '15:00',
    closeTime: '23:00',
    paymentDeadlineHours: 24,
    description: 'حديقة خارجية مع جلسات وإنارة، مناسبة للخطوبات وأعياد الميلاد.',
    amenities: ['جلسات خارجية', 'إنارة', 'مواقف سيارات'],
    tiers: [],
  },
  {
    cat: 'buffet',
    type: 'catering',
    name: 'بوفيه عشاء شرقي',
    pricingModel: 'perPerson',
    basePrice: 12,
    capacity: 3,
    minOrder: 50,
    maxGuests: 500,
    openTime: '12:00',
    closeTime: '23:00',
    paymentDeadlineHours: 48,
    description: 'بوفيه مفتوح مع الخدمة والتقديم.',
    menu: [
      { name: 'كلاسيك', pricePerPerson: 12, items: ['منسف', 'سلطات', 'مقبلات', 'مشروبات'] },
      {
        name: 'ملكي',
        pricePerPerson: 18,
        items: ['منسف', 'مشاوي مشكلة', 'سلطات', 'حلويات', 'مشروبات'],
      },
    ],
    tiers: [],
  },
  {
    cat: 'sweets',
    type: 'catering',
    name: 'ضيافة حلويات وقهوة',
    pricingModel: 'perPerson',
    basePrice: 4,
    capacity: 4,
    minOrder: 30,
    openTime: '10:00',
    closeTime: '23:00',
    paymentDeadlineHours: 24,
    description: 'كنافة وحلويات مشكلة مع قهوة عربية ومقدّمين.',
    tiers: [],
  },
  {
    cat: 'photo',
    type: 'service',
    name: 'تصوير فيديو سينمائي',
    pricingModel: 'perBooking',
    basePrice: 320,
    capacity: 2,
    openTime: '10:00',
    closeTime: '23:00',
    paymentDeadlineHours: 24,
    description: 'تصوير الحفل بكاميرتين مع مونتاج فيلم قصير.',

    tiers: [],
  },
  {
    cat: 'photo',
    type: 'service',
    name: 'كشك تصوير فوري',
    pricingModel: 'perHour',
    basePrice: 30,
    capacity: 1,
    openTime: '12:00',
    closeTime: '23:00',
    paymentDeadlineHours: 24,
    description: 'كشك صور مع طباعة فورية وإكسسوارات.',

    tiers: [],
  },
  {
    cat: 'dj',
    type: 'service',
    name: 'فرقة زفة أردنية',
    pricingModel: 'perBooking',
    basePrice: 180,
    capacity: 2,
    openTime: '16:00',
    closeTime: '23:00',
    paymentDeadlineHours: 24,
    description: 'زفة تقليدية بالطبل والمزمار.',

    tiers: [],
  },
  {
    cat: 'halls',
    type: 'venue',
    name: 'قاعة النخبة للمؤتمرات',
    pricingModel: 'perHour',
    basePrice: 90,
    capacity: 1,
    openTime: '08:00',
    closeTime: '22:00',
    paymentDeadlineHours: 24,
    description: 'قاعة اجتماعات بشاشة عرض ونظام صوت.',
    maxGuests: 150,
    amenities: ['تكييف', 'شاشة عرض', 'مواقف سيارات'],
    tiers: [],
  },
  {
    cat: 'halls',
    type: 'venue',
    name: 'قاعة اللؤلؤة',
    pricingModel: 'perBooking',
    basePrice: 900,
    capacity: 1,
    openTime: '14:00',
    closeTime: '23:59',
    paymentDeadlineHours: 24,
    description: 'قاعة متوسطة للخطوبة وحفلات التخرج.',
    maxGuests: 200,
    amenities: ['تكييف', 'مسرح'],
    tiers: [],
  },
  {
    cat: 'gardens',
    type: 'venue',
    name: 'تراس السطح',
    pricingModel: 'perHour',
    basePrice: 70,
    capacity: 1,
    openTime: '16:00',
    closeTime: '23:00',
    paymentDeadlineHours: 24,
    description: 'تراس مطل مع جلسات وإنارة دافئة.',
    maxGuests: 90,
    amenities: ['إنارة', 'جلسات خارجية'],
    tiers: [],
  },
  {
    cat: 'buffet',
    type: 'catering',
    name: 'بوفيه غداء للشركات',
    pricingModel: 'perPerson',
    basePrice: 9,
    capacity: 3,
    openTime: '11:00',
    closeTime: '17:00',
    paymentDeadlineHours: 24,
    description: 'وجبة غداء مع سلطات ومشروبات.',
    minOrder: 20,
    maxGuests: 200,
    menu: [{ name: 'أعمال', pricePerPerson: 9, items: ['طبق رئيسي', 'سلطات', 'مشروبات'] }],
    tiers: [],
  },
  {
    cat: 'buffet',
    type: 'catering',
    name: 'ركن مشاوي حي',
    pricingModel: 'perPerson',
    basePrice: 14,
    capacity: 2,
    openTime: '13:00',
    closeTime: '23:00',
    paymentDeadlineHours: 24,
    description: 'شواء أمام الضيوف مع المقبلات.',
    minOrder: 40,
    maxGuests: 300,
    menu: [
      { name: 'مشاوي', pricePerPerson: 14, items: ['كباب', 'شيش طاووق', 'مقبلات', 'مشروبات'] },
    ],
    tiers: [],
  },
  {
    cat: 'sweets',
    type: 'catering',
    name: 'كيك وتوزيعات المناسبة',
    pricingModel: 'perPerson',
    basePrice: 3,
    capacity: 4,
    openTime: '10:00',
    closeTime: '22:00',
    paymentDeadlineHours: 24,
    description: 'كيك حسب الطلب مع توزيعات مغلفة.',
    minOrder: 25,
    tiers: [],
  },
];

// ---------------------------------------------------------------------
// التنفيذ
// ---------------------------------------------------------------------

// يمكن تشغيله للشركة وحدها أو للمزوّد وحده، ثم للآخر لاحقاً.
const company = args.company ? await getUser(args.company, 'Company') : null;
const provider = args.provider ? await getUser(args.provider, 'ServiceProvider') : null;

const existingCats = await getAll(api.categories);
const catIds = {};
for (const c of categories) {
  // تصنيفات من نفس نوع المالك فقط.
  if (c.appliesTo === 'product' ? !company : !provider) continue;
  const found = existingCats.find((x) => x.nameEn === c.nameEn && x.appliesTo === c.appliesTo);
  const { key, ...record } = c;
  catIds[key] = found ? found.id : (await create(api.categories, record, `تصنيف: ${c.nameAr}`)).id;
  if (found) console.log(`= موجود: تصنيف ${c.nameAr}`);
}

// منتج بلا شركة توصيل لا يظهر في الكتالوج، فنربط المنتجات بشركات التوصيل المعتمدة.
const deliveryCompanyIds = company ? await getDeliveryCompanyIds() : [];
if (company && !deliveryCompanyIds.length) {
  console.log('تنبيه: لا توجد شركة توصيل معتمدة، فلن تظهر المنتجات قبل ربطها بواحدة.');
}

const existingProducts = company ? await getAll(api.products) : [];
for (const p of company ? products : []) {
  if (existingProducts.some((x) => x.name === p.name && x.companyId === company.id)) {
    console.log(`= موجود: منتج ${p.name}`);
    continue;
  }
  await create(api.products, productRecord(p), `منتج: ${p.name}`);
}

const existingServices = provider ? await getAll(api.services) : [];
for (const s of provider ? services : []) {
  if (existingServices.some((x) => x.name === s.name && x.providerId === provider.id)) {
    console.log(`= موجود: خدمة ${s.name}`);
    continue;
  }
  await create(api.services, serviceRecord(s), `${s.type}: ${s.name}`);
}

console.log(dryRun ? '\nانتهى (dry-run: لم يُرسل شيء).' : '\nانتهى.');
for (const [u, label] of [
  [company, 'الشركة'],
  [provider, 'المزوّد'],
]) {
  if (u && u.status !== 'Approved') {
    console.log(
      `تنبيه: ${label} (${u.id}) حالته ${u.status}. عناصره لا تظهر حتى يعتمده الأدمن من /admin/businesses.`,
    );
  }
}

// ---------------------------------------------------------------------
// أدوات
// ---------------------------------------------------------------------

function productRecord(p) {
  const { cat, ...rest } = p;
  return {
    images: [],
    earlyReturnFeePercent: 20,
    soldQuantity: 0,
    ratingAvg: 0,
    ratingCount: 0,
    ...rest,
    deliveryCompanyIds,
    companyId: company.id,
    categoryId: catIds[cat],
    qrCode: `P-${company.id}-${slug(p.name)}`,
    createdAt: now,
  };
}

function serviceRecord(s) {
  const { cat, ...rest } = s;
  return {
    images: [],
    coveredAreas: provider.business?.coveredAreas?.length
      ? provider.business.coveredAreas
      : ['عمّان'],
    workingDays: ALL_WEEK_BUT_FRIDAY,
    ratingAvg: 0,
    ratingCount: 0,
    ...rest,
    providerId: provider.id,
    categoryId: catIds[cat],
    createdAt: now,
  };
}

async function getUser(id, role) {
  if (dryRun) return { id, role, status: 'Approved' }; // dry-run لا يتصل بالشبكة
  const res = await fetch(`${api.users}/${encodeURIComponent(id)}`);
  if (!res.ok) fail(`لا يوجد مستخدم بالرقم ${id} في users (HTTP ${res.status}).`);
  const u = await res.json();
  if (u.role !== role) fail(`المستخدم ${id} دوره ${u.role}، والمطلوب ${role}.`);
  return u;
}

async function getDeliveryCompanyIds() {
  if (dryRun) return ['dry-delivery'];
  const users = await getAll(api.users);
  return users
    .filter((u) => u.role === 'DeliveryCompany' && u.status === 'Approved')
    .map((u) => u.id);
}

/** MockAPI يرجع 404 للمورد الفارغ. */
async function getAll(url) {
  if (dryRun) return [];
  const res = await fetch(url);
  if (res.status === 404) return [];
  if (!res.ok) fail(`فشل جلب ${url} (HTTP ${res.status}).`);
  return res.json();
}

async function create(url, body, label) {
  if (dryRun) {
    console.log(`+ (dry-run) ${label}`);
    if (args.print) console.log(JSON.stringify(body));
    return { id: `dry-${slug(label)}`, ...body };
  }
  await new Promise((r) => setTimeout(r, 300)); // حد طلبات MockAPI
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) fail(`فشل إنشاء ${label} (HTTP ${res.status}).`);
  console.log(`+ ${label}`);
  return res.json();
}

/** يقرأ روابط api من environment.local.ts، ويدعم `${MOCKAPI}/x`. */
function readApiUrls() {
  const file = join(root, 'src', 'environments', 'environment.local.ts');
  let src;
  try {
    src = readFileSync(file, 'utf8');
  } catch {
    fail(
      'لم أجد src/environments/environment.local.ts. انسخه من environment.local.example.ts أولاً.',
    );
  }
  const base = src.match(/const MOCKAPI\s*=\s*(['"`])(.*?)\1/)?.[2] ?? '';
  const block = src.slice(src.indexOf('api:'), src.indexOf('firebase:'));
  const urls = {};
  for (const m of block.matchAll(/(\w+):\s*(['"`])(.*?)\2/g))
    urls[m[1]] = m[3].replace('${MOCKAPI}', base);
  for (const key of ['users', 'categories', 'products', 'services']) {
    if (!urls[key] || urls[key].includes('REPLACE_ME'))
      fail(`رابط ${key} في environment.local.ts غير مضبوط.`);
  }
  return urls;
}

function parseArgs(list) {
  const out = {};
  for (let i = 0; i < list.length; i++) {
    if (!list[i].startsWith('--')) continue;
    const key = list[i].slice(2);
    const next = list[i + 1];
    out[key] = next && !next.startsWith('--') ? (i++, next) : true;
  }
  return out;
}

function slug(text) {
  return text.replace(/\s+/g, '-').slice(0, 40);
}

function fail(message) {
  console.error(`خطأ: ${message}`);
  process.exit(1);
}
