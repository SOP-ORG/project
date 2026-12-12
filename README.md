<div align="center">

![Rattiva — Smart Events Platform](docs/assets/readme-banner.svg)

# رَتِّيفا | Rattiva

**من أول فكرة، إلى مناسبة جاهزة.**

منصة لتخطيط الفعاليات، وشراء وتأجير التجهيزات، وحجز الخدمات والقاعات والضيافة، وإدارة الطلبات والتوصيل بمساعدة الذكاء الاصطناعي.

![Angular](https://img.shields.io/badge/Angular-22.3-4C2030?style=flat-square&logo=angular)
![TypeScript](https://img.shields.io/badge/TypeScript-6.0-26232B?style=flat-square&logo=typescript&logoColor=white)
![Firebase](https://img.shields.io/badge/Firebase-Authentication-4C2030?style=flat-square&logo=firebase&logoColor=white)
![Stripe](https://img.shields.io/badge/Stripe-Sandbox-615C69?style=flat-square&logo=stripe&logoColor=white)
![Languages](https://img.shields.io/badge/Arabic%20%2F%20English-RTL%20%2F%20LTR-C5C9CE?style=flat-square&labelColor=26232B)

[البدء السريع](#quick-start) · [الميزات](#features) · [Workflows](#workflows) · [Stripe للفريق](#stripe) · [دليل المطور](#development) · [حدود النسخة](#limitations)

</div>

> **حالة المشروع:** تطبيق تدريبي متعدد الأدوار، بخدمات محلية وتجريبية. وجود ميزة في الواجهة لا يعني أن خدماتها الخارجية مضبوطة أو أنها معتمدة للإنتاج. Stripe هنا يعمل بمفاتيح اختبار، وMockAPI ليس قاعدة معاملات مالية إنتاجية. الدليل يصف الكود الحالي، ولا يدّعي اختبارات قبول شاملة لكل جهاز وخدمة وسيناريو.

**الاسم في الواجهة:** Rattiva / رتيفا. **اسم الحزمة ومشروع Angular:** `smart-events`. **آخر مراجعة:** 12 ديسمبر 2026.

<a id="contents"></a>

## المحتويات

1. [نظرة على المنصة](#overview)
2. [الأدوار والصلاحيات](#roles)
3. [الميزات بالتفصيل](#features)
4. [الذكاء الاصطناعي وريفا](#ai)
5. [رحلات العمل والمخططات](#workflows)
6. [القواعد المالية والتوفر](#business-rules)
7. [المعمارية والتقنيات](#architecture)
8. [البدء السريع](#quick-start)
9. [البيئة والخدمات والمنافذ](#configuration)
10. [تشغيل Stripe للفريق](#stripe)
11. [Ollama والبحث والصوت](#optional-services)
12. [البيانات الأولية والدليل الأردني](#data)
13. [خريطة الصفحات والمسارات](#routes)
14. [نموذج البيانات](#data-model)
15. [الهوية وإمكانية الوصول](#design)
16. [هيكل المشروع وقواعد التطوير](#development)
17. [الاختبارات والتحقق](#testing)
18. [البناء والاستضافة](#deployment)
19. [حل المشكلات](#troubleshooting)
20. [الأمان وحدود النسخة](#limitations)
21. [العمل الجماعي والمراجع والترخيص](#contributing)

<a id="overview"></a>

## 1. نظرة على المنصة

تجمع رتيفا العميل الذي يخطط ويشتري ويحجز، والجهات التي توفر المعدات والخدمات وتدير التنفيذ. ترتبط احتياجات الفعالية بطلبات فعلية، مع ميزانية وجدول وفريق وتواصل وتوصيل ضمن تجربة واحدة.

```mermaid
flowchart LR
    Customer["العميل"] --> Plan["تخطيط الفعالية"]
    Customer --> Market["التصفح والبحث"]
    Plan --> AI["مساعدة AI"]
    AI --> Market
    Market --> Equipment["شراء وتأجير معدات"]
    Market --> Services["خدمات وقاعات وضيافة"]
    Equipment --> Requests["طلبات وموافقات ودفع"]
    Services --> Requests
    Requests --> Execution["تنفيذ وتوصيل وإرجاع"]
    Execution --> Report["تقييم وتقارير"]
    classDef wine fill:#4C2030,color:#FFFFFF,stroke:#4C2030
    classDef light fill:#FCFCFD,color:#26232B,stroke:#C5C9CE
    classDef silver fill:#C5C9CE,color:#26232B,stroke:#847B89
    class Customer,Requests wine
    class Plan,Market,Equipment,Services,Execution light
    class AI,Report silver
```

### نوعان من المحتوى

| النوع                      | المصدر                                        | الاستخدام                                                            |
| -------------------------- | --------------------------------------------- | -------------------------------------------------------------------- |
| كتالوج حسابات المنصة       | الشركات والمزوّدون المعتمدون في بيانات التطبيق | سلة وطلبات شراء وتأجير وحجز ودفع ومتابعة وفق الصلاحيات               |
| الدليل الأردني `/discover` | معلومات تحريرية بمصادر من مواقع الجهات        | تصفح وبحث وتفاصيل وتواصل مع الجهة؛ لا ينشئ طلبًا أو دفعة داخل التطبيق |

وجود جهة حقيقية في الدليل لا يعني شراكة تجارية أو حسابًا مسجّلًا في رتيفا. الصور التوضيحية موسومة، والأسعار المنشورة تحتاج تأكيدًا مع صاحبها.

<a id="roles"></a>

## 2. الأدوار والصلاحيات

| الدور في الكود    | المستخدم     | البداية     | المسؤوليات                                                   |
| ----------------- | ------------ | ----------- | ------------------------------------------------------------ |
| `Customer`        | العميل       | `/me`       | الفعاليات والسلة والطلبات والحجوزات وRFQ والرسائل والتقييمات |
| `Company`         | شركة المعدات | `/company`  | المنتجات والمخزون والباقات والبيع والتأجير والعقود           |
| `ServiceProvider` | مزوّد الخدمة  | `/provider` | الخدمات والقاعات والضيافة والباقات والحجوزات                 |
| `DeliveryCompany` | شركة التوصيل | `/delivery` | مهام التوصيل والعمال ومناطق الخدمة ورسومها                   |
| `DeliveryWorker`  | عامل التوصيل | `/worker`   | مهام تناسب المركبة والاستلام والانطلاق وإثبات التسليم        |
| `Admin`           | مسؤول المنصة | `/admin`    | المستخدمون واعتماد الجهات والتصنيفات والرقابة والتقارير      |

- البريد وكلمة المرور عبر Firebase Authentication، مع سجل مقابل في مورد `users`.
- حالات الحساب: `Pending` و`Approved` و`Suspended` و`Rejected`، وصفحات لنتيجة المراجعة.
- عروض الجهات المعلقة أو غير المعتمدة لا تظهر في الكتالوج العام المعتمد.
- تسجيل عامل التوصيل من مسؤول شركة التوصيل؛ إنشاء حساب الأدمن ليس خيارًا عامًا يختاره الزائر.
- تسجيل الوجه واستعادة كلمة المرور وتغييرها موجودة؛ مسار الوجه يحتاج Face++ والكاميرا.
- المسارات تطبق `authGuard` و`statusGuard` و`roleGuard` حسب نوعها. هذه حواجز واجهة وليست تفويض خادم إنتاجي.

```mermaid
flowchart TD
    Register["هوية Firebase وسجل مستخدم"] --> Type{"نوع الحساب"}
    Type --> Customer["عميل وفق قواعد التسجيل"]
    Type --> Pending["جهة عمل قيد المراجعة"]
    Pending --> Review{"قرار الأدمن"}
    Review --> Approved["Approved: لوحة الجهة وظهور عروضها"]
    Review --> Rejected["Rejected: سبب الرفض"]
    Approved --> Suspended["Suspended: إيقاف الوصول المعتمد"]
    classDef wine fill:#4C2030,color:#FFFFFF,stroke:#4C2030
    classDef light fill:#FCFCFD,color:#26232B,stroke:#C5C9CE
    class Register,Approved wine
    class Type,Customer,Pending,Review,Rejected,Suspended light
```

<a id="features"></a>

## 3. الميزات بالتفصيل

### 3.1 الرئيسية وتجربة الاكتشاف

- هيرو تفاعلي ثلاثي الأبعاد لتجميع مشهد فعالية، مع خيارات المناسبة والتخطيط المبدئي.
- استكشاف حسب المناسبة، وروابط المعدات والخدمات والقاعات والضيافة والباقات.
- بحث وتمرير الاستعلام، وتبديل البيع والتأجير وأنواع الخدمات.
- دليل جهات أردنية وصفحات تفاصيل وروابط مصادر، ومعرض إلهام قابل للتنقل.
- كشف صور ودخول متتابع للبطاقات وانتقالات ورق ممزّق في محطات محددة، مع تقليل الحركة.
- فوتر بخريطة عمّان ثلاثية الأبعاد عند توفر WebGL والاتصال، وبدائل عند التعذر ونسب لمصادر الخريطة.

### 3.2 السوق والبحث

| المجال         | الإمكانيات                                                                              |
| -------------- | --------------------------------------------------------------------------------------- |
| المعدات        | بيع أو تأجير أو كلاهما؛ صور ومواصفات وحالة وكميات وأسعار يومية/أسبوعية/شهرية بحسب العرض |
| الخدمات        | وصف ونموذج تسعير وساعات وأيام عمل وتغطية وشروط                                          |
| القاعات        | سعة ومرافق ونوع مناسبة ومواعيد؛ فحص شروط المكان ووقت الحجز                              |
| الضيافة        | نماذج تسعير ومنها عدد الأشخاص، وحد أدنى للضيوف عند اشتراطه                              |
| البحث          | نص وفلاتر وترتيب بحسب الصفحة ونوع النتيجة؛ الدليل منفصل عن حسابات المنصة                |
| المقارنة       | حتى أربعة عناصر؛ كميات وفترات وتوفر وتكلفة وتجهيز وتوصيل عند توفر البيانات              |
| الباقات        | عناصر مجمعة وكميات وأسعار ومراجعة قبل الإرسال؛ `bundleId` لربط الطلبات الناتجة          |
| المفضلة        | منتجات وخدمات وباقات محفوظة في حساب العميل                                              |
| السلة المشتركة | رابط مشاركة واستيراد عناصر وفحصها؛ الوصول المعروض لمن يملك الرابط حسب الصفحة            |

التوفر النهائي يعاد فحصه عند الإجراءات المهمة. مشاهدة بطاقة أو اقتراح AI ليست حجزًا للمخزون.

### 3.3 تجربة العميل

- ملف شخصي وعناوين وموقع عند توفره، ومفضلة وصفحة لتقييمات العميل.
- سلة شراء وتأجير مجمعة حسب الشركة، بكميات وفترات وعنوان وتوصيل وتركيب.
- إنشاء طلبات ومتابعتها ومراجعة مهلة الدفع والعقد والمبالغ المستحقة.
- حجز خدمة أو قاعة أو ضيافة، وطلبات تعديل مدة أو تاريخ أو ضيوف بحسب السيناريو.
- رسائل مرتبطة بالطلب وتقييم بعد تحقق شروط الاستحقاق.
- إعادة تخطيط مناسبة سابقة عبر `/me/repeat` بمعطيات جديدة ومراجعة الاختيارات.
- RFQ لإنشاء طلب عرض ومقارنة عروض وتفاوض وقبول وتحويل إلى طلب.
- إشعارات وتتبع حالات التوصيل والإرجاع وإثباتاتهما.

### 3.4 شركة المعدات ومزوّد الخدمة

| الوظيفة                                     | الشركة | المزوّد |
| ------------------------------------------- | ------ | ------ |
| الملف التجاري والصور وبيانات التواصل        | نعم    | نعم    |
| المنتجات والكميات والمواصفات ووسائل التوصيل | نعم    | —      |
| الخدمات والقاعات والضيافة وساعات العمل      | —      | نعم    |
| الباقات واقتراحها بالـAI                    | نعم    | نعم    |
| شراء وتأجير وعقود وإرجاع                    | نعم    | —      |
| حجوزات ومقترحات تعديلها                     | —      | نعم    |
| تقويم التوفر والفرص السوقية وRFQ            | نعم    | نعم    |
| الرسائل والإحصاءات والتقارير والتصدير       | نعم    | نعم    |
| مساعدة النماذج والتسعير بالـAI              | نعم    | نعم    |

العمليات المؤثرة تعيد قراءة السجلات وتطبّق شروط الحالة والملكية. حذف عنصر له طلب مفتوح مرفوض وفق قواعد الخدمة.

### 3.5 العقود والمخزون والتوصيل

- حساب المتاح للبيع والتأجير من الكميات والطلبات الحاجزة.
- QR للتعريف بالمعدات والتسليم والإرجاع.
- عقد وشروط وتوقيع عميل قبل دفع التأجير، وتوقيع شركة وفحص حالة عند التسليم.
- صور وملاحظات إرجاع وتسوية تأمين وضرر وتأخير ومستحقات.
- شركات توصيل ومناطق ورسوم، ومركبات حسب حجم الحمولة.
- سجل حالات المهمة وأوقاتها، وإثبات تسليم وصورة تركيب عند اشتراطه.
- رحلة `delivery` للتسليم و`pickup` لاستلام الإرجاع.

### 3.6 إدارة الفعاليات والتعاون

لكل فعالية اسم ونوع وتاريخ ومكان وضيوف وميزانية ووصف، وسجل مستقل عن بقية الفعاليات.

| التبويب        | المحتوى                                                 |
| -------------- | ------------------------------------------------------- |
| `requirements` | احتياجات وكميات وتصنيفات واقتراحات AI وربط بطلبات فعلية |
| `chat`         | محادثة خاصة بأعضاء الفعالية بتحديث دوري                 |
| `team`         | أعضاء Viewer/Editor، ومهام ومسؤولون ومواعيد وإنجاز      |
| `schedule`     | فقرات وأوقات ومتحدثون ومسودة مولدة قابلة للمراجعة       |
| `budget`       | توزيع مخطط ومتابعة مالية من الطلبات المرتبطة            |
| `report`       | تقدم ومتطلبات وطلبات ومؤشرات ميزانية ودروس مستفادة      |

المالك يدير العمليات الحساسة والصلاحيات. المحرر يعدل ما تسمح به `edit`، والمشاهد يقرأ. السياسة في [`event-planning.service.ts`](src/app/core/services/event-planning.service.ts).

### 3.7 الإدارة والتواصل والتقارير

- مستخدمون وجهات واعتماد ورفض وإيقاف حسب القواعد.
- تصنيفات ومراجعة منتجات وخدمات وطلبات وحجوزات وفرص سوقية.
- رقابة تعليقات وتقييمات، ومؤشرات موردين محسوبة من بيانات متاحة.
- تصدير Excel، وPDF مباشر للنصوص المدعومة، وطباعة متصفح للمحتوى العربي مع حفظ PDF.
- إشعارات عبر Polling؛ الجرس كل 20 ثانية، وبعض المحادثات بدورات أقصر.
- تذكيرات وانتقالات حالات عند تشغيل التطبيق وقراءة البيانات؛ لا يُفترض عامل سحابي دائم.
- صفحة تواصل وFAQ. النموذج يستخدم `mailto:` وبريد الدعم الحالي تجريبي.

<a id="ai"></a>

## 4. الذكاء الاصطناعي وريفا

### 4.1 أدوات العميل

| الأداة              | المسار               | المدخلات والمخرجات                                                          |
| ------------------- | -------------------- | --------------------------------------------------------------------------- |
| مصمم الفعالية       | `/ai/designer`       | وصف وضيوف ونمط وميزانية وصورة اختيارية؛ مسودة مناطق واحتياجات وعناصر كتالوج |
| ماسح القاعة         | `/ai/room-scanner`   | صورة مكان؛ تحليل ومقترحات توزيع ومعاينة إرشادية                             |
| توزيع القاعة        | `/ai/layout`         | أبعاد ومناطق وممرات وطاولات؛ مخطط وتنبيه سعة                                |
| مخطط الميزانية      | `/ai/budget`         | بنود وكميات ومدد؛ توزيع وبدائل وربط بالفعالية                               |
| البحث بالصورة       | `/ai/visual-search`  | استخراج فئة وكلمات ومطابقة بعروض فعلية                                      |
| شراء أم تأجير؟      | `/ai/rent-or-buy`    | مدد وتكرار وتكاليف مدخلة؛ مقارنة ونقطة تعادل                                |
| محلل العقود والعروض | `/ai/contract`       | نص وبنود ومجاميع وشروط وتكاليف تحتاج مراجعة                                 |
| محلل الفعالية       | `/ai/analyzer`       | جاهزية ونواقص من بيانات الفعالية ومتطلباتها وطلباتها                        |
| مخطط المخاطر        | `/ai/risk`           | مخاطر وخطط بديلة ومهام؛ دون افتراض طقس حي                                   |
| مستشار الاستدامة    | `/ai/sustainability` | إعادة استخدام وتقليل هدر وتأجير وفق المعطيات                                |
| مساعد التوفر        | `/ai/availability`   | فترات وكميات وبدائل؛ يعتمد على قراءة الطلبات الفعلية                        |

مركز `/ai` محمي للعميل المعتمد. وظائف أخرى مدمجة بالنماذج واللوحات.

### 4.2 وظائف ذكية داخل الرحلات

| الوظيفة               | الموضع                   | حدود التنفيذ                                              |
| --------------------- | ------------------------ | --------------------------------------------------------- |
| اقتراح معدات          | المصمم ومتطلبات الفعالية | عناصر كتالوج وكميات مسودة؛ الحفظ والإضافة بإجراء المستخدم |
| مقارنة عروض           | المقارنة                 | حساب معايير وتوفر وتكلفة وشرح مزايا وفق البيانات          |
| مساعد التسوق والدعم   | الودجت والسوق            | تفسير طلب نصي/وسائط وروابط ومساعدة بسياق المنصة           |
| مساعد البائع          | نموذج المنتج             | اسم ووصف وتصنيف وكلمات ومواصفات من الصورة                 |
| تحسين صور             | محرر المنتج              | سطوع وتباين محلي وإزالة خلفية ومعاينة وتنزيل ورفع اختياري |
| فحص حالة المعدات      | الصور والإرجاع           | ملاحظات وثقة؛ خصم التأمين قرار بشري وقواعد مالية          |
| اقتراح باقة           | نماذج المالك             | عناصر من كتالوج المالك وكميات تراجع قبل الحفظ             |
| توليد جدول            | تبويب الجدول             | مسودة فقرات وفواصل ومتحدثين؛ حفظ منفصل                    |
| مستشار التسعير        | منتج أو خدمة             | مقارنة ومؤشرات من البيانات، وتطبيق اختياري                |
| بحث أسعار الأردن      | تسعير المنتج             | بحث خارجي ومبالغ JOD ووسيط وروابط؛ يحتاج خادم البحث       |
| قراءة فاتورة/احتياجات | مسارات المساعدة المدعومة | استخراج بنود مرشحة؛ لا يعتمد إجمالي النص ماليًا تلقائيًا    |
| تعبئة صوتية           | النماذج المدعومة         | كلام إلى نص أو حقول مسودة للمراجعة                        |
| تلخيص وتحليل          | تقارير ومراجعات ولوحات   | تلخيص البيانات وشرح نتائج محسوبة                          |

### 4.3 ريفا: المساعدة الصوتية

ريفا مرتبطة بدور المستخدم. تدعم للشركة والمزوّد والأدمن إجراءات مثل فتح نماذج ومراجعة عناصر معلقة وقبول أو رفض وحذف مسموح. الأفعال المؤثرة تمر بتأكيد في تجربة المساعد وتستخدم خدمات المنصة وقواعدها.

قراءة الصوت عبر TTS عند توفره، ثم صوت المتصفح عند التعذر. التعرف على الكلام يعتمد على دعم المتصفح والميكروفون. اللهجة وجودة الصوت تختلف حسب المزوّد والصوت والجهاز؛ لا يفترض تطابق التجربة بين المتصفحات.

### 4.4 قواعد المساعدة

- الأسعار والكميات والمجاميع والتوفر مصدرها بيانات التطبيق وحساباته، لا ثقة النموذج وحدها.
- مسودة AI لا تنشر منتجًا أو تنشئ طلبًا مدفوعًا تلقائيًا.
- تحليل العقد والصورة والتوزيع اقتراح للمراجعة، لا اعتماد قانوني أو هندسي أو سلامة.
- المعلومات الغائبة لا تصبح مؤكدة بسبب ظهورها في رد لغوي.
- جودة النموذج وسرعته تعتمد على اختيار Ollama والعتاد؛ اختبارات الوحدة لا تقيس الدقة على كل صورة ولهجة.

```mermaid
flowchart LR
    Input["نص أو صوت أو صورة"] --> Model["تحليل AI"]
    Model --> Validate["تحقق وتطبيع وربط بالكتالوج"]
    Data["أسعار وكميات وقواعد التطبيق"] --> Validate
    Validate --> Draft["مسودة أو اقتراح"]
    Draft --> Human{"مراجعة المستخدم"}
    Human -->|"اعتماد أو تعديل"| Service["خدمة التطبيق مع الصلاحيات"]
    Human -->|"رفض"| Stop["لا تغيير في الطلبات"]
    classDef wine fill:#4C2030,color:#FFFFFF,stroke:#4C2030
    classDef light fill:#FCFCFD,color:#26232B,stroke:#C5C9CE
    class Model,Validate wine
    class Input,Data,Draft,Human,Service,Stop light
```

<a id="workflows"></a>

## 5. رحلات العمل | Workflows

كل انتقال يخضع للملكية والحالة والوقت والتوفر والبيانات المطلوبة. المراجع التنفيذية: [`request.utils.ts`](src/app/core/utils/request.utils.ts) و[`request-flow.service.ts`](src/app/core/services/request-flow.service.ts).

### 5.1 شراء المعدات

الشراء المباشر يدخل مهلة الدفع حسب مسار الإرسال؛ ليس كل شراء بحاجة موافقة يدوية. مصفوفة الحالات تدعم كذلك معالجة سجلات `Pending` الموجودة.

```mermaid
flowchart LR
    Cart["سلة حسب الشركة"] --> Check["فحص كمية وعنوان وتوصيل وتركيب"]
    Check --> Awaiting["AwaitingPayment"]
    Awaiting --> Pay{"طريقة الدفع المتاحة"}
    Pay --> Paid["دفع إلكتروني: Confirmed مع paidAt"]
    Pay --> Cash["عند الاستلام: Confirmed دون paidAt"]
    Paid --> Deliver["Delivered"]
    Cash --> Collect["تحصيل وتوثيق المبلغ"]
    Collect --> Deliver
    Deliver --> Complete["Completed بعد تحقق السداد"]
    Awaiting --> Timeout["Expired عند انتهاء المهلة"]
    classDef wine fill:#4C2030,color:#FFFFFF,stroke:#4C2030
    classDef light fill:#FCFCFD,color:#26232B,stroke:#C5C9CE
    class Awaiting,Paid,Complete wine
    class Cart,Check,Pay,Cash,Collect,Deliver,Timeout light
```

### 5.2 التأجير والعقد والإرجاع

```mermaid
flowchart TD
    Pending["Pending: فترة وكمية"] --> Decision{"قرار الشركة بعد فحص التوفر"}
    Decision -->|"رفض"| Rejected["Rejected"]
    Decision -->|"قبول"| Awaiting["AwaitingPayment + مهلة وعقد"]
    Awaiting --> Sign["توقيع العميل"]
    Sign --> Paid["دفع وتأكيد: Confirmed"]
    Paid --> Checkout["QR وفحص وتوقيع شركة وتسليم"]
    Checkout --> Delivered["Delivered"]
    Delivered --> Return["استلام الإرجاع وفحص وصور"]
    Return --> Returned["Returned: تحرير الكمية"]
    Returned --> Settlement["حساب الضرر والتأخير والتأمين"]
    Settlement --> Due{"مستحق غير مدفوع؟"}
    Due -->|"نعم"| PayDue["سداد المستحق"]
    Due -->|"لا"| Complete["Completed"]
    PayDue --> Complete
    Awaiting --> Expired["Expired بانتهاء المهلة"]
    classDef wine fill:#4C2030,color:#FFFFFF,stroke:#4C2030
    classDef light fill:#FCFCFD,color:#26232B,stroke:#C5C9CE
    class Awaiting,Paid,Returned,Complete wine
    class Pending,Decision,Rejected,Sign,Checkout,Delivered,Return,Settlement,Due,PayDue,Expired light
```

`EarlyReturnRequested` توافق لسجلات قديمة فقط، وليس ميزة جديدة لطلب إرجاع مبكر.

### 5.3 حجز الخدمات والقاعات والضيافة

```mermaid
flowchart LR
    Pick["الخدمة والموعد والضيوف"] --> Pending["Pending"]
    Pending --> Review{"مراجعة المزوّد والتوفر"}
    Review -->|"رفض"| Rejected["Rejected"]
    Review -->|"قبول"| Awaiting["AwaitingPayment"]
    Awaiting --> Paid["Confirmed"]
    Paid --> Event["تنفيذ الموعد"]
    Event --> Completed["Completed بعد النهاية وشروط الإكمال"]
    Paid --> Change["تعديل عبر طلب منفصل حسب السياسة"]
    classDef wine fill:#4C2030,color:#FFFFFF,stroke:#4C2030
    classDef light fill:#FCFCFD,color:#26232B,stroke:#C5C9CE
    class Awaiting,Paid,Completed wine
    class Pick,Pending,Review,Rejected,Event,Change light
```

قد يكتمل الحجز تلقائيًا بعد ثلاثة أيام من نهايته عند تطبيق الانتقالات الكسولة؛ ليست وظيفة سحابية تعمل إذا أغلق التطبيق.

### 5.4 طلب عروض الأسعار | RFQ

```mermaid
flowchart LR
    Create["RFQ بمهلة وتفاصيل"] --> Open["Open"]
    Open --> Quotes["عروض من جهات مخوّلة"]
    Quotes --> Compare["مقارنة وتفاوض لكل عرض"]
    Compare --> Accept["قبول عرض صالح"]
    Accept --> Awarded["Awarded"]
    Awarded --> Convert["فحص التوفر ومنع التحويل المكرر"]
    Convert --> Request["Order أو Rental أو Booking"]
    Request --> Normal["دورة الطلب المعتادة"]
    classDef wine fill:#4C2030,color:#FFFFFF,stroke:#4C2030
    classDef light fill:#FCFCFD,color:#26232B,stroke:#C5C9CE
    class Open,Awarded,Request wine
    class Create,Quotes,Compare,Accept,Convert,Normal light
```

قبول العرض لا يعني دفعه، والتحويل لا يتجاوز التوفر أو صلاحية العرض والحساب.

### 5.5 التوصيل والإرجاع

```mermaid
flowchart LR
    Requested["Requested: شركات مرشحة"] --> Accepted["Accepted: شركة تقبل"]
    Accepted --> Assigned["Assigned: عامل ومركبة مناسبة"]
    Assigned --> PickedUp["PickedUp"]
    PickedUp --> OnTheWay["OnTheWay"]
    OnTheWay --> Delivered["Delivered + إثبات وتركيب عند اللزوم"]
    Delivered --> Pickup["للتأجير: مهمة pickup مستقلة عند طلبها"]
    classDef wine fill:#4C2030,color:#FFFFFF,stroke:#4C2030
    classDef light fill:#FCFCFD,color:#26232B,stroke:#C5C9CE
    class Accepted,Delivered wine
    class Requested,Assigned,PickedUp,OnTheWay,Pickup light
```

التتبع حالات وأوقات وإثباتات؛ ليس ادعاء تتبع GPS حي متواصل.

### 5.6 الفعالية من الفكرة للتقرير

```mermaid
flowchart TD
    Event["إنشاء فعالية"] --> Requirements["متطلبات وميزانية أولية"]
    Event --> Team["فريق وصلاحيات ومهام ومحادثة"]
    Requirements --> Find["بحث أو AI أو RFQ"]
    Find --> Requests["طلبات فعلية"]
    Requests --> Link["ربط الطلبات بالمتطلبات"]
    Team --> Schedule["جدول وتنفيذ"]
    Link --> Progress["مزامنة الاحتياجات والميزانية"]
    Schedule --> Report["تقرير ودروس مستفادة"]
    Progress --> Report
    classDef wine fill:#4C2030,color:#FFFFFF,stroke:#4C2030
    classDef light fill:#FCFCFD,color:#26232B,stroke:#C5C9CE
    class Event,Report wine
    class Requirements,Team,Find,Requests,Link,Schedule,Progress light
```

<a id="business-rules"></a>

## 6. القواعد المالية والتوفر

### 6.1 حجز الكمية والموعد

| الحالة                                       | تحجز؟                    | التفسير                                         |
| -------------------------------------------- | ------------------------ | ----------------------------------------------- |
| `Pending`                                    | لا                       | انتظار القرار لا يقفل المخزون وحده              |
| `AwaitingPayment`                            | نعم ما دامت المهلة صالحة | انتهاء المهلة يفحص حتى قبل تحديث الحالة المخزنة |
| `Confirmed`                                  | نعم                      | طلب مؤكد                                        |
| `Delivered`                                  | نعم في التأجير           | المعدات ما زالت خارج المتاح                     |
| `EarlyReturnRequested`                       | توافق قديم               | تعامل كتأجير قديم مفتوح                         |
| `Returned`                                   | لا                       | عادت الكمية وقد تبقى تسوية مالية                |
| `Completed / Rejected / Expired / Cancelled` | لا                       | حسب نوع الطلب وقواعده                           |

استخدم `holdsCapacity()` و`isOpen()` بدل تكرار قوائم الحالات في الصفحات.

### 6.2 التسعير

| العملية         | الحساب الأساسي                                                      |
| --------------- | ------------------------------------------------------------------- |
| شراء            | مجموع سعر الوحدة × الكمية + التركيب المختار + رسم التوصيل           |
| تأجير           | تكلفة المدة × الكمية + التأمين × الكمية + التوصيل + التركيب المطلوب |
| خدمة/قاعة/ضيافة | حسب `pricingModel` ووحدات الحجز والضيوف والمدة                      |
| التأخير         | أيام التأخير × غرامة اليوم × الكمية                                 |
| تسوية التأمين   | التأمين − خصم الضرر − التأخير؛ السالب يصبح مستحقًا                   |

- المدة شاملة البداية والنهاية؛ الشهر التسعيري 30 يومًا، مع قواعد تقريب عند غياب السعر اليومي.
- تحفظ `Rental.pricing` نسخة الأسعار كي لا يغير تعديل المنتج حساب التأجير القائم.
- خصم الضرر: دون ضرر `0%`، بسيط `25%`، متوسط `50%`، شديد `100%` من التأمين؛ غير الصفري يتطلب سببًا وصورًا.
- الدفع عند الاستلام للشراء فقط عندما يسمح به وضع التشغيل، ولا يسجل `paidAt` قبل توثيق التحصيل.
- وضع Stripe التجريبي له مساره؛ محرك Card/Wallet التقليدي لا يستخدم بدلًا منه عند تفعيل أعلام Stripe.
- المخزن المالي JOD. عملات العرض JOD وUSD وEUR وSAR وAED، بمعدلات ثابتة في [`currency.utils.ts`](src/app/core/utils/currency.utils.ts)، وليست أسعار صرف حية.
- توقيع العميل شرط قبل دفع التأجير، والإكمال يحتاج سداد المستحقات عند وجودها.
- مهلة الشراء المباشر الافتراضية 24 ساعة. سجلات شراء `Pending` لها انتهاء بعد 72 ساعة وفق المنطق الحالي. مهلة الموافقة لا تتجاوز بداية الحجز/التأجير، مع حد أدنى للوقت المتبقي.

المصادر: [`pricing.service.ts`](src/app/core/services/pricing.service.ts)، [`availability.service.ts`](src/app/core/services/availability.service.ts)، [`payment.service.ts`](src/app/core/services/payment.service.ts).

<a id="architecture"></a>

## 7. المعمارية والتقنيات

```mermaid
flowchart TB
    Browser["المتصفح: Angular وMaterial وSignals"] --> Auth["Firebase Authentication"]
    Browser --> API["خدمات API وقواعد التطبيق"]
    API --> Mock["MockAPI: 15 موردًا"]
    Browser --> Media["Cloudinary: رفع صور"]
    Browser --> Ollama["Ollama محلي: نص ورؤية"]
    Browser --> Proxy["Angular dev proxy"]
    Proxy --> Stripe["Node Stripe: 3001"]
    Proxy --> Price["Node price search: 3002"]
    Proxy --> Voice["Node TTS: 3003"]
    Proxy --> Face["Face++ API"]
    Stripe --> StripeAPI["Stripe Sandbox API"]
    Stripe --> Mock
    Listener["Stripe CLI listener"] --> Stripe
    StripeAPI --> Listener
    Price --> SearchAPI["Ollama Web Search"]
    Voice --> TTSAPI["Edge-TTS أو OpenAI TTS"]
    classDef wine fill:#4C2030,color:#FFFFFF,stroke:#4C2030
    classDef light fill:#FCFCFD,color:#26232B,stroke:#C5C9CE
    classDef silver fill:#C5C9CE,color:#26232B,stroke:#847B89
    class Browser,Proxy wine
    class API,Stripe,Price,Voice silver
    class Auth,Mock,Media,Ollama,Face,StripeAPI,Listener,SearchAPI,TTSAPI light
```

| الطبقة          | التقنية                                                  |
| --------------- | -------------------------------------------------------- |
| التطبيق         | Angular 22.3، Standalone، Signals، تحميل كسول، RxJS      |
| اللغة والواجهة  | TypeScript 6.0، Angular Material/CDK، SCSS               |
| الترجمة         | ngx-translate، العربية والإنجليزية، RTL/LTR              |
| الهوية          | Firebase Auth وAngularFire؛ Face++ لمسار الوجه التجريبي  |
| البيانات        | MockAPI وخدمات قواعد الأعمال، وسجلات Stripe محلية        |
| الصور           | Cloudinary، Canvas، إزالة الخلفية                        |
| المشاهد والحركة | Three.js، GSAP، CSS وWeb Animations حسب المكوّن           |
| الخرائط         | MapLibre GL وLeaflet بحسب الاستخدام                      |
| التقويم والرسوم | FullCalendar، Chart.js وng2-charts                       |
| المستندات       | xlsx، jsPDF وAutoTable، pdfjs، Signature Pad             |
| QR              | angularx-qrcode وZXing                                   |
| AI              | Ollama للنص والرؤية، وبحث ويب بخادم منفصل                |
| الصوت           | Web Speech API، Edge-TTS عبر Python، وOpenAI TTS اختياري |
| الخوادم         | Node.js ووحدات `.mjs`                                    |
| الاختبارات      | Vitest عبر Angular، وNode test runner للخادم             |

الإصدارات المقفلة في [`package-lock.json`](package-lock.json)، والمباشرة في [`package.json`](package.json).

<a id="quick-start"></a>

## 8. البدء السريع

### 8.1 المتطلبات

- Git وnpm.
- Node.js: `^22.22.3` أو `^24.15.0` أو `>=26.0.0` بحسب `engines` لحزم Angular المثبتة.
- `packageManager` يحدد `npm@12.2.3`؛ اتفقوا على نسخة فريق متوافقة واستخدموا lockfile.
- Firebase web مع Email/Password، وموارد MockAPI.
- Ollama وPython وStripe CLI متطلبات للميزات التابعة لها، وليست جميعها شرط فتح الصفحة الرئيسية.

### 8.2 الاستنساخ والاعتمادات

```powershell
git clone https://github.com/SOP-ORG/project.git
cd project
git switch osama-design
npm ci
```

`osama-design` فرع التصميم المشار إليه هنا؛ عند دمج العمل في فرع آخر استخدم الفرع المتفق عليه مع الفريق.

### 8.3 ملفات البيئة دون استبدال الموجود

```powershell
if (-not (Test-Path 'src/environments/environment.local.ts')) {
  Copy-Item 'src/environments/environment.local.example.ts' 'src/environments/environment.local.ts'
}
if (-not (Test-Path 'server/.env.local')) {
  Copy-Item 'server/.env.example' 'server/.env.local'
}
```

بديل Bash:

```bash
test -f src/environments/environment.local.ts || cp src/environments/environment.local.example.ts src/environments/environment.local.ts
test -f server/.env.local || cp server/.env.example server/.env.local
```

املأ القيم في المحرر محليًا. لا تنسخ مثالًا فوق إعداد فعلي موجود، وراجع أن الأمثلة نفسها خالية من الأسرار قبل مشاركتها.

### 8.4 إعداد التطبيق وتشغيله

1. عبّئ روابط `api` الخمسة عشر في `environment.local.ts`؛ يمكن توزيعها على أكثر من مشروع MockAPI.
2. عبّئ Firebase web المطابق لحسابات التطبيق وفعّل Email/Password.
3. اضبط Cloudinary للرفع، وOllama للـAI، وFace++ لمسار الوجه عند الحاجة.
4. يحتاج المستخدم سجل `users` يطابق `firebaseUid`؛ مصادقة Firebase وحدها لا تكفي إذا غاب سجل التطبيق.

```powershell
npm start
```

افتح [http://localhost:4200](http://localhost:4200). هذا تشغيل عادي مع dev proxy؛ **لا يفعّل Stripe primary تلقائيًا**.

لرحلة السوق أنشئ عميلًا وجهة عمل تجريبيين واعتمد الجهة من مسؤول النظام. لا توجد كلمة مرور أدمن عامة في هذا الدليل؛ صاحب بيانات الفريق يجهز حساب المسؤول.

<a id="configuration"></a>

## 9. البيئة والخدمات والمنافذ

### 9.1 ملفات الإعداد

| الملف                                                  | الغرض                    | التعامل                           |
| ------------------------------------------------------ | ------------------------ | --------------------------------- |
| `src/environments/environment.ts`                      | إعداد افتراضي بقيم بديلة | متتبع؛ لا بيانات خاصة             |
| `src/environments/environment.local.example.ts`        | مثال الواجهة             | placeholders فقط                  |
| `src/environments/environment.local.ts`                | إعداد جهاز المطور        | متجاهل في Git                     |
| `src/environments/environment.stripe-primary.local.ts` | يرث المحلي ويفعّل primary | متجاهل                            |
| `src/environments/environment.stripe-test.local.ts`    | بيانات Stripe المعزولة   | متجاهل                            |
| `server/.env.example`                                  | مثال خوادم               | placeholders فقط                  |
| `server/.env.stripe-team.example`                      | مثال Stripe للفريق       | راجع خلوه من أسرار فعلية          |
| `server/.env.local`                                    | مفاتيح الخوادم على جهازك | متجاهل                            |
| `proxy.conf.json`                                      | توجيه طلبات التطوير      | يقرأ عند بدء dev server           |
| `server/.data/`                                        | محاولات Stripe وfixtures | لا يرفع ولا يمسح أثناء محاولة دفع |

> ملف بيئة Angular المتجاهل يمنع رفع المصدر إلى Git لكنه **لا يخفي قيمه عن حزمة المتصفح**. أسرار الخدمات مكانها خادم موثوق، لا ملف يبنى داخل الواجهة.

### 9.2 المنافذ

| الخدمة                    | العنوان/المنفذ                    | التشغيل                                                     |
| ------------------------- | --------------------------------- | ----------------------------------------------------------- |
| Angular العادي            | `http://localhost:4200`           | `npm start`                                                 |
| Stripe primary frontend   | `http://localhost:4200`           | `npm run stripe:team:app`                                   |
| Stripe server             | `127.0.0.1:3001`                  | `npm run stripe:team:server` أو السكربت المباشر وفق الإعداد |
| Price search              | `127.0.0.1:3002`                  | `npm run price:server`                                      |
| TTS                       | `127.0.0.1:3003`                  | `npm run tts:server`                                        |
| Ollama                    | `http://localhost:11434/api/chat` | تطبيق Ollama                                                |
| واجهة Stripe المعزولة     | `http://localhost:4201`           | إعداد `stripe-test` وفق دليله                               |
| Auth Emulator للـfixtures | `9099`                            | وفق [دليل العزل](docs/STRIPE-LOCAL.md)                      |

الـproxy يشمل `/api/stripe/**` و`/api/price-search` و`/api/tts` و`/facepp`. تغييره يحتاج إعادة تشغيل Angular.

### 9.3 أثر الخدمات غير المضبوطة

| الخدمة           | الأثر                                                         |
| ---------------- | ------------------------------------------------------------- |
| Firebase/MockAPI | لا تكتمل الحسابات والطلبات؛ بعض المحتوى التحريري ثابت         |
| Ollama           | نتائج النموذج غير متاحة؛ تبقى أجزاء الحساب والتصفح حسب الشاشة |
| Cloudinary       | الرفع لا يكتمل؛ بعض أدوات الصور تسمح بالتنزيل المحلي          |
| Face++/الكاميرا  | مسار الوجه غير متاح؛ البريد وكلمة المرور مستقلان              |
| TTS              | الرجوع إلى صوت المتصفح عند دعمه                               |
| مفتاح بحث الويب  | بحث الأسعار الخارجي غير مضبوط؛ مستقل عن Ollama المحلي         |
| Stripe/listener  | رحلة الدفع غير مكتملة؛ نفذ الفحص وأكمل الإعداد                |
| WebGL/الخريطة    | بديل بحسب المكوّن                                              |

<a id="stripe"></a>

## 10. تشغيل Stripe للفريق

**المرجع التفصيلي:** [دليل Stripe العربي](docs/stripe-local-ar.md). يلزم تطابق الـSandbox والمفاتيح وCLI، وليس مجرد وجود كلمات `test` في المفاتيح.

### 10.1 أوضاع التشغيل

| الوضع            | الواجهة | بيانات التطبيق                 | الدفع                                               |
| ---------------- | ------- | ------------------------------ | --------------------------------------------------- |
| عادي             | `4200`  | `environment.local.ts`         | لا يفعّل primary وحده؛ Card/Wallet التقليديان محاكاة |
| `stripe-primary` | `4200`  | بيانات التطبيق الأساسية        | Sandbox؛ النجاح قد يعدل طلبات الفريق                |
| `stripe-test`    | `4201`  | معزولة أو fixtures حسب إعدادها | Sandbox مع سياسة العزل                              |

### 10.2 ما يجهزه مسؤول حساب الفريق

- اسم ومعرف الـSandbox المشترك، ودعوة الأعضاء المخوّلين إليه.
- زوج `pk_test` و`sk_test` متطابق عبر مشاركة خاصة؛ لا README أو commit أو لقطة شاشة.
- عميل ومنتجات وطلبات اختبار مستقلة لكل عضو.
- كل عضو يأخذ `whsec` من listener جهازه، ولا يستعير سر جهاز آخر.

### 10.3 الإعداد مرة واحدة

```powershell
npm run stripe:setup
stripe login
stripe login list
stripe switch
```

`stripe:setup` ينشئ الملفات الناقصة فقط. راجع البيئة المحلية وملف primary، ثم ضع القيم الخاصة في `server/.env.local`:

```dotenv
STRIPE_SECRET_KEY=sk_test_REPLACE_ME
STRIPE_PUBLISHABLE_KEY=pk_test_REPLACE_ME
STRIPE_WEBHOOK_SECRET=whsec_REPLACE_ME
```

هذه بدائل غير صالحة. املأ أول مفتاحين من الـSandbox المعتمد، والثالث من listener المحلي. لا تضع الأسرار في Angular.

### 10.4 ثلاث طرفيات مستقلة

**الأولى — listener:**

```powershell
npm run stripe:listen
```

انسخ `whsec` المعروض إلى ملف الخادم المحلي واترك الطرفية مفتوحة. يوجّه الأمر `checkout.session.completed` إلى `/api/stripe/webhook` على 3001.

**الثانية — الفحص والخادم:**

```powershell
npm run stripe:check
npm run stripe:team:server
```

**الثالثة — واجهة primary:**

```powershell
npm run stripe:team:app
```

أوقف Angular السابق على 4200 من طرفيته أولًا. استخدم `http://localhost:4200` تحديدًا.

### 10.5 التحقق والاختبار

```powershell
(Invoke-RestMethod 'http://localhost:4200/api/stripe/primary/config').configured
```

المتوقع `True` عند اكتمال الجاهزية الشكلية. لا يثبت ذلك صلاحية المفاتيح أو وصول webhook أو نجاح دفع فعلي.

على طلبك التجريبي المخصص فقط، اختر Stripe واستخدم `4242 4242 4242 4242` وتاريخًا مستقبليًا مثل `12/34` وCVC مثل `123`. تحقق من الجلسة في الـSandbox وwebhook وصفحة النجاح وحالة الطلب. [بطاقات اختبار Stripe](https://docs.stripe.com/testing).

```mermaid
sequenceDiagram
    participant Client as العميل
    participant UI as Angular
    participant Server as خادم Stripe
    participant Stripe as Stripe Sandbox
    participant CLI as Listener العضو
    participant DB as بيانات التطبيق
    Client->>UI: يفتح طلبه ويختار Stripe
    UI->>Server: quote/session مع Firebase token
    Server->>DB: فحص ملكية وحالة ومبلغ الطلب
    Server->>Stripe: إنشاء Checkout session اختبارية
    Stripe-->>UI: بيانات Checkout
    Client->>Stripe: إكمال Checkout ببطاقة الاختبار
    Stripe->>CLI: checkout.session.completed
    CLI->>Server: webhook بالتوقيع
    Server->>Stripe: تحقق ومعالجة حسب محرك الدفع
    Server->>DB: تثبيت النتيجة وآثارها
    UI->>Server: متابعة النتيجة والمصالحة
    Server-->>UI: الحالة للعرض
```

لا يدفع عضوان الطلب نفسه. سجل المحاولات محلي وليس قفلًا موزعًا. الاختبار لا ينقل مالًا حقيقيًا لكنه قد يعدل المخزون والتوصيل والإشعارات في primary. اتبع [بروتوكول الفريق](docs/stripe-local-ar.md).

<a id="optional-services"></a>

## 11. Ollama والبحث والصوت

### 11.1 Ollama للنص والرؤية

```powershell
ollama pull qwen2.5
ollama pull qwen2.5vl
```

الافتراضي في مثال البيئة:

```ts
ollama: {
  url: 'http://localhost:11434/api/chat',
  textModel: 'qwen2.5',
  visionModel: 'qwen2.5vl',
}
```

أسماء النماذج يجب أن تكون متوفرة على جهازك. عند الحاجة اضبط الأصل المسموح وأعد تشغيل Ollama:

```powershell
setx OLLAMA_ORIGINS "http://localhost:4200"
```

لا تشغل `ollama serve` مرة ثانية إذا كان التطبيق يعمل على نفس المنفذ. حجم النموذج والذاكرة يؤثران في الأداء. [وثائق Ollama](https://docs.ollama.com/quickstart).

### 11.2 البحث عن أسعار الأردن

خدمة ويب منفصلة عن الاستدلال المحلي. في `server/.env.local`:

```dotenv
OLLAMA_API_KEY=REPLACE_ME
PRICE_SEARCH_PORT=3002
```

```powershell
npm run price:server
```

الواجهة تستخدم `/api/price-search`. راجع نوع البيع والمدة والمواصفات وروابط المصدر قبل تطبيق اقتراح السعر؛ النتيجة ليست قائمة أسعار معتمدة. [تفاصيل الخدمة](docs/PRICE-SEARCH-LOCAL.md).

### 11.3 Edge-TTS

الافتراضي `TTS_PROVIDER=edge`. تجهيز Python على Windows:

```powershell
python -m venv server/.venv-tts
server/.venv-tts/Scripts/python.exe -m pip install -r server/requirements-tts.txt
```

في macOS/Linux المفسر `server/.venv-tts/bin/python` بدل مسار Windows. إعداد اختياري في ملف الخادم:

```dotenv
TTS_PROVIDER=edge
EDGE_TTS_VOICE_AR=ar-JO-SanaNeural
EDGE_TTS_VOICE_EN=en-US-JennyNeural
TTS_PORT=3003
TTS_APP_ORIGIN=http://localhost:4200
```

```powershell
npm run tts:server
```

يرسل Edge-TTS نص القراءة إلى Microsoft؛ ليس توليدًا محليًا بالكامل.

### 11.4 OpenAI TTS اختياريًا

```dotenv
TTS_PROVIDER=openai
OPENAI_API_KEY=REPLACE_ME
OPENAI_TTS_MODEL=gpt-4o-mini-tts
OPENAI_TTS_VOICE=coral
```

المفتاح في خادم الصوت فقط، ويلزم حساب وصلاحية ورصيد عند انطباقه. أعد تشغيل TTS بعد تغيير المتغيرات. التعذر يؤدي لمحاولة صوت المتصفح، لا ضمان توفر صوت معين.

فحص جاهزية دون توليد:

```powershell
(Invoke-RestMethod 'http://localhost:4200/api/tts').configured
(Invoke-RestMethod 'http://localhost:4200/api/price-search').configured
```

<a id="data"></a>

## 12. البيانات الأولية والدليل الأردني

### 12.1 تهيئة بيانات MockAPI

أنشئ شركة ومزوّدًا من التطبيق واعتمدهما. جهز شركة توصيل معتمدة للمنتجات التي تتطلبها؛ الكتالوج يستبعد منتجًا بلا شركات توصيل مهيأة.

```powershell
# استبدل المعرفات بحسابات موجودة؛ راجع dry-run أولًا.
node scripts/seed.mjs --company COMPANY_ID --provider PROVIDER_ID --dry-run
node scripts/seed.mjs --company COMPANY_ID --provider PROVIDER_ID
```

سكربت أوسع لحسابات الاختبار بعد إنشائها:

```powershell
node scripts/seed-test-accounts.mjs --dry-run
node scripts/seed-test-accounts.mjs --company-email company.test1@example.com --provider-email provider.test1@example.com
```

تقرأ السكربتات روابط البيئة، وتتحقق من الحسابات وتتجنب التكرار بالاسم لدى المالك وفق منطقها. التشغيل الفعلي يكتب في الموارد المحددة، وليس ملفًا محليًا افتراضيًا.

### 12.2 الدليل الأردني

حاليًا **27 مدخلًا**: 7 جهات، و8 منتجات/تجهيزات، و7 خدمات، و3 قاعات وخدمتا ضيافة.

| المرجع                                                                     | الغرض                                              |
| -------------------------------------------------------------------------- | -------------------------------------------------- |
| [`jordan-catalog.ts`](src/app/core/data/jordan-catalog.ts)                 | بيانات ثنائية اللغة ومصدر وتاريخ مراجعة وسعر منشور |
| [`jordan-catalog.utils.ts`](src/app/core/data/jordan-catalog.utils.ts)     | بحث وتصفية وتطبيع عربي                             |
| [`jordan-image-sources.json`](src/app/core/data/jordan-image-sources.json) | مصادر صور وملاحظات التوليد                         |
| [`discover/`](src/app/features/public/discover)                            | عرض وتفاصيل                                        |
| [توثيق الدليل](docs/jordan-catalog.md)                                     | حدود ومصادر                                        |

لإضافة مدخل: معرّف فريد ووصف باللغتين ومصدر رسمي وصورة موجودة وتحديد التوضيحي. لا تختلق مخزونًا أو تقييمًا أو شراكة. السعر تاريخي وقت المراجعة وليس بثًا حيًا.

<a id="routes"></a>

## 13. خريطة الصفحات والمسارات

المعاملات `:id` و`:kind` و`:userId` تستبدل بقيم حقيقية. المسارات العامة في التخطيط ليست كلها مفتوحة للزوار؛ كل Route يطبق حمايته.

### السوق والحساب والعميل

| المجموعة            | المسارات                                                                                |
| ------------------- | --------------------------------------------------------------------------------------- |
| الرئيسية والدليل    | `/`، `/discover`، `/discover/:id`                                                       |
| المعدات والمقارنة   | `/products`، `/products/:id`، `/compare`                                                |
| الخدمات             | `/services`، `/services/:id`، `/services/:id/book`                                      |
| القاعات             | `/venues`، `/venues/:id`، `/venues/:id/book`                                            |
| الضيافة             | `/catering`، `/catering/:id`، `/catering/:id/book`                                      |
| الشركات والباقات    | `/businesses`، `/businesses/:id`، `/packages`، `/packages/:id`، `/packages/:id/request` |
| البحث والتعريف      | `/search`، `/about`، `/powered-by`، `/contact`                                          |
| الهوية              | `/login`، `/register`، `/forgot-password`                                               |
| حالة الحساب         | `/account/pending`، `/account/rejected`، `/account/suspended`                           |
| السلة               | `/cart`، `/shared-cart/:userId`                                                         |
| إرسال ودفع          | `/checkout`، `/checkout/submitted`، `/pay/:kind/:id`، `/pay/success`                    |
| حساب العميل         | `/me`، `/me/profile`، `/me/addresses`، `/me/wishlist`، `/me/reviews`                    |
| شراء العميل         | `/me/orders`، `/me/orders/:id`                                                          |
| تأجير العميل        | `/me/rentals`، `/me/rentals/:id`                                                        |
| حجوزات العميل       | `/me/bookings`، `/me/bookings/:id`                                                      |
| RFQ وإعادة المناسبة | `/me/rfqs`، `/me/rfqs/new`، `/me/rfqs/:id`، `/me/repeat`                                |
| الرسائل             | `/me/messages`، `/me/notifications`، `/chat/:type/:id`                                  |
| الفعاليات           | `/events`، `/events/new`، `/events/:id/edit`، `/events/:id`                             |
| تبويبات الفعالية    | تحت `/events/:id/`: `requirements`، `chat`، `team`، `schedule`، `budget`، `report`      |
| AI                  | `/ai` والمسارات التفصيلية في [قسم الأدوات](#ai)                                         |

### اللوحات

| البداية     | المسارات الفرعية                                                                                                                                                                                                                             |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/company`  | `ai`، `profile`، `products`، `products/new`، `products/:id/edit`، `inventory`، `packages`، `packages/new`، `packages/:id/edit`، `orders`، `orders/:id`، `rentals`، `rentals/:id`، `calendar`، `opportunities`، `rfqs`، `messages`، `reports` |
| `/provider` | `ai`، `profile`، `services`، `services/new`، `services/:id/edit`، `packages`، `packages/new`، `packages/:id/edit`، `bookings`، `bookings/:id`، `calendar`، `opportunities`، `rfqs`، `messages`، `reports`                                    |
| `/delivery` | الجذر، `requests`، `workers`، `zones`، `profile`                                                                                                                                                                                             |
| `/worker`   | المهام في الجذر، `history`، `profile`                                                                                                                                                                                                        |
| `/admin`    | الجذر، `users`، `users/:id`، `businesses`، `categories`، `products`، `services`، `orders`، `bookings`، `opportunities`، `moderation`، `reports`، `profile`                                                                                   |

**غير مكتمل كصفحة مستقلة:** `/planner` مرتبط بـ`soon()` في المسارات الحالية، رغم وجود أدوات تخطيط فعلية في الفعاليات وAI. مسار `__preview/auth-truck` معاينة تطوير مشروطة بوضع التطوير.

المراجع: [`app.routes.ts`](src/app/app.routes.ts)، [`public.routes.ts`](src/app/features/public/public.routes.ts)، وملفات `*.routes.ts` في الميزات.

<a id="data-model"></a>

## 14. نموذج البيانات

النماذج في [`core/models/index.ts`](src/app/core/models/index.ts). الموارد ليست ضمان علاقات مرجعية أو معاملات ذرية من قاعدة SQL.

| المورد          | البيانات الأساسية                                       |
| --------------- | ------------------------------------------------------- |
| `users`         | هوية Firebase ودور وحالة وملف تجاري/عامل وعناوين ومفضلة |
| `categories`    | أسماء مترجمة ونوع منتج/خدمة/قاعة/ضيافة                  |
| `products`      | مالك وكميات وتسعير ومواصفات وصور وQR وتوصيل             |
| `services`      | مزوّد ونوع وأوقات وضيوف وتسعير وتغطية                    |
| `orders`        | بنود شراء وعميل وشركة وحالة ومبلغ وتوصيل                |
| `rentals`       | منتج وكمية وفترة وأسعار ثابتة وعقد وفحوص وتسوية         |
| `bookings`      | خدمة وموعد وضيوف وتسعير وتعديلات                        |
| `events`        | متطلبات وميزانية وفريق ومهام وجدول ومحادثة ودروس        |
| `reviews`       | تقييم وهدف وعميل وربط حسب السياسة                       |
| `comments`      | تعليقات وردود                                           |
| `messages`      | محادثات طلب أو عرض حسب نوع الخيط                        |
| `notifications` | مستلم ونوع ورابط ومعلمات وحالة قراءة                    |
| `packages`      | مالك وعناصر وأسعار وحالة عرض                            |
| `rfqs`          | طلب وعميل ومهلة وعروض مضمنة وإرساء                      |
| `deliveries`    | رحلة ومراجع طلبات وشركة وعامل وحالات وإثباتات           |

العلاقات التالية **مفاهيمية**؛ بعض العناصر مصفوفات داخل سجل، وليست موارد إضافية:

```mermaid
erDiagram
    USER ||--o{ PRODUCT : owns
    USER ||--o{ SERVICE : provides
    USER ||--o{ EVENT : plans
    USER ||--o{ ORDER : requests
    USER ||--o{ RENTAL : rents
    USER ||--o{ BOOKING : books
    USER ||--o{ RFQ : creates
    CATEGORY ||--o{ PRODUCT : classifies
    CATEGORY ||--o{ SERVICE : classifies
    PRODUCT ||--o{ RENTAL : referenced_by
    SERVICE ||--o{ BOOKING : referenced_by
    USER ||--o{ PACKAGE : publishes
    EVENT o|--o{ ORDER : links
    EVENT o|--o{ RENTAL : links
    EVENT o|--o{ BOOKING : links
    RFQ ||--o{ QUOTE : embeds
    EVENT ||--o{ TEAM_MEMBER : embeds
    EVENT ||--o{ SCHEDULE_ITEM : embeds
    USER ||--o{ NOTIFICATION : receives
    USER ||--o{ DELIVERY : customer
```

<a id="design"></a>

## 15. الهوية وإمكانية الوصول

![Rattiva brand palette](docs/assets/brand-palette.svg)

| اللون           | القيمة                | الدور                             |
| --------------- | --------------------- | --------------------------------- |
| Wine            | `#4C2030`             | الهوية والإجراءات والأسطح المميزة |
| Wine hover      | `#3B1724`             | تفاعل الإجراءات                   |
| Silver          | `#C5C9CE`             | ثانوي وتباين مع النبيذي           |
| Bright White    | `#FCFCFD`             | خلفية فاتحة واضحة                 |
| Ink             | `#26232B`             | نص أساسي                          |
| Muted           | `#615C69`             | نص ثانوي                          |
| Divider / focus | `#DBD8DE` / `#735373` | حدود وتركيز                       |

- المرجع [`DESIGN.md`](DESIGN.md)، و[`_brand-palette.scss`](src/styles/_brand-palette.scss)، و[`_themes.scss`](src/styles/_themes.scss).
- ترجمة في [`ar.json`](public/i18n/ar.json) و[`en.json`](public/i18n/en.json)، واتجاه يديره `LanguageService`.
- خصائص منطقية للتخطيط، وتجاوب وثيمان، وخطوط عرض وواجهة بحسب الموضع.
- تسميات وتركيز لوحة مفاتيح وحالات تحميل وفراغ وخطأ، وتقليل حركة في المكونات المعنية.
- لا تمثل هذه الخصائص شهادة WCAG؛ يحتاج كل مسار مراجعة بمحتواه وأدوات المساعدة والمتصفحات.
- [بيانات خريطة عمّان وإسنادها](src/app/shared/components/jordan-map/DATA.md).

مخططات README بصيغة Mermaid قابلة للعرض داخل GitHub. [توثيق GitHub للمخططات](https://docs.github.com/en/get-started/writing-on-github/working-with-advanced-formatting/creating-diagrams).

<a id="development"></a>

## 16. هيكل المشروع وقواعد التطوير

```text
project/
├── src/
│   ├── app/
│   │   ├── core/
│   │   │   ├── data/             # الدليل الأردني
│   │   │   ├── models/           # النماذج المشتركة
│   │   │   ├── guards/           # الهوية والحالة والدور والخروج
│   │   │   ├── http/             # سياق HTTP والمعترضات
│   │   │   ├── services/api/     # موارد MockAPI
│   │   │   ├── services/         # قواعد الطلب والمال والتوصيل وAI
│   │   │   └── utils/            # حسابات وتحويلات قابلة للاختبار
│   │   ├── features/
│   │   │   ├── public/           # الهوم والسوق والدليل
│   │   │   ├── auth/             # الهوية
│   │   │   ├── customer/         # السلة والإرسال والدفع والتكرار
│   │   │   ├── account/          # الملف والعناوين والمفضلة والتقييمات
│   │   │   ├── events/           # الفعاليات والتبويبات
│   │   │   ├── ai/               # أدوات العميل
│   │   │   ├── company/          # معدات ومخزون
│   │   │   ├── provider/         # خدمات وقاعات وضيافة
│   │   │   ├── owner/            # مشترك للجهات
│   │   │   ├── delivery/         # شركة وعامل التوصيل
│   │   │   ├── admin/            # الإدارة والرقابة
│   │   │   ├── requests/         # حالات وعقود وإرجاع
│   │   │   ├── rfq/              # عروض الأسعار
│   │   │   ├── chat/             # محادثات الطلبات
│   │   │   └── notifications/    # الإشعارات
│   │   ├── layouts/              # التخطيط العام واللوحات
│   │   └── shared/               # مكونات وPipes وتوجيهات
│   ├── environments/            # البيئة والأمثلة
│   └── styles/                  # الهوية والثيمات
├── public/i18n/                 # النصوص المترجمة
├── public/images/               # الأصول المحلية
├── server/                      # Stripe والبحث والصوت واختباراتها
├── scripts/                     # الإعداد والفحص وseed
├── docs/                        # التشغيل والتصميم والتدقيق
├── angular.json
├── proxy.conf.json
├── package.json
└── README.md
```

### قواعد التطوير

1. **النماذج:** عدّل `core/models/index.ts` مع مراجعة أثر الحقول على الخدمات والموارد.
2. **البيئة:** لا روابط موارد أو مفاتيح داخل مكونات الميزات؛ حدّث عقد البيئة وأمثلتها.
3. **البيانات:** `BaseApiService.patch()` يقرأ ثم يدمج ثم يحفظ كامل السجل. لا PUT جزئيًا يفقد حقولًا؛ هذا لا يمنع سباق جهازين.
4. **الحالات:** استخدم `assertTransition()` و`holdsCapacity()` و`isOpen()` والمنطق المركزي.
5. **التواريخ:** استخدم `todayLocal()` و`toLocalDateString()`، لا تقطع ISO لتحديد اليوم المحلي.
6. **المال:** `roundMoney()` للتخزين و`money` pipe للعرض، دون حساب مالي من نص AI.
7. **اللغات:** مفاتيح اللغتين معًا؛ للدليل التحريري نموذج ثنائي خاص. لا تترك لغة ناقصة.
8. **التصميم:** CSS tokens وخصائص منطقية، وفحص RTL والثيم الداكن والموبايل.
9. **Polling:** `silentContext()` عند الحاجة لمنع تحميل وتنبيهات متكررة.
10. **الحفظ المؤثر:** إعادة قراءة وفحص ملكية وحالة ومهلة؛ تعطيل الزر وحده لا يكفي.
11. **المسارات:** تحميل كسول وحماية مناسبة وحماية خروج للنماذج.
12. **الأصول:** مصدر وتحديد التوضيحي ومعالجة تعذر الصورة، دون نسب المولد إلى أعمال جهة حقيقية.

### أوامر npm الحالية

| الأمر                        | الوظيفة                                           |
| ---------------------------- | ------------------------------------------------- |
| `npm start`                  | Angular العادي                                    |
| `npm run ng -- <args>`       | تمرير أوامر Angular CLI                           |
| `npm run build`              | بناء production الافتراضي                         |
| `npm run watch`              | بناء development مع مراقبة                        |
| `npm test -- --watch=false`  | اختبارات Angular مرة واحدة                        |
| `npm run stripe:setup`       | إنشاء ملفات الفريق الناقصة دون استبدال            |
| `npm run stripe:check`       | فحص ملفات وشكل الإعداد دون إثبات اتصال مالي       |
| `npm run stripe:listen`      | listener لحدث Checkout                            |
| `npm run stripe:team:server` | خادم primary بإعداد الفريق                        |
| `npm run stripe:team:app`    | واجهة primary على 4200                            |
| `npm run stripe:server`      | تشغيل Stripe مباشرة حسب الإعداد                   |
| `npm run stripe:test`        | كل `server/*.test.mjs`؛ الاسم لا يقصره على Stripe |
| `npm run price:server`       | خادم البحث                                        |
| `npm run tts:server`         | خادم الصوت                                        |

<a id="testing"></a>

## 17. الاختبارات والتحقق

```powershell
npm test -- --watch=false
npm run stripe:test
npm run build
```

أمثلة تحقق موجه:

```powershell
npm test -- --watch=false --include=src/app/core/data/jordan-catalog.utils.spec.ts
npm test -- --watch=false --include=src/app/core/i18n-parity.spec.ts
```

| الطبقة            | أمثلة                                                               |
| ----------------- | ------------------------------------------------------------------- |
| الحسابات والقواعد | تسعير وتوفر وانتقالات وتسويات ومهل                                  |
| الخدمات           | طلبات وباقات وRFQ وتوصيل وصلاحيات وفق ملفات الاختبار                |
| الواجهة           | مكونات وصفحات ومدخلات وحالات محددة                                  |
| الترجمة           | تكافؤ مفاتيح اللغتين                                                |
| الدليل            | البحث والتطبيع وفصل البيع والتأجير وربط الجهات                      |
| الخادم            | فحص وتوقيع ومصالحة وحالات دفع ببدائل اختبار                         |
| قبول يدوي         | رحلات أدوار، كاميرا وصوت، RTL وثيمان وموبايل، مستندات وخدمات خارجية |

لا يوجد Workflow CI في `.github/workflows` عند مراجعة الدليل. شارات المقدمة تعريف بالتقنيات وليست إثبات CI. عدد الاختبارات يتغير؛ مرجع النجاح تشغيل نسخة الكود المعنية، وليس رقمًا ثابتًا في README.

الوحدات لا تثبت هوية Sandbox أو Checkout فعليًا أو دقة AI. الاختبار التشغيلي على بيانات مخصصة مع أصحابها.

<a id="deployment"></a>

## 18. البناء والاستضافة

```powershell
npm run build
```

المخرجات ضمن `dist/smart-events`، وأصول المتصفح داخل `browser` عند وجوده في بناء Angular. اتبع المسار المطبوع، ولا ترفع المصدر أو ملفات البيئة بدل المخرجات.

- dev server ليس مضيف إنتاج.
- SPA تحتاج توجيه الروابط غير الملفية إلى `index.html` حتى تعمل عند التحديث.
- `proxy.conf.json` للتطوير؛ استضافة ملفات ثابتة لا تشغّل Stripe أو البحث أو الصوت أو Face++ proxy.
- الخوادم الحالية تقيد origin محليًا؛ النشر العام يحتاج HTTPS وبنية وسياسات وصول وتفويض مناسبة.
- بناء `production` يستبدل البيئة بالملف المحلي؛ اسم الإعداد لا يغني عن مراجعة الأسرار في الحزمة.
- تحذيرات CSS وCommonJS قد لا تفشل البناء؛ راجعها والميزانيات.
- Live Stripe ليس تبديل مفاتيح فقط؛ الخادم الحالي يشترط مفاتيح اختبار.

<a id="troubleshooting"></a>

## 19. حل المشكلات

| العَرَض                          | ما تفحصه                                                            |
| ------------------------------ | ------------------------------------------------------------------- |
| `npm ci` يفشل                  | توافق Node/npm واتساق lockfile؛ لا تحذف القفل كحل أول               |
| Firebase غير مضبوط             | web config وتفعيل Email/Password وتطابق `firebaseUid`               |
| دخول بلا دور صحيح              | سجل `users` والدور والحالة، دون تجاوز الحماية من المتصفح            |
| كتالوج فارغ                    | اعتماد المالك والموارد والتصنيفات وشركات توصيل المنتجات             |
| Face++ يفشل                    | الإذن وعدد الوجوه والمفاتيح والحصة والـproxy وحدود الأمان           |
| AI لا يرد                      | Ollama والنماذج وCORS والذاكرة والمهلة                              |
| إزالة خلفية بطيئة              | تحميل نموذج/WASM أول مرة وقدرة الجهاز                               |
| رفع صور يفشل                   | Cloudinary cloud name وunsigned preset وسياساته                     |
| TTS/بحث غير مضبوط              | المزوّد والمتطلبات والمفتاح في الخادم وإعادة تشغيله                  |
| صوت أو ميكروفون غائب           | دعم المتصفح والأذونات وTTS؛ اختبر نصًا قصيرًا                         |
| Stripe غير متاح                | primary frontend والخادم وSandbox والمفاتيح وlistener والطلب الصالح |
| توقيع webhook مرفوض            | `whsec` للـlistener الجاري وساعة الجهاز وإعادة الخادم               |
| `configured: true` والدفع يفشل | الجاهزية شكلية؛ افحص صلاحية المفاتيح وSandbox والملكية والجلسة      |
| 502 أو `ECONNREFUSED`          | تشغيل الخادم والمنفذ الصحيح وإعادة Angular بعد proxy                |
| `EADDRINUSE`                   | اعرف مالك المنفذ وأوقف عمليتك القديمة فقط                           |
| مخزون غير متاح مع `Pending`    | طلبات حاجزة أخرى وفترة وكمية ومهلة؛ هذا الطلب وحده لا يحجز          |
| حجز لا يكتمل                   | نهاية الموعد وشروط الإكمال؛ التحديث التلقائي عند تحميل القوائم      |
| PDF عربي يفتح الطباعة          | المسار الحالي؛ اختر الحفظ PDF وراجع المعاينة والأذونات              |
| خريطة غائبة                    | WebGL والاتصال والمزوّد أو البديل                                    |
| صورة غير متاحة                 | المصدر والملف وسياسة المزوّد؛ لا رابط مؤقت من جهاز آخر               |

فحص منافذ Windows:

```powershell
Get-NetTCPConnection -State Listen -LocalPort 3001,3002,3003,4200 -ErrorAction SilentlyContinue |
  Select-Object LocalAddress,LocalPort,OwningProcess
```

لا تشارك رموز جلسات أو أسرار أو HAR كاملًا عند التشخيص.

<a id="limitations"></a>

## 20. الأمان وحدود النسخة

| المجال              | الموجود حاليًا                                                                  | ما يلزم قبل الإنتاج                                                |
| ------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------ |
| التخزين             | MockAPI ومنطق واسع في الواجهة                                                  | خادم موثوق وتفويض ومعاملات وقاعدة مناسبة                           |
| الصلاحيات           | Guards وفحوص خدمات التطبيق                                                     | فرض الدور والملكية والحالة على الخادم                              |
| الوجه وكلمات المرور | النموذج ومسار الوجه يتضمنان تخزين/مزامنة كلمة مرور في بيانات التطبيق التدريبية | إزالة هذا التصميم واعتماد مصادقة لا تحفظ كلمة المرور في سجلات عامة |
| Face++              | سر في إعداد Angular؛ تجاهل المصدر لا يمنع دخوله الحزمة                         | نقل النداء والسر إلى backend                                       |
| Stripe              | Sandbox وسجل محاولات محلي                                                      | تخزين موثوق وقفل موزع وwebhook ومصالحة إنتاجية                     |
| التزامن             | read-merge-PUT ليس معاملة ذرية                                                 | معاملات/إصدارات سجلات ومعالجة تنازع                                |
| primary             | قد يكتب على بيانات الفريق                                                      | فصل اختبارات وحسابات ومنتجات وطلبات                                |
| Card/Wallet         | محاكاة داخلية في الوضع العادي                                                  | ربط مالي معتمد أو تسمية واضحة للمحاكاة                             |
| التواصل             | `mailto:` وبريد تجريبي                                                         | قناة دعم فعلية وخادم إرسال عند الحاجة                              |
| AI                  | نتائج وتوزيع وتحليل بحاجة مراجعة                                               | تقييم واقعي ومصادر ورقابة وحدود استخدام                            |
| العملات             | معدلات عرض ثابتة                                                               | سياسة صرف وتسوية إذا احتاج المنتج بيانات حية                       |
| التوقيت             | Polling وانتقالات مع قراءة التطبيق                                             | خلفية مجدولة عند الحاجة لتشغيل مستقل                               |
| الأصول              | صور جهات ومصادر وصور مولدة                                                     | مراجعة الحقوق والموافقات قبل عرض عام                               |

### الأسرار والخصوصية

- لا ترفع ملفات البيئة الفعلية أو `server/.data` أو بيانات العملاء.
- لا تضع مفاتيح Stripe السرية أو `whsec` أو مفاتيح OpenAI/Ollama في `src` أو `public` أو README.
- `*.example` يحتوي placeholders فقط؛ راجع المحتوى وليس الاسم.
- Firebase web config ليس مفتاح خادم سريًا؛ هذا لا يغني عن قواعد البيانات والتفويض.
- نصوص الصوت والصور المرسلة لخدمة خارجية تخرج إلى مزودها؛ لا تفترض خصوصية محلية بالكامل.
- `.gitignore` لا يزيل سرًا من تاريخ Git؛ عالج الانكشاف ودوّر السر مع صاحبه عند وقوعه.
- العقود والتواقيع والهوية والصور ليست بيانات تجريبية عامة.

### حدود التدقيق

تقارير `docs/` مؤرخة وعلى نسخ سابقة؛ قد تصف نقصًا عالجه كود لاحق، مثل محادثة فريق الفعالية أو صفحة تقييمات العميل. طابق التقرير بالملف الحالي قبل إعلان اكتمال أو نقص. لا يدّعي هذا README ضمان دقة «100%» لنتائج AI أو لاختبارات قبول لم تنفذ.

<a id="contributing"></a>

## 21. العمل الجماعي والمراجع والترخيص

### Git workflow مقترح

```mermaid
flowchart LR
    Sync["تحديث البرانش المستهدف"] --> Branch["feature أو fix branch"]
    Branch --> Work["تعديل ضمن النطاق"]
    Work --> Verify["اختبارات وبناء ومراجعة مناسبة"]
    Verify --> Inspect["فحص diff والملفات والأسرار"]
    Inspect --> Commit["Commit واضح"]
    Commit --> PR["Pull Request ومراجعة"]
    PR --> Merge["دمج حسب سياسة المستودع"]
    classDef wine fill:#4C2030,color:#FFFFFF,stroke:#4C2030
    classDef light fill:#FCFCFD,color:#26232B,stroke:#C5C9CE
    class Verify,PR wine
    class Sync,Branch,Work,Inspect,Commit,Merge light
```

هذا مقترح؛ لا يفترض حماية branch أو CI أو مراجعات إجبارية مفعلة ما لم يؤكدها مسؤول المستودع.

```powershell
git status --short
git diff --check
git check-ignore server/.env.local src/environments/environment.local.ts src/environments/environment.stripe-primary.local.ts
```

راجع الملفات محليًا قبل commit. لا `git add -f` للإعدادات الخاصة، ولا ملفات بحث مؤقتة أو بناء أو أسرار فريق.

### مراجع المستودع

| المرجع                                                     | المحتوى                                      |
| ---------------------------------------------------------- | -------------------------------------------- |
| [Stripe العربي](docs/stripe-local-ar.md)                   | إعداد الفريق والمفاتيح وCLI والتحقق والأخطاء |
| [Stripe المحلي](docs/STRIPE-LOCAL.md)                      | العزل والـfixtures والأوضاع                  |
| [Stripe team setup](docs/STRIPE-TEAM-SETUP.md)             | مرجع تكميلي لـprimary                        |
| [بحث الأسعار](docs/PRICE-SEARCH-LOCAL.md)                  | الخادم ونتائج البحث                          |
| [الدليل الأردني](docs/jordan-catalog.md)                   | مصادر وصور وحدود المحتوى                     |
| [هوية رتيفا](DESIGN.md)                                    | الألوان وقواعد الواجهة                       |
| [الرئيسية](docs/design/home-cohesion.md)                   | تصميم وحركة الهوم                            |
| [خريطة عمّان](src/app/shared/components/jordan-map/DATA.md) | المزوّد والإسناد والبدائل                     |
| [تقدم AI](docs/AI-IMPLEMENTATION-PROGRESS.md)              | تنفيذ وحدود الحسابات                         |
| [تدقيق AI](docs/AI-READINESS-AUDIT.md)                     | أثر مراجعة مؤرخ                              |
| [مطابقة البريف](docs/BRIEF-31-FEATURE-AUDIT.md)            | مصفوفة تاريخية للميزات                       |
| [QA](docs/QA-REPORT-2026-12-11.md)                         | مراجعة حسب نسختها وتاريخها                   |

### وثائق الخدمات

- [Firebase Email/Password](https://firebase.google.com/docs/auth/web/password-auth)
- [Stripe API keys](https://docs.stripe.com/keys) و[بطاقات الاختبار](https://docs.stripe.com/testing)
- [Ollama](https://docs.ollama.com/quickstart)
- [Mermaid على GitHub](https://docs.github.com/en/get-started/writing-on-github/working-with-advanced-formatting/creating-diagrams)

### الترخيص ونسب الأصول

لا يوجد `LICENSE` عام في الجذر عند إعداد الدليل، والحزمة `private: true`. لا يفترض ترخيص MIT أو توزيع مفتوح؛ يحدد الفريق ترخيص المشروع قبل التوزيع. للمكتبات والصور والخرائط تراخيص وحقوق مستقلة، ووجود صور جهة لا يعني شراكة أو ملكية للمنصة.

[العودة إلى المحتويات](#contents)
