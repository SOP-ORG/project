// @ts-nocheck
/* eslint-disable */
// Text that is drawn INTO the 3D scene (LED screen, menus, badges, signs) follows the site language too.
// English strings are the keys; anything without an entry is drawn as written.
let current = 'en';
export const setSceneLang = l => { current = l === 'ar' ? 'ar' : 'en'; };
export const sceneLang = () => current;
export const isAr = () => current === 'ar';

const AR = {
  // LED screen (one per occasion)
  'Lina & Omar': 'لينا وعمر', 'Twelve June · The Garden Ballroom': '12 حزيران · قاعة الحديقة',
  'Future of Work Summit': 'قمة مستقبل العمل', 'Main stage · 09:30 Opening keynote': 'المسرح الرئيسي · 09:30 الكلمة الافتتاحية',
  'Happy 30th, Sara': 'سارة تكمل الثلاثين', 'Saturday night · Dress up': 'ليلة السبت · أناقة الحفل',
  'The Annual Gala': 'الحفل السنوي', 'An evening in support of the arts': 'أمسية لدعم الفنون',
  'Summer Long Table': 'مائدة الصيف الطويلة', 'Sunset supper · Olive grove': 'عشاء الغروب · بستان الزيتون',
  'LIVE': 'مباشر', 'Doors 20:00 · Main hall': 'فتح الأبواب 20:00 · القاعة الرئيسية',
  'Design Week Expo': 'معرض أسبوع التصميم', 'Hall B · 120 exhibitors': 'القاعة B · 120 عارضاً',
  'Class of 2027': 'دفعة 2027', 'Commencement dinner': 'حفل عشاء التخرج',
  // place cards, badges, roles
  'Amal': 'أمل', 'Daniel': 'دانيال', 'Noor': 'نور', 'Sami': 'سامي', 'Leila': 'ليلى', 'Omar': 'عمر', 'Hana': 'هنا', 'Karim': 'كريم', 'Rania': 'رانيا', 'Yousef': 'يوسف', 'Maya': 'مايا', 'Tariq': 'طارق',
  'Product': 'المنتج', 'Design': 'التصميم', 'Finance': 'المالية', 'Research': 'الأبحاث', 'Operations': 'العمليات', 'Strategy': 'الاستراتيجية', 'People': 'الموارد البشرية', 'Marketing': 'التسويق', 'Legal': 'القانونية', 'Sales': 'المبيعات',
  'Rami H.': 'رامي ح.', 'Aya K.': 'آية ك.', 'Jonas P.': 'يونس ب.', 'Lea M.': 'ليا م.', 'Karim S.': 'كريم س.', 'Mira D.': 'ميرا د.', 'Sam R.': 'سام ر.', 'Nadia F.': 'نادية ف.', 'Elias T.': 'إلياس ت.', 'Hind A.': 'هند ع.',
  'Visitor': 'زائر', 'ALL ACCESS': 'دخول شامل', 'Main hall': 'القاعة الرئيسية',
  // menu, set list, signs
  'Menu': 'قائمة الطعام', 'Burrata, heirloom tomato': 'بوراتا وطماطم بلدية', 'Sea bass, saffron beurre blanc': 'سمك القاروص بصلصة الزعفران', 'Rose & cardamom pavlova': 'بافلوفا الورد والهيل',
  'Set list': 'قائمة الأغاني', 'Opening': 'الافتتاح', 'Midnight drive': 'قيادة منتصف الليل', 'Silver lining': 'بصيص أمل', 'Encore': 'الختام',
  'Design Week': 'أسبوع التصميم', 'Hall B · Floor plan': 'القاعة B · مخطط الأرضية', 'Exhibitor': 'عارض', 'Hall B': 'القاعة B',
  'Rattiva': 'رتيفا', 'Say cheese': 'ابتسموا',
  // exhibition booths
  'Atelier Nord': 'أتيليه نورد', 'Furniture rental': 'تأجير أثاث', 'Lumen Audio': 'لومن أوديو', 'Sound & light hire': 'تأجير صوت وإضاءة', 'Saffron Table': 'مائدة الزعفران', 'Catering studio': 'استوديو ضيافة',
  'Frame & Field': 'إطار وحقل', 'Photo & film': 'تصوير وأفلام', 'Petal House': 'بيت البتلات', 'Floral design': 'تصميم زهور', 'Stagecraft': 'ستيج كرافت', 'Staging & sets': 'منصات وديكورات',
};
export const tr = s => (current === 'ar' ? (AR[s] ?? s) : s);
// Arabic glyphs need Arabic faces; the Latin ones have none, so canvases switch family per language
export const FONT = {
  serif: () => (current === 'ar' ? '"Noto Serif Arabic", "Libre Baskerville", serif' : '"Libre Baskerville", Georgia, serif'),
  sans: () => (current === 'ar' ? '"Noto Sans Arabic", Manrope, sans-serif' : 'Manrope, Helvetica, sans-serif'),
};
export const arabicFontLoads = () => ['700 40px "Noto Serif Arabic"', '400 40px "Noto Serif Arabic"', '500 30px "Noto Sans Arabic"', '700 30px "Noto Sans Arabic"', '400 30px "Noto Sans Arabic"'];
