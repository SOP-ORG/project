// =====================================================================
// بيانات تجريبية كثيرة لحسابَي الاختبار على MockAPI:
//   company.test1@example.com  → منتجات (بيع وتأجير) + باقات شركة
//   provider.test1@example.com → خدمات + قاعات + تموين + باقات مزوّد
// يقرأ الروابط من src/environments/environment.local.ts (لا مفاتيح في هذا الملف).
//
// الاستخدام:
//   node scripts/seed-test-accounts.mjs [--dry-run]
//   --company-email / --provider-email لتغيير الحسابات.
// آمن للتكرار: لا يضيف عنصراً موجوداً بنفس الاسم لنفس المالك. لا يحذف ولا يعدّل شيئاً.
// =====================================================================

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = parseArgs(process.argv.slice(2));
const dryRun = args['dry-run'] === true;
const companyEmail = args['company-email'] || 'company.test1@example.com';
const providerEmail = args['provider-email'] || 'provider.test1@example.com';
const api = readApiUrls();
const now = new Date().toISOString();
const ALL_WEEK_BUT_FRIDAY = [0, 1, 2, 3, 4, 6]; // 0 = الأحد
const ALL_WEEK = [0, 1, 2, 3, 4, 5, 6];
let fakeId = 1000; // معرّفات وهمية في --dry-run

const img = (id) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=1000&q=80`;
const IMG = {
  chair: ['1503602642458-232111445657', '1506439773649-6e0eb8cfb237', '1567538096630-e0c55bd6374c', '1592078615290-033ee584e267'],
  table: ['1533090161767-e6ffed986c88', '1505236858219-8359eb29e329', '1519225421980-715cb0215aed'],
  sound: ['1545128485-c400e7702796', '1608043152269-423dbba4e7e1', '1598488035139-bdbb2231ce04'],
  light: ['1514525253161-7a46d19cd819', '1460978812857-470ed1c77af0', '1496843916299-590492c751f4', '1541532713592-79a0317b6b77'],
  stage: ['1470229722913-7c0e2dbbafd3', '1492684223066-81342ee5ff30', '1501281668745-f7f57925c3b4'],
  screen: ['1520170350707-b2da59970118', '1540575467063-178a50c2df87', '1505373877841-8d25f7d46678'],
  tent: ['1504280390367-361c6d9f38f4', '1478131143081-80f7f84ca84d', '1523438885200-e635ba2c371e'],
  decor: ['1532712938310-34cb3982ef74', '1487070183336-b863922373d4', '1513151233558-d860c5398176', '1530103862676-de8c9debad1d'],
  photo: ['1516035069371-29a1b244cc32', '1519741497674-611481863552', '1583939003579-730e3918a45a'],
  dj: ['1493225457124-a3eb161ffa5f', '1574391884720-bbc3740c59d1', '1598488035139-bdbb2231ce04'],
  party: ['1464366400600-7168b8af9bc3', '1533174072545-7a4b6ad7a6c3', '1527529482837-4698179dc6ce', '1528605248644-14dd04022da1'],
  wedding: ['1478146896981-b80fe463b330', '1469371670807-013ccf25f16a', '1606216794074-735e91aa2c92', '1520854221256-17451cc331bf', '1511795409834-ef04bbd61622'],
  hall: ['1519167758481-83f550bb49b3', '1559339352-11d035aa65de', '1445019980597-93fa8acb246c', '1542314831-068cd1dbfeeb'],
  garden: ['1585320806297-9794b3e4eeae', '1416879595882-3373a0480b5b', '1558904541-efa843a96f01', '1566073771259-6a8506099945'],
  conf: ['1511578314322-379afb476865', '1587825140708-dfaf72ae4b04', '1560439514-4e9645039924', '1524758631624-e2822e304c36', '1517457373958-b7bdd4587205'],
  buffet: ['1555244162-803834f70033', '1556125574-d7f27ec36a06', '1504674900247-0877df9cc836', '1414235077428-338989a2e8c0', '1555939594-58d7cb561ad1'],
  grill: ['1544025162-d76694265947', '1529692236671-f1f6cf9683ba', '1513475382585-d06e58bcb0e0'],
  sweets: ['1563729784474-d77dbb933a9e', '1535254973040-607b474cb50d', '1464349095431-e9a21285b5f3', '1486427944299-d1955d23e34d', '1551024601-bec78aea704b', '1488477181946-6428a0291777'],
  coffee: ['1495474472287-4d71bcdd2085', '1517248135467-4c7edcad34c4', '1552566626-52f8b828add9'],
};
const pics = (key, n = 3) => IMG[key].slice(0, n).map(img);

// ---------------------------------------------------------------------
// منتجات الشركة. cat = nameEn لتصنيف موجود.
// p(cat, name, offer, [sale, daily, weekly, monthly], deposit, qty, extra)
// ---------------------------------------------------------------------
const p = (cat, name, offerType, [salePrice, dailyPrice, weeklyPrice, monthlyPrice], deposit, totalQuantity, extra) => ({
  cat, name, offerType, salePrice, dailyPrice, weeklyPrice, monthlyPrice, deposit, totalQuantity, ...extra,
});
const CHAIRS = 'Chairs & Tables', SOUND = 'Sound & Lighting', TENTS = 'Tents & Canopies', DECOR = 'Decor', SCREENS = 'Screens & Stages';

const products = [
  p(CHAIRS, 'كرسي شيافاري خشبي', 'both', [45, 2.5, 12, 35], 5, 300, { img: 'chair', setupFee: 0.25, deliverySize: 'small', condition: 'Excellent', description: 'كرسي شيافاري من خشب الزان مع وسادة قماشية، أنيق للأعراس والخطوبات.', specifications: [['المادة', 'خشب زان'], ['اللون', 'بني فاتح'], ['الوسادة', 'بيج']], keywords: ['كرسي', 'شيافاري', 'عرس', 'chair'] }),
  p(CHAIRS, 'كرسي كروس باك ريفي', 'rent', [null, 3, 15, 40], 6, 150, { img: 'chair', setupFee: 0.3, deliverySize: 'small', condition: 'Good', description: 'كرسي خشبي بظهر متقاطع لحفلات الحدائق والطابع الريفي.', specifications: [['المادة', 'خشب'], ['الطراز', 'ريفي']], keywords: ['كرسي', 'ريفي', 'حديقة'] }),
  p(CHAIRS, 'كرسي شفاف أكريليك', 'both', [55, 3.5, 17, 45], 8, 120, { img: 'chair', setupFee: 0.25, deliverySize: 'small', condition: 'New', description: 'كرسي أكريليك شفاف بتصميم عصري، مناسب للمؤتمرات والحفلات الحديثة.', specifications: [['المادة', 'بولي كربونات'], ['الحمولة', '150 كغ']], keywords: ['كرسي', 'شفاف', 'عصري'] }),
  p(CHAIRS, 'كرسي مؤتمرات مبطن', 'both', [28, 1.5, 7, 20], 3, 500, { img: 'chair', setupFee: 0.2, deliverySize: 'small', condition: 'Excellent', description: 'كرسي قابل للتكديس بتبطين مريح للمؤتمرات والمحاضرات الطويلة.', specifications: [['قابل للتكديس', 'نعم'], ['اللون', 'رمادي']], keywords: ['كرسي', 'مؤتمر', 'محاضرة'] }),
  p(CHAIRS, 'طاولة مستطيلة 8 أشخاص', 'both', [90, 6, 30, 80], 15, 80, { img: 'table', setupFee: 2, deliverySize: 'large', condition: 'Excellent', description: 'طاولة قابلة للطي بطول 2.4 م، مع غطاء أبيض اختياري.', specifications: [['الطول', '240 سم'], ['العرض', '76 سم']], keywords: ['طاولة', 'مستطيلة', 'بوفيه'] }),
  p(CHAIRS, 'طاولة كوكتيل عالية', 'rent', [null, 5, 25, 65], 10, 60, { img: 'table', setupFee: 1, deliverySize: 'medium', condition: 'Good', description: 'طاولة وقوف دائرية بارتفاع 110 سم لاستقبال الضيوف والمعارض.', specifications: [['الارتفاع', '110 سم'], ['القطر', '60 سم']], keywords: ['طاولة', 'كوكتيل', 'استقبال'] }),
  p(CHAIRS, 'طاولة عرسان ملكية', 'rent', [null, 35, 160, null], 80, 6, { img: 'wedding', setupFee: 15, deliverySize: 'large', condition: 'Excellent', description: 'طاولة رئيسية مزخرفة بإطار ذهبي للعرسان، مع مفرش وتنسيق أساسي.', specifications: [['الطول', '300 سم'], ['اللون', 'ذهبي وأبيض']], keywords: ['طاولة', 'عرسان', 'كوشة'] }),
  p(SOUND, 'ميكسر صوت رقمي 16 قناة', 'both', [950, 45, 220, 600], 200, 8, { img: 'sound', setupFee: 20, deliverySize: 'medium', condition: 'Excellent', description: 'ميكسر رقمي مع مؤثرات مدمجة وتحكم لاسلكي من التابلت.', specifications: [['القنوات', '16'], ['الاتصال', 'Wi-Fi']], keywords: ['ميكسر', 'صوت', 'mixer'] }),
  p(SOUND, 'ميكروفون لاسلكي مزدوج', 'both', [180, 12, 55, 150], 40, 30, { img: 'sound', deliverySize: 'small', condition: 'New', description: 'طقم ميكروفونين لاسلكيين بمدى 80 متراً وبطارية 8 ساعات.', specifications: [['المدى', '80 م'], ['البطارية', '8 ساعات']], keywords: ['ميكروفون', 'لاسلكي', 'mic'] }),
  p(SOUND, 'سماعة خط مصفوف (Line Array)', 'rent', [null, 70, 330, 900], 300, 12, { img: 'sound', setupFee: 25, deliverySize: 'large', condition: 'Excellent', description: 'سماعات احترافية للحفلات الكبيرة والمسارح الخارجية حتى 2000 شخص.', specifications: [['القدرة', '1400 واط'], ['التغطية', '2000 شخص']], keywords: ['سماعة', 'حفلة', 'مسرح'] }),
  p(SOUND, 'كشاف متحرك Moving Head', 'rent', [null, 25, 120, 320], 80, 24, { img: 'light', setupFee: 8, deliverySize: 'medium', condition: 'Excellent', description: 'كشاف رأس متحرك بألوان وأنماط متعددة، يتحكم به DMX.', specifications: [['القدرة', '230 واط'], ['التحكم', 'DMX']], keywords: ['إضاءة', 'كشاف', 'moving head'] }),
  p(SOUND, 'سلاسل إنارة دافئة 50 م', 'both', [40, 4, 18, 45], 8, 100, { img: 'light', setupFee: 3, deliverySize: 'small', condition: 'New', description: 'إنارة لمبات دافئة للحدائق والخيام، مقاومة للماء.', specifications: [['الطول', '50 م'], ['مقاومة الماء', 'IP65']], keywords: ['إنارة', 'لمبات', 'حديقة'] }),
  p(SOUND, 'آلة دخان وضباب', 'both', [220, 15, 70, 180], 50, 10, { img: 'light', deliverySize: 'small', condition: 'Good', description: 'آلة ضباب منخفض لرقصة العرسان مع جهاز تحكم عن بعد.', specifications: [['النوع', 'ضباب منخفض'], ['القدرة', '1500 واط']], keywords: ['دخان', 'ضباب', 'رقصة'] }),
  p(TENTS, 'خيمة عربية 10×20 متر', 'rent', [null, 260, 1200, null], 500, 4, { img: 'tent', setupFee: 150, deliverySize: 'xlarge', condition: 'Excellent', description: 'بيت شعر عربي واسع مع سدو تقليدي وإنارة، يتسع لـ 200 ضيف.', specifications: [['المساحة', '200 م²'], ['السعة', '200 ضيف']], keywords: ['خيمة', 'بيت شعر', 'عزاء', 'عرس'] }),
  p(TENTS, 'مظلة بوب أب 3×3', 'both', [160, 10, 45, 120], 30, 40, { img: 'tent', setupFee: 5, deliverySize: 'medium', condition: 'Good', description: 'مظلة سريعة التركيب للمعارض والأسواق والحدائق.', specifications: [['المقاس', '3×3 م'], ['التركيب', 'دقيقتان']], keywords: ['مظلة', 'معرض', 'بوث'] }),
  p(TENTS, 'خيمة شفافة 8×15', 'rent', [null, 320, 1500, null], 600, 3, { img: 'tent', setupFee: 180, deliverySize: 'xlarge', condition: 'Excellent', description: 'خيمة بسقف شفاف لحفلات الليل تحت النجوم، مع أرضية خشبية اختيارية.', specifications: [['المساحة', '120 م²'], ['السقف', 'PVC شفاف']], keywords: ['خيمة', 'شفافة', 'حفلة'] }),
  p(TENTS, 'سخان خارجي بالغاز', 'rent', [null, 12, 55, 150], 40, 25, { img: 'tent', deliverySize: 'medium', condition: 'Good', description: 'سخان مظلّي للمساحات الخارجية في الشتاء، يشمل أسطوانة غاز.', specifications: [['التغطية', '20 م²'], ['الوقود', 'غاز']], keywords: ['سخان', 'شتاء', 'خارجي'] }),
  p(DECOR, 'كوشة عرس كاملة', 'rent', [null, 280, null, null], 300, 5, { img: 'wedding', setupFee: 120, deliverySize: 'xlarge', condition: 'Excellent', description: 'كوشة بخلفية ورد وإضاءة وكنب للعرسان، مع التركيب والفك.', specifications: [['العرض', '6 م'], ['تشمل', 'كنب، ورد، إضاءة']], keywords: ['كوشة', 'عرس', 'ورد'] }),
  p(DECOR, 'سنتر بيس ورد طبيعي', 'sale', [18, null, null, null], 0, 200, { img: 'decor', deliverySize: 'small', condition: 'New', description: 'تنسيق ورد طبيعي لمنتصف الطاولة بألوان حسب الطلب.', specifications: [['النوع', 'طبيعي'], ['الارتفاع', '35 سم']], keywords: ['ورد', 'سنتر', 'طاولة'] }),
  p(DECOR, 'أقواس بالونات', 'sale', [65, null, null, null], 0, 50, { img: 'decor', setupFee: 10, deliverySize: 'medium', condition: 'New', description: 'قوس بالونات بألوانك لأعياد الميلاد والتخرج والافتتاحات.', specifications: [['الطول', '4 م'], ['الألوان', 'حسب الطلب']], keywords: ['بالونات', 'عيد ميلاد', 'تخرج'] }),
  p(DECOR, 'سجادة ممر حمراء 20 م', 'both', [120, 10, 45, 110], 25, 15, { img: 'decor', setupFee: 5, deliverySize: 'medium', condition: 'Excellent', description: 'سجادة ممر لدخول العرسان أو كبار الضيوف في الافتتاحات.', specifications: [['الطول', '20 م'], ['العرض', '1.2 م']], keywords: ['سجادة', 'ممر', 'VIP'] }),
  p(DECOR, 'فوانيس معدنية مضيئة', 'both', [22, 2, 9, 25], 4, 120, { img: 'decor', deliverySize: 'small', condition: 'New', description: 'فوانيس بشموع LED لتزيين الممرات والطاولات ورمضان.', specifications: [['الارتفاع', '40 سم'], ['الإضاءة', 'LED']], keywords: ['فانوس', 'رمضان', 'ديكور'] }),
  p(SCREENS, 'شاشة LED خارجية 4×3 م', 'rent', [null, 450, 2000, null], 1000, 3, { img: 'screen', setupFee: 200, deliverySize: 'xlarge', condition: 'Excellent', description: 'شاشة LED عالية السطوع للحفلات والمؤتمرات الخارجية مع مشغّل.', specifications: [['المقاس', '4×3 م'], ['الدقة', 'P3.9']], keywords: ['شاشة', 'LED', 'عرض'] }),
  p(SCREENS, 'بروجكتور 6000 لومن مع شاشة', 'both', [1400, 40, 180, 480], 250, 10, { img: 'screen', setupFee: 15, deliverySize: 'medium', condition: 'Excellent', description: 'جهاز عرض عالي السطوع مع شاشة 3 م على حامل.', specifications: [['السطوع', '6000 لومن'], ['الشاشة', '3 م']], keywords: ['بروجكتور', 'عرض', 'مؤتمر'] }),
  p(SCREENS, 'مسرح متنقل 6×4 م', 'rent', [null, 180, 800, null], 400, 6, { img: 'stage', setupFee: 90, deliverySize: 'xlarge', condition: 'Good', description: 'منصة مسرح قابلة للتعديل بارتفاع 40 إلى 100 سم مع درج وسجاد.', specifications: [['المقاس', '6×4 م'], ['الارتفاع', '40-100 سم']], keywords: ['مسرح', 'منصة', 'stage'] }),
  p(SCREENS, 'منبر خطابة زجاجي', 'both', [380, 20, 90, 240], 60, 8, { img: 'conf', setupFee: 5, deliverySize: 'medium', condition: 'Excellent', description: 'منبر أكريليك مع حامل ميكروفون ومكان للشعار.', specifications: [['المادة', 'أكريليك'], ['الارتفاع', '120 سم']], keywords: ['منبر', 'خطابة', 'مؤتمر'] }),
  p(SCREENS, 'جدار خلفية للتصوير (Backdrop)', 'both', [260, 25, 110, 290], 50, 12, { img: 'party', setupFee: 15, deliverySize: 'large', condition: 'Excellent', description: 'إطار خلفية بمقاس 3×2.4 م مع طباعة شعار المناسبة.', specifications: [['المقاس', '3×2.4 م'], ['الطباعة', 'حسب الطلب']], keywords: ['خلفية', 'تصوير', 'backdrop'] }),
];

// ---------------------------------------------------------------------
// خدمات وقاعات وتموين المزوّد.
// ---------------------------------------------------------------------
const s = (type, cat, name, pricingModel, basePrice, extra) => ({ type, cat, name, pricingModel, basePrice, ...extra });
const tier = (name, price, ...features) => ({ name, price, features });
const menu = (name, pricePerPerson, ...items) => ({ name, pricePerPerson, items });

const services = [
  // خدمات
  s('service', 'Photography', 'تصوير درون جوي', 'perHour', 70, { img: 'photo', capacity: 2, openTime: '08:00', closeTime: '22:00', description: 'تصوير جوي بالدرون بدقة 4K للحفلات الخارجية والافتتاحات.', tiers: [tier('ساعة', 70, 'فيديو 4K', 'مونتاج قصير'), tier('يوم كامل', 400, 'فيديو 4K', '30 صورة جوية', 'فيلم 3 دقائق')] }),
  s('service', 'Photography', 'استوديو صور فوري', 'perBooking', 220, { img: 'party', capacity: 3, openTime: '12:00', closeTime: '23:59', description: 'ركن تصوير مع طباعة فورية وإكسسوارات وخلفية حسب المناسبة.', tiers: [tier('3 ساعات', 220, 'طباعة غير محدودة'), tier('5 ساعات', 320, 'طباعة غير محدودة', 'ألبوم توقيعات')] }),
  s('service', 'Photography', 'تصوير جلسة خطوبة', 'perBooking', 180, { img: 'wedding', capacity: 2, openTime: '09:00', closeTime: '20:00', description: 'جلسة تصوير خارجية للمخطوبين في موقع تختارونه.', tiers: [tier('ساعتان', 180, '60 صورة معدّلة'), tier('4 ساعات', 300, '150 صورة', 'فيديو ريلز')] }),
  s('service', 'Photography', 'تغطية مؤتمرات وفعاليات شركات', 'perHour', 55, { img: 'conf', capacity: 3, openTime: '07:00', closeTime: '22:00', description: 'تصوير المتحدثين والحضور وتسليم سريع في نفس اليوم.', tiers: [] }),
  s('service', 'DJ & Music', 'فرقة زفة أردنية', 'perBooking', 350, { img: 'party', capacity: 2, openTime: '14:00', closeTime: '23:59', description: 'زفة تقليدية بالطبول والمزمار والدبكة لدخول العرسان.', tiers: [tier('زفة', 350, '6 أعضاء', '30 دقيقة'), tier('زفة ودبكة', 550, '10 أعضاء', 'ساعة كاملة')] }),
  s('service', 'DJ & Music', 'عازف عود وغناء', 'perHour', 90, { img: 'dj', capacity: 1, openTime: '16:00', closeTime: '23:59', description: 'جلسة طرب أصيلة للعزائم والسهرات العائلية.', tiers: [] }),
  s('service', 'DJ & Music', 'دي جي حفلات تخرج', 'perBooking', 300, { img: 'dj', capacity: 2, openTime: '15:00', closeTime: '23:59', description: 'دي جي مع إضاءة ومؤثرات وقائمة أغاني حسب الدفعة.', tiers: [tier('أساسية', 300, '4 ساعات', 'إضاءة'), tier('بلس', 450, '6 ساعات', 'إضاءة', 'آلة دخان')] }),
  s('service', 'Planning & Reception', 'منسق حفلات متكامل', 'perBooking', 600, { img: 'wedding', capacity: 2, openTime: '09:00', closeTime: '23:59', description: 'تخطيط وإدارة المناسبة من الفكرة حتى آخر ضيف.', tiers: [tier('يوم الحفل', 600, 'إدارة يوم الحفل'), tier('شامل', 1200, 'تخطيط شهر', 'إدارة الموردين', 'يوم الحفل')] }),
  s('service', 'Planning & Reception', 'مضيفات استقبال', 'perHour', 15, { img: 'conf', capacity: 10, openTime: '08:00', closeTime: '23:59', description: 'مضيفات ومضيفون بزي موحد للاستقبال والتسجيل والإرشاد.', tiers: [] }),
  s('service', 'Planning & Reception', 'خدمة صفّ السيارات (Valet)', 'perHour', 25, { img: 'hall', capacity: 4, openTime: '16:00', closeTime: '23:59', description: 'سائقون مرخّصون لصفّ سيارات الضيوف مع تأمين.', tiers: [] }),
  // قاعات
  s('venue', 'Wedding Halls', 'قاعة الماسة الكبرى', 'perBooking', 2800, { img: 'hall', capacity: 1, maxGuests: 700, openTime: '12:00', closeTime: '23:59', paymentDeadlineHours: 72, eventTypes: ['Wedding', 'Graduation', 'Other'], description: 'قاعة فخمة بثريات كريستال ومسرح كبير وقاعتين منفصلتين للرجال والنساء.', amenities: ['تكييف', 'مسرح', 'قسمان منفصلان', 'غرفة عروس', 'مواقف 200 سيارة'], tiers: [tier('القاعة', 2800, '6 ساعات'), tier('القاعة مع العشاء', 7500, '6 ساعات', 'بوفيه 500 شخص')], bookingTerms: 'دفعة 30% عند التأكيد، والإلغاء قبل أقل من 14 يوماً غير مسترد.' }),
  s('venue', 'Wedding Halls', 'قاعة الفيروز', 'perBooking', 1200, { img: 'wedding', capacity: 1, maxGuests: 250, openTime: '12:00', closeTime: '23:59', paymentDeadlineHours: 48, eventTypes: ['Wedding', 'Birthday', 'Other'], description: 'قاعة متوسطة بتصميم عصري للخطوبات والأعراس الصغيرة.', amenities: ['تكييف', 'إضاءة ديكور', 'غرفة عروس'], tiers: [], bookingTerms: 'الإلغاء قبل 7 أيام مسترد بالكامل.' }),
  s('venue', 'Wedding Halls', 'روف توب البلد', 'perHour', 200, { img: 'party', capacity: 1, maxGuests: 120, openTime: '16:00', closeTime: '23:59', paymentDeadlineHours: 24, eventTypes: ['Birthday', 'Graduation', 'Other'], description: 'سطح بإطلالة على وسط عمّان لحفلات أعياد الميلاد والسهرات.', amenities: ['إطلالة', 'جلسات', 'نظام صوت'], tiers: [] }),
  s('venue', 'Outdoor Gardens', 'مزرعة الريحان', 'perBooking', 900, { img: 'garden', capacity: 1, maxGuests: 300, openTime: '10:00', closeTime: '23:59', paymentDeadlineHours: 48, eventTypes: ['Wedding', 'Birthday', 'Other'], description: 'مزرعة بمسبح ومساحات خضراء وشاليه، مناسبة للأعراس الخارجية.', amenities: ['مسبح', 'شاليه', 'جلسات خارجية', 'إنارة', 'مواقف'], tiers: [tier('نهار', 900, '10 ص - 6 م'), tier('يوم كامل', 1400, '10 ص - 12 ل')] }),
  s('venue', 'Outdoor Gardens', 'حديقة البحيرة', 'perHour', 150, { img: 'garden', capacity: 1, maxGuests: 200, openTime: '15:00', closeTime: '23:00', paymentDeadlineHours: 24, description: 'حديقة على بحيرة صغيرة مع جسر خشبي للتصوير.', amenities: ['بحيرة', 'إنارة', 'منطقة أطفال'], tiers: [] }),
  s('venue', 'Conference Rooms', 'قاعة الابتكار للمؤتمرات', 'perHour', 120, { img: 'conf', capacity: 1, maxGuests: 180, openTime: '07:00', closeTime: '22:00', paymentDeadlineHours: 24, eventTypes: ['Conference', 'Exhibition'], description: 'قاعة مؤتمرات مجهزة بشاشات وترجمة فورية وبث مباشر.', amenities: ['شاشات', 'ترجمة فورية', 'إنترنت سريع', 'بث مباشر'], tiers: [tier('نصف يوم', 450, '4 ساعات', 'استراحة قهوة'), tier('يوم كامل', 800, '8 ساعات', 'استراحتان', 'غداء')] }),
  s('venue', 'Conference Rooms', 'غرفة اجتماعات تنفيذية', 'perHour', 35, { img: 'conf', capacity: 2, maxGuests: 20, openTime: '08:00', closeTime: '20:00', paymentDeadlineHours: 12, eventTypes: ['Conference', 'Other'], description: 'غرفة هادئة لاجتماعات مجالس الإدارة وورش العمل الصغيرة.', amenities: ['شاشة', 'سبورة', 'قهوة'], tiers: [] }),
  s('venue', 'Conference Rooms', 'صالة معارض متعددة الأغراض', 'perBooking', 1600, { img: 'conf', capacity: 1, maxGuests: 1000, openTime: '08:00', closeTime: '23:00', paymentDeadlineHours: 72, eventTypes: ['Exhibition', 'Conference', 'Other'], description: 'صالة 1500 م² بدون أعمدة للمعارض والأسواق والفعاليات الكبيرة.', amenities: ['تحميل وتنزيل', 'كهرباء ثلاثية', 'مواقف واسعة'], tiers: [] }),
  // تموين
  s('catering', 'Open Buffet', 'بوفيه غداء شركات', 'perPerson', 9, { img: 'buffet', capacity: 4, minOrder: 25, openTime: '10:00', closeTime: '18:00', description: 'غداء متكامل للمؤتمرات والاجتماعات مع توصيل وتقديم.', menu: [menu('اقتصادي', 9, 'أرز ودجاج', 'سلطة', 'عصير'), menu('تنفيذي', 15, 'مشاوي مشكلة', 'مقبلات', 'حلويات', 'مشروبات')], tiers: [] }),
  s('catering', 'Open Buffet', 'منسف للمناسبات', 'perPerson', 11, { img: 'buffet', capacity: 3, minOrder: 30, openTime: '09:00', closeTime: '22:00', description: 'منسف أردني بلحم بلدي وجميد كركي، يقدّم على السدور.', menu: [menu('لحم بلدي', 14, 'منسف لحم بلدي', 'لبن', 'شراك'), menu('دجاج', 8, 'منسف دجاج', 'لبن')], tiers: [] }),
  s('catering', 'Open Buffet', 'بوفيه إيطالي', 'perPerson', 16, { img: 'buffet', capacity: 2, minOrder: 20, openTime: '12:00', closeTime: '23:00', description: 'باستا وبيتزا حطب وسلطات إيطالية مع طاهٍ في الموقع.', menu: [menu('كلاسيك', 16, 'باستا', 'بيتزا', 'سلطة سيزر'), menu('بريميوم', 24, 'ريزوتو', 'بيتزا', 'تيراميسو', 'مشروبات')], tiers: [] }),
  s('catering', 'Open Buffet', 'محطة مشاوي حية', 'perPerson', 13, { img: 'grill', capacity: 2, minOrder: 40, openTime: '13:00', closeTime: '23:59', description: 'شيف مشاوي في الموقع مع كباب وشيش طاووق وريش.', menu: [menu('مشكل', 13, 'كباب', 'شيش', 'خبز', 'سلطات'), menu('ملكي', 20, 'ريش غنم', 'كباب', 'شيش', 'مقبلات')], tiers: [] }),
  s('catering', 'Sweets & Hospitality', 'كيك أعراس طبقات', 'perBooking', 180, { img: 'sweets', capacity: 3, openTime: '09:00', closeTime: '21:00', paymentDeadlineHours: 48, description: 'كيك طبقات حسب التصميم مع تذوق مسبق.', tiers: [tier('3 طبقات', 180, '100 شخص'), tier('5 طبقات', 320, '250 شخص', 'تصميم خاص')] }),
  s('catering', 'Sweets & Hospitality', 'ركن كنافة نابلسية', 'perPerson', 3, { img: 'sweets', capacity: 3, minOrder: 50, openTime: '12:00', closeTime: '23:59', description: 'كنافة ساخنة تحضّر أمام الضيوف مع معلم كنافة.', menu: [menu('كنافة', 3, 'كنافة ناعمة', 'كنافة خشنة')], tiers: [] }),
  s('catering', 'Sweets & Hospitality', 'ركن قهوة مختصة', 'perPerson', 4, { img: 'coffee', capacity: 2, minOrder: 30, openTime: '07:00', closeTime: '23:00', description: 'باريستا مع إسبريسو ولاتيه وقهوة عربية للمؤتمرات والحفلات.', menu: [menu('أساسي', 4, 'إسبريسو', 'أمريكانو', 'قهوة عربية'), menu('بلس', 6, 'لاتيه', 'كابتشينو', 'موكا', 'كوكيز')], tiers: [] }),
  s('catering', 'Sweets & Hospitality', 'صواني معمول وتمر', 'perBooking', 60, { img: 'sweets', capacity: 5, openTime: '08:00', closeTime: '20:00', description: 'معمول بالتمر والفستق وتمر مجدول للعزاء والأعياد.', tiers: [tier('صغيرة', 60, '100 قطعة'), tier('كبيرة', 110, '200 قطعة')] }),
];

// ---------------------------------------------------------------------
// الباقات: items تشير لأسماء العناصر (تُحوَّل لمعرّفات بعد الإضافة).
// ---------------------------------------------------------------------
const companyPackages = [
  { name: 'باقة عرس 200 ضيف', offerType: 'rent', eventType: 'Wedding', attendees: 200, price: 950, img: 'wedding', description: 'كراسي وطاولات وكوشة وإضاءة وصوت لعرس متكامل.', items: [['كرسي شيافاري خشبي', 200], ['طاولة مستطيلة 8 أشخاص', 25], ['كوشة عرس كاملة', 1], ['كشاف متحرك Moving Head', 6], ['ميكسر صوت رقمي 16 قناة', 1]] },
  { name: 'باقة مؤتمر 150 شخص', offerType: 'rent', eventType: 'Conference', attendees: 150, price: 620, img: 'conf', description: 'مسرح وشاشة وصوت ومنبر وكراسي مؤتمرات.', items: [['كرسي مؤتمرات مبطن', 150], ['مسرح متنقل 6×4 م', 1], ['بروجكتور 6000 لومن مع شاشة', 2], ['منبر خطابة زجاجي', 1], ['ميكروفون لاسلكي مزدوج', 2]] },
  { name: 'باقة حفلة حديقة', offerType: 'rent', eventType: 'Birthday', attendees: 80, price: 380, img: 'garden', description: 'خيمة شفافة وإنارة دافئة وطاولات كوكتيل.', items: [['خيمة شفافة 8×15', 1], ['سلاسل إنارة دافئة 50 م', 3], ['طاولة كوكتيل عالية', 10], ['كرسي كروس باك ريفي', 80]] },
  { name: 'باقة ديكور تخرج', offerType: 'sale', eventType: 'Graduation', attendees: 100, price: 420, img: 'party', description: 'أقواس بالونات وسنتر بيس وخلفية تصوير بشعار الدفعة.', items: [['أقواس بالونات', 2], ['سنتر بيس ورد طبيعي', 12], ['جدار خلفية للتصوير (Backdrop)', 1]] },
];
const providerPackages = [
  { name: 'عرس الحلم المتكامل', eventType: 'Wedding', attendees: 500, price: 9800, img: 'wedding', description: 'قاعة الماسة مع منسق وتصوير وزفة وكيك.', items: [['قاعة الماسة الكبرى', 1], ['منسق حفلات متكامل', 1], ['فرقة زفة أردنية', 1], ['كيك أعراس طبقات', 1], ['تصوير درون جوي', 4]] },
  { name: 'يوم مؤتمر جاهز', eventType: 'Conference', attendees: 150, price: 2900, img: 'conf', description: 'قاعة الابتكار ليوم كامل مع غداء وقهوة واستقبال وتصوير.', items: [['قاعة الابتكار للمؤتمرات', 8], ['بوفيه غداء شركات', 150], ['ركن قهوة مختصة', 150], ['مضيفات استقبال', 16], ['تغطية مؤتمرات وفعاليات شركات', 6]] },
  { name: 'حفلة تخرج في المزرعة', eventType: 'Graduation', attendees: 200, price: 3600, img: 'garden', description: 'مزرعة الريحان مع دي جي ومشاوي وكنافة.', items: [['مزرعة الريحان', 1], ['دي جي حفلات تخرج', 1], ['محطة مشاوي حية', 200], ['ركن كنافة نابلسية', 200]] },
  { name: 'خطوبة عائلية', eventType: 'Wedding', attendees: 120, price: 2100, img: 'party', description: 'قاعة الفيروز مع تصوير خطوبة وعود وحلويات.', items: [['قاعة الفيروز', 1], ['تصوير جلسة خطوبة', 1], ['عازف عود وغناء', 3], ['صواني معمول وتمر', 1]] },
];

// ---------------------------------------------------------------------
// التنفيذ
// ---------------------------------------------------------------------
const users = await getAll(api.users);
const company = findUser(users, companyEmail, 'Company');
const provider = findUser(users, providerEmail, 'ServiceProvider');
const deliveryIds = users.filter((u) => u.role === 'DeliveryCompany' && u.status === 'Approved').map((u) => u.id);
if (!deliveryIds.length) fail('لا توجد شركة توصيل معتمدة؛ المنتج يحتاج شركة توصيل واحدة على الأقل.');

const cats = await getAll(api.categories);
const catId = (nameEn, appliesTo) =>
  cats.find((c) => c.nameEn === nameEn && c.appliesTo === appliesTo)?.id ?? fail(`التصنيف غير موجود: ${nameEn} (${appliesTo})`);

const allProducts = await getAll(api.products);
const allServices = await getAll(api.services);
const allPackages = await getAll(api.packages);
const counts = { products: 0, services: 0, packages: 0, skipped: 0 };

const productIds = Object.fromEntries(allProducts.filter((x) => x.companyId === company.id).map((x) => [x.name, x.id]));
for (const [i, item] of products.entries()) {
  if (productIds[item.name]) { counts.skipped++; continue; }
  const rec = productRecord(item, i);
  productIds[item.name] = (await create(api.products, rec, `منتج: ${item.name}`)).id;
  counts.products++;
}

const serviceIds = Object.fromEntries(allServices.filter((x) => x.providerId === provider.id).map((x) => [x.name, x.id]));
for (const item of services) {
  if (serviceIds[item.name]) { counts.skipped++; continue; }
  serviceIds[item.name] = (await create(api.services, serviceRecord(item), `${item.type}: ${item.name}`)).id;
  counts.services++;
}

const ownedPackages = new Set(allPackages.map((x) => `${x.ownerId}|${x.name}`));
for (const [owner, role, list, ids, itemType] of [
  [company, 'Company', companyPackages, productIds, 'product'],
  [provider, 'ServiceProvider', providerPackages, serviceIds, 'service'],
]) {
  for (const pk of list) {
    if (ownedPackages.has(`${owner.id}|${pk.name}`)) { counts.skipped++; continue; }
    const { img: key, items, ...rest } = pk;
    await create(api.packages, {
      ...rest,
      ownerId: owner.id,
      ownerRole: role,
      images: pics(key, 2),
      items: items.map(([name, quantity]) => ({ itemType, itemId: ids[name] ?? fail(`عنصر الباقة غير موجود: ${name}`), name, quantity })),
      active: true,
      createdAt: now,
    }, `باقة: ${pk.name}`);
    counts.packages++;
  }
}

console.log(`\n${dryRun ? '[dry-run] ' : ''}أُضيف: ${counts.products} منتج، ${counts.services} خدمة/قاعة/تموين، ${counts.packages} باقة. تُخطّي ${counts.skipped} موجود مسبقاً.`);

// ---------------------------------------------------------------------
function productRecord(item, i) {
  const { cat, img: key, specifications, ...rest } = item;
  const clean = Object.fromEntries(Object.entries(rest).filter(([, v]) => v !== null && v !== undefined));
  return {
    ...clean,
    companyId: company.id,
    categoryId: catId(cat, 'product'),
    images: pics(key),
    specifications: specifications.map(([k, value]) => ({ key: k, value })),
    deliveryCompanyIds: deliveryIds,
    earlyReturnFeePercent: 10,
    soldQuantity: 0,
    rentalTerms: item.offerType !== 'sale' ? 'تُعاد القطع بحالتها، وأي تلف يُخصم من التأمين.' : undefined,
    qrCode: `SE-${company.id}-R${String(i + 1).padStart(2, '0')}`,
    ratingAvg: 0,
    ratingCount: 0,
    createdAt: now,
  };
}

function serviceRecord(item) {
  const { cat, img: key, ...rest } = item;
  return {
    paymentDeadlineHours: 24,
    ...rest,
    providerId: provider.id,
    categoryId: catId(cat, item.type),
    images: pics(key),
    coveredAreas: provider.business?.coveredAreas?.length ? provider.business.coveredAreas : ['عمّان'],
    workingDays: item.type === 'venue' ? ALL_WEEK : ALL_WEEK_BUT_FRIDAY,
    ratingAvg: 0,
    ratingCount: 0,
    createdAt: now,
  };
}

function findUser(list, email, role) {
  const u = list.find((x) => x.email?.toLowerCase() === email.toLowerCase());
  if (!u) fail(`لا يوجد حساب بالإيميل ${email}`);
  if (u.role !== role) fail(`الحساب ${email} دوره ${u.role}، والمطلوب ${role}.`);
  if (u.status !== 'Approved') console.warn(`تنبيه: الحساب ${email} حالته ${u.status}.`);
  return u;
}

async function getAll(url) {
  const res = await fetch(url);
  if (res.status === 404) return []; // MockAPI يرجع 404 للمورد الفارغ
  if (!res.ok) fail(`فشل جلب ${url}: ${res.status}`);
  return res.json();
}


async function create(url, body, label) {
  if (dryRun) {
    console.log(`+ ${label}`);
    if (args.print) console.log(JSON.stringify(body, null, 2));
    return { id: `dry-${fakeId++}` };
  }
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (res.ok) { console.log(`+ ${label}`); return res.json(); }
    if (res.status === 429 && attempt < 5) { await new Promise((r) => setTimeout(r, 1500 * attempt)); continue; }
    fail(`فشل إضافة ${label}: ${res.status} ${await res.text()}`);
  }
}

function readApiUrls() {
  const src = readFileSync(join(root, 'src', 'environments', 'environment.local.ts'), 'utf8');
  const block = src.slice(src.indexOf('api:'), src.indexOf('firebase:'));
  const urls = {};
  for (const m of block.matchAll(/(\w+):\s*(['"`])(.*?)\2/g)) urls[m[1]] = m[3];
  for (const key of ['users', 'categories', 'products', 'services', 'packages'])
    if (!urls[key]?.startsWith('https://')) fail(`رابط ${key} غير موجود في environment.local.ts`);
  return urls;
}

function parseArgs(list) {
  const out = {};
  for (let i = 0; i < list.length; i++) {
    if (!list[i].startsWith('--')) continue;
    const next = list[i + 1];
    out[list[i].slice(2)] = next && !next.startsWith('--') ? (i++, next) : true;
  }
  return out;
}

function fail(message) {
  console.error('خطأ: ' + message);
  process.exit(1);
}
