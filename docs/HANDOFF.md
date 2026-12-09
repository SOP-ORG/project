# تسليم المشروع: منصة الفعاليات الذكية (SmartEvents)

> تحديث لاحق — 2026-12-10: نُفّذت إضافات AI بعد التسليم الأصلي أدناه. اقرأ [حالة إضافات الذكاء الاصطناعي](AI-IMPLEMENTATION-PROGRESS.md) لأماكن الميزات وحدود التحقق؛ أرقام الاختبارات وخطة المراحل في التسليم القديم لا تعبّر عن الحالة الحالية.
> قرار الرفع الحالي في [تدقيق المطابقة والجاهزية](AI-READINESS-AUDIT.md): اختبارات البناء ناجحة، لكن توجد نواقص وظيفية ومفاتيح خاصة منشورة يجب معالجتها قبل اعتماد الرفع العام.

> آخر تحديث: 2026-12-08. هذا الملف يشرح كل ما بُني حتى الآن، ومكان التوقف، وكيف تكمل.
> الملف المرافق `docs/CONTINUE-PROMPT.md` فيه Prompt جاهز تلصقه في Claude Code لتكمل من نفس النقطة.

---

## 1. الخلاصة في سطور

| البند | الحالة |
|---|---|
| المستودع | https://github.com/SOP-ORG/project |
| الفرع الافتراضي على GitHub | `FirstBranch` (فيه phase 1 و phase 2 مدموجتين) |
| **فرع العمل الحالي** | **`feature/phase-3`** → https://github.com/SOP-ORG/project/tree/feature/phase-3 |
| فتح PR (إن لم يُفتح بعد) | https://github.com/SOP-ORG/project/pull/new/feature/phase-3 (الـ base: `FirstBranch`) |
| Phase 1 (الأساس) | ✅ مدموجة (PR #1) |
| Phase 2 (المسار الأساسي) | ✅ مدموجة (PR #2) |
| **Phase 3 (الاكتمال)** | ✅ **الكود مكتمل** على `feature/phase-3`. باقي: تجربة جهة الشركة/المزوّد بالمتصفح + دمج الـ PR |
| Phase 4 (اللوحات والذكاء الاصطناعي) | ⏳ **هنا تبدأ** |
| Phase 5 (التلميع والعرض) | ⏳ لم تبدأ |
| الاختبارات | 156/156 ناجحة (Vitest) |
| الـ build | نظيف (`ng build --configuration development`) |

---

## 2. المراجع الأساسية (اطلبها من صاحب المشروع)

ملفان Word ليسا داخل المستودع، وهما **مصدر الحقيقة** لكل قرار:

1. `دليل تنفيذ منصة تخطيط الفعاليات الذكية.docx` (الدليل).
2. `ملحق حل التعارضات والنواقص.docx` (الملحق). **الملحق يتقدّم على الدليل عند التعارض.**

الكود يشير إليهما في التعليقات هكذا: `[الدليل: ...]` و `[ملحق §10]`. أي رقم قسم في هذا الملف يعني قسماً في الملحق.

نصيحة: حوّلهما إلى نص مرة واحدة (`pandoc -t plain file.docx -o guide.txt`) وضعهما في مجلد خارج المستودع حتى يقرأهما Claude بسرعة.

---

## 3. التقنيات

- **Angular 22.3** standalone + signals (`signal`, `computed`, `input()`, `@if`/`@for`, `withComponentInputBinding`).
- **Angular Material 22** + ثيم بمتغيرات CSS خاصة بالمشروع.
- **ngx-translate 18**: عربي (افتراضي، RTL) وإنجليزي. الملفات في `public/i18n/ar.json` و `en.json`.
- **MockAPI** كقاعدة بيانات (14 مورداً). لا منطق في الخادم: كل القواعد في Angular Services.
- **Firebase Auth** للدخول، و **Face++** للدخول بالوجه (عبر `proxy.conf.json`).
- **Cloudinary** لرفع الصور (لم يُعدّ بعد: القيم `REPLACE_ME`).
- **Ollama** محلياً للذكاء الاصطناعي (`qwen2.5`, `qwen2.5vl`) — لم يُستخدم بعد، هو عمل phase 4.
- مكتبات جاهزة في `package.json`: `chart.js` + `ng2-charts`، `jspdf` + `jspdf-autotable`، `xlsx`، `fullcalendar`، `angularx-qrcode`، `@zxing/ngx-scanner`، `signature_pad`، `@imgly/background-removal`.
- **Vitest 5** للاختبارات، **Prettier** للتنسيق، **TypeScript 6**.

---

## 4. التشغيل على جهاز جديد

```bash
git clone https://github.com/SOP-ORG/project.git
cd project
git switch feature/phase-3        # أو FirstBranch بعد دمج الـ PR
npm ci
cp src/environments/environment.local.example.ts src/environments/environment.local.ts
```

ثم عبّئ `src/environments/environment.local.ts` بالقيم الحقيقية: روابط MockAPI، ومفاتيح Firebase و Face++ و Cloudinary.

- **اطلب هذه القيم من صاحب المشروع بشكل خاص** (رسالة مباشرة)، ولا تضعها في أي ملف يُرفع.
- `environment.local.ts` موجود في `.gitignore`. الـ `angular.json` يستبدل `environment.ts` به في الـ build والتطوير (`fileReplacements`).
- `environment.ts` يبقى بقيم `REPLACE_ME` فقط.

الأوامر:

```bash
npm start                                  # http://localhost:4200
npx ng test --watch=false                  # كل الاختبارات مرة واحدة
npx ng build --configuration development   # التحقق من الـ build
npx tsc -p tsconfig.app.json --noEmit      # فحص الأنواع فقط (أسرع)
npx prettier --write <files>               # التنسيق قبل أي commit
```

### بيانات تجريبية

- السكربت `scripts/seed.mjs` يضيف تصنيفات ومنتجات وخدمات (آمن للتكرار، لا يحذف شيئاً). التفاصيل في `README.md`.
- توجد حسابات تجريبية جاهزة على MockAPI و Firebase الخاصين بالمشروع: **مزوّد خدمة معتمد** (رقمه في `users` هو 4) و**عميل** (رقمه 5). **اطلب بيانات الدخول من صاحب المشروع بشكل خاص.**
- لا يوجد حساب **شركة** تجريبي معتمد حتى الآن. أنشئ واحداً من `/register` واعتمده من `/admin/businesses` بحساب أدمن.
- MockAPI **مشترك** بين الفريق: لا تحذف بيانات، ولا تضف بيانات تجريبية كثيرة دون تنسيق.

---

## 5. بنية الكود

```
src/app/
  core/
    models/index.ts        كل الـ Models في ملف واحد (لا تعدّل حقلاً دون تنسيق)
    services/api/          خدمة لكل مورد، كلها ترث BaseApiService
    services/              منطق العمل (انظر القسم 7)
    utils/                 request.utils (FlowError، الانتقالات)، status.utils، date.utils، money.utils، currency.utils
    http/http-context.ts   silentContext()
    guards/, interceptors/
  shared/
    components/            empty-state, confirm-dialog, approve-dialog, qr-label, contract, cost-breakdown,
                           comments-section, image-uploader, notification-bell, navbar, user-menu ...
    pipes/                 money, localDate, statusLabel, categoryName, timeAgo, countdown
    validators/index.ts    futureDateValidator, timeRangeValidator, ...
    routing/coming-soon.route.ts   soon('path', رقم_العضو) لصفحة لم تُبنَ
  layouts/                 PublicLayout, DashboardLayout
  features/
    public/        الرئيسية، الكتالوج، الباقات العامة، public.routes.ts (فيه مسارات العميل والفعاليات وRFQ)
    auth/          الدخول (بالبريد والوجه) والتسجيل
    customer/      السلة، Checkout، الدفع الوهمي
    requests/      قائمة الطلبات الموحدة للعميل والمالك + نوافذ التأجير (تسليم، إرجاع، إرجاع مبكر) + نافذة التقييم
    owner/         مشترك بين الشركة والمزوّد: الباقات، listing-form.scss، owner-list.scss
    company/       المنتجات، المخزون، company.routes.ts
    provider/      الخدمات، provider.routes.ts
    admin/         اعتماد الشركات والمزوّدين، admin.routes.ts
    chat/          المحادثة وصندوق الرسائل
    events/        الفعاليات + tabs/ (الاحتياجات، الفريق، الجدول، الميزانية، التقرير)
    rfq/           طلبات عروض الأسعار (العميل + المورّد + نافذة التحويل)
public/i18n/       ar.json, en.json
src/styles/        styles.scss, _themes.scss (كل الألوان هنا فقط)
scripts/seed.mjs   البيانات التجريبية
```

---

## 6. قواعد يجب الالتزام بها (مطبّقة في كل الكود)

1. **التعديل على MockAPI** عبر `BaseApiService.patch(id, changes, check?)`: يقرأ السجل الحالي، ينفّذ `check(current)` (ارمِ `FlowError` لرفض العملية)، ثم يكتب السجل كاملاً بـ PUT. لا PUT جزئي أبداً. نمط شائع: املأ `changes` داخل `check` بناءً على النسخة الحالية.
2. **الأخطاء المتوقعة** بـ `new FlowError('CODE')`. الواجهة تعرضها بـ `toast.error(flowErrorKey(err))` → مفتاح `errors.flow.CODE`. كل كود جديد يُضاف إلى `FlowErrorCode` في `request.utils.ts` وإلى ملفي الترجمة.
3. **الحالات**: استخدم `holdsCapacity()` و `isOpen()` و `assertTransition()`، لا قوائم حالات محلية.
4. **التواريخ**: `todayLocal()`، `addDays()`، `daysInclusive()`... من `date.utils.ts`. ممنوع `toISOString().slice(0,10)` (يعطي يوم UTC).
5. **المال**: `roundMoney()` و `sumMoney()` و `allocateProportionally()` (فرق التقريب على آخر حصة) عند الحساب، و `| money` عند العرض.
6. **النصوص**: كل نص مرئي مفتاح ترجمة في **الملفين معاً**. انتبه لأسماء المعاملات: `validation.minLength` يأخذ `{n}`، و `validation.futureDate` يأخذ `{min}`.
7. **الألوان**: متغيرات `_themes.scss` فقط (`--bg`, `--surface`, `--text`, `--muted`, `--border`, `--primary`, `--success`, `--danger`, `--info`, `--warning` ونسخها `-soft` (ومنها `--primary-soft`), `--radius`). لا ألوان مباشرة ولا `--mat-sys-*`. الاتجاه بخصائص منطقية (`margin-inline-start`, `text-align: start`).
8. **الطلبات الصامتة** (Polling، قراءات الخلفية، صفحات تعرض "غير موجود" بنفسها): مرّر `{ context: silentContext() }` حتى لا يظهر Toast الخطأ العام.
9. **الصفحات غير المبنية** تظهر بـ `soon('path', رقم)`. عند بنائها استبدل السطر بالمسار الحقيقي.
10. **نماذج الإدخال الطويلة** تطبّق `HasUnsavedChanges` ويُضاف `canDeactivate: [unsavedChangesGuard]` على مسارها.
11. **الإشعارات**: `NotificationService.send(userId, type, link, params)`. العنوان والنص مفاتيح `notifications.<type>.title/body`، و `params.result` يختار نصاً بديلاً `body_<result>`.
12. **الأسرار**: لا تُرفع أبداً. `environment.local.ts` في `.gitignore`.

---

## 7. ما بُني في Phase 3 بالتفصيل

بُنيت على دفعات. كل دفعة فيها Service (منطق + اختبارات) ثم صفحات ثم ترجمة.

### الدفعة 1: دورة التأجير (ملحق §7)
- الإرجاع المبكر (من `Delivered` فقط): العميل يطلب ويرى الاسترداد المتوقع (`EarlyReturnRequested`). المدة تُحسب حتى `requestedReturnDate` لا تاريخ الاستلام الفعلي. إن لم يسلّم حتى ذلك التاريخ تلغي الشركة الطلب ويعود `Delivered`.
- استلام الإرجاع وتسوية التأمين: درجة الضرر، خصم، غرامة تأخير (أيام التأخير × السعر اليومي من النسخة الثابتة `pricing`)، و `amountDue` إن تجاوز التأمين، ودفعه قبل الإكمال.
- العقد الرقمي: يُنشأ عند الانتقال إلى `AwaitingPayment` بشروط الشركة (`rentalTerms`)، ويوقّعه العميل (`signature_pad`) قبل الدفع.
- QR: ملصقات المنتجات، والمسح عند التسليم والإرجاع (`delivery-dialog`, `return-dialog`).
- الملفات: `core/services/request-flow.service.ts`, `payment.service.ts`, `features/requests/rental-dialogs/*`, `shared/components/contract`, `shared/components/qr-label`.

### الدفعة 2: الإشعارات والدردشة (ملحق §8، §12)
- `ChatService`: المحادثات بـ `threadType` + `threadId`. للـ RFQ: `threadId = rfqId_businessId` (عزل المورّدين).
- اقتراح تعديل الحجز داخل الدردشة: **العميل يختار نوع التعديل يدوياً حالياً** (`ExtendDuration`, `ChangeGuests`, `ChangeDate`, `Cancel`)، والمالك يطبّقه بزر بعد فحص التوفّر والسعر (`BookingChangeService`). **تحليل النص بـ Ollama لم يُبنَ** (phase 4)، وحقل `aiSuggestion` في الرسالة جاهز له.
- `NotificationFeedService`: Polling للإشعارات، والتذكيرات تُنشأ عند الدخول (موعد الإرجاع، الدفع، اقتراب الفعالية).
- الملفات: `chat.service.ts`, `booking-change.service.ts`, `notification-feed.service.ts`, `features/chat/*`, `shared/components/notification-bell`.

### الدفعة 3: التقييمات والتعليقات
- تقييم بعد اكتمال الطلب فقط (المنتج/الخدمة + المورّد)، ومنع التكرار. التعليقات مع ردود وإعجابات.
- الملفات: `review.service.ts`, `comment.service.ts`, `features/requests/review-dialog`, `shared/components/comments-section`.

### الدفعة 4: المنتجات والمخزون والخدمات
- الشركة: قائمة المنتجات، نموذج المنتج (أقسام: أساسي، تسعير حسب نوع العرض، مخزون، مواصفات، صور)، صفحة المخزون مع "المخزون المنخفض فقط" و QR.
- المزوّد: قائمة ونموذج الخدمات (خدمة، قاعة، تموين، باقات داخلية `tiers`، ساعات العمل، `paymentDeadlineHours`).
- الملفات: `listing.service.ts`, `features/company/products|inventory`, `features/provider/services`, `features/owner/listing-form.scss`.

### الدفعة 4b: الباقات (ملحق §9)
- الباقة تتحول عند طلبها إلى طلبات عادية تحمل `bundleId` واحداً و `packageId`. **الكتلة نوع واحد دائماً**: باقة بيع → Order واحد، باقة تأجير → Rental لكل بند، باقة مزوّد → Booking لكل خدمة.
- الموافقة والرفض والإلغاء والتوقيع والدفع تُطبَّق على الكتلة كلها، وكل الأعضاء تُفحص قبل أي كتابة.
- التسعير: بيع = سعر الباقة يوزَّع بنسبة الأسعار العادية؛ تأجير = النسبة (السعر ÷ مجموع السعر اليومي × الكمية) تُطبَّق على تكلفة التأجير؛ مزوّد = السعر الإجمالي يوزَّع بنسبة التكاليف. رسم توصيل واحد للكتلة = أعلى رسم، على أول طلب (ملحق §4.3).
- `PackageService.createBundle(pkg, customerId, input, { links, exact })` عامة ويستخدمها الـ RFQ أيضاً. `rollback()` يلغي ما أُنشئ إن فشل الباقي.
- الصفحات: `/packages`, `/packages/:id`, `/packages/:id/request`، وإدارة الباقات في `/company/packages` و `/provider/packages`.

### الدفعة 5: الفعاليات (ملحق §11)
- الصلاحيات (`eventRole`, `canDo`): `edit` (الاحتياجات والمهام والجدول) = المالك والمحرر؛ `manage` (الميزانية والفريق والحذف) و `link` (ربط الطلبات) = المالك فقط.
- الدعوة بالبريد لحساب **عميل** فقط، مع رسائل واضحة للبريد غير الموجود أو لشركة أو مكرر.
- حالة الاحتياج تتبع طلبه: `Linked` ← `Done` عند التأكيد ← تعود `Needed` وتُفك إن رُفض الطلب أو انتهى أو أُلغي (`syncRequirements` عند كل فتح). التقسيم بالكمية لأن الاحتياج يرتبط بطلب واحد.
- الميزانية (`eventBudget`): الملتزم به = المؤكد وما بعده دون التأمين وبعد الاستردادات؛ المعلّق (Pending + AwaitingPayment) منفصل؛ التأمين المسترد رقم مستقل.
- تذكير `EventReminder` قبل 3 أيام ثم يوم.
- الحالة مشتركة بين اللوحة وتبويباتها عبر `EventContext` (يُوفَّر في `EventDetailsPage`).
- المسارات: `/events`, `/events/new`, `/events/:id/edit`, `/events/:id/{requirements,team,schedule,budget,report}`.
- الملفات: `event-planning.service.ts`, `features/events/*`.

### الدفعة 5b: طلبات عروض الأسعار RFQ (ملحق §10)
- العميل: `/me/rfqs`, `/me/rfqs/new` (ربط اختياري بفعالية)، `/me/rfqs/:id` (مقارنة العروض، الأرخص، تجاوز الميزانية، دردشة، قبول).
- المورّد: `/company/rfqs` و `/provider/rfqs` (نفس الصفحة `OpenRfqsPage`): المفتوحة وعروضي، عرض واحد لكل مورّد يُعدَّل طالما الطلب مفتوح، للحسابات المعتمدة فقط.
- الإغلاق الكسول بعد يوم `deadline`. القبول مسموح في Open أو Closed إن لم تنتهِ `validUntil`. القبول → Awarded، والبقية Rejected، مع `QuoteAccepted` و `QuoteRejected` (فقط لمن كان ينتظر).
- الفائز: «تحويل إلى طلب» (نافذة: البنود، التواريخ، العنوان، مهلة الدفع) أو «اعتذار» (يعود Closed وتعود العروض الأخرى قابلة للقبول، ويُشعَر العميل).
- التحويل: `createBundle` بسعر العرض (`exact`) ثم `RequestFlowService.approve` على الكتلة (فحص التوفّر، المهلة، العقد، إشعار `RequestApproved`) فتصل إلى `AwaitingPayment`. إن فشل التوفّر تُلغى الطلبات المنشأة (`cancelReason: 'bundleFailed'`).
- الملفات: `rfq.service.ts` (+ spec)، `features/rfq/*`.

---

### الدفعة 6: دورة التوصيل (شركات التوصيل والعمال)

- **أدوار جديدة:** `DeliveryCompany` (تسجيل ذاتي ويحتاج اعتماد الأدمن) و`DeliveryWorker` (تنشئه شركة التوصيل بحساب دخول، حالته Approved مباشرة). اللوحات: `/delivery` (الرئيسية، `requests`، `workers`، `zones`، `profile`) و`/worker` (مهامي، `history`).
- **مورد MockAPI جديد اسمه `deliveries`:** يجب إنشاؤه يدوياً (نفس نمط بقية الموارد) وإضافة مفتاحه `api.deliveries` في `environment.local.ts` (الأمثلة في `environment.local.example.ts`).
- **المناطق والرسوم:** `business.deliveryZones: {city, fee}[]` لكل شركة توصيل. مدينة العنوان `Address.city` (قائمة `JORDAN_CITIES` في `delivery.utils.ts`) تحدد الشركات المتاحة ورسمها. الرسم يُدفع مرة لكل رحلة.
- **المنتج:** `deliveryFee` أُلغي. صارت `deliveryCompanyIds` (واحدة على الأقل، وإلا يُرفض الحفظ ويُخفى المنتج القديم من الكتالوج) و`setupFee` لكل وحدة (0 أو غائب = لا تركيب). التركيب إجباري ومشمول في التأجير، واختياري للعميل في البيع، ويُنفَّذ بواسطة عامل التوصيل عند التسليم.
- **الاختيار:** العميل يختار شركة لكل شحنة عند الدفع (شحنة = مجموعة طلبات شركة واحدة، أو تأجير واحد). المسموح = تقاطع شركات كل المنتجات. الباقة والـ RFQ: شركة واحدة مشتركة ورحلة واحدة، والرسم على أول طلب. المكوّن المشترك `DeliveryPickerComponent`.
- **المسار بعد الدفع:** `PaymentService` ينشئ `Delivery` بحالة Requested. ثم شركة التوصيل: قبول أو رفض بسبب إلزامي ← تعيين عامل ← العامل: استلام من المالك ← في الطريق ← تسليم (يستدعي `RequestFlowService.markDelivered`، وللتأجير توقيع وفحص حالة، وللدفع عند الاستلام يسجّل النقد). زر «تم التسليم» عند المالك أُزيل.
- **الرفض:** للعميل 24 ساعة (`RESELECT_HOURS`) ليختار شركة بديلة (فرق الرسم يُدفع أو يُرد، والشركة التي رفضت تُستبعد). بعد المهلة (فحص كسول عند التحميل) يُلغى الطلب ويُرد كامل المبلغ.
- **الإرجاع:** المالك يطلب «استلام المعدات» فتُنشأ مهمة `pickup` للشركة نفسها بحالة Accepted ورسم 0 (الرسم يغطي الذهاب والإياب). العامل يستلم من العميل ويسلّم للمالك، ثم `receiveReturn` كما كان.
- **عمال التوصيل:** `WorkerService.create` ينشئ حساب Firebase عبر تطبيق ثانوي حتى لا تُسجَّل الشركة خروجاً، ثم سجل `users`، ويحذف الحساب إن فشل الحفظ. الإيقاف = `status: 'Suspended'` و`worker.active=false`، ويُرفض إن كان لدى العامل مهام جارية.
- **بيانات قديمة:** قرار صاحب المشروع: تُحذف كل الطلبات والتأجيرات الحالية في MockAPI ليعمل الجميع على النظام الجديد (لم يُنفَّذ بعد وقت كتابة هذا). المنتجات القديمة تحتاج اختيار شركات توصيل لتظهر.

## 8. قرارات تفسيرية وحدود معروفة

راجعها مع الفريق إن خالفت فهمكم للدليل:

1. **سعر عرض RFQ** = سعر البنود فقط. رسم التوصيل (واحد للكتلة، ملحق §4.3) والتأمين المسترد يُضافان فوقه. الملحق يقول "الإجمالي = سعر العرض" في §10 ويذكر كتل RFQ في §4.3، فاخترنا هذا الجمع بينهما. تغييره صغير في `quoteExactSale` و `quoteExactRent` (`package.service.ts`).
2. **تحويل RFQ** يُنشئ الطلبات `Pending` ثم يمرّرها فوراً بالموافقة إلى `AwaitingPayment` (لحظة قصيرة في Pending)، حتى تُعاد كل قواعد الموافقة بدل تكرارها.
3. باقة المزوّد وتحويل RFQ للمزوّد: **كل الخدمات بنفس التاريخ والوقت**.
4. دفع الكتلة قد يبقى جزئياً إن انقطعت الشبكة في منتصفه (لا معاملات في MockAPI).
5. باقة بيع بكمية أكبر من 1: سعر الوحدة مقرّب، والإجمالي دقيق.
6. "تقييم واحد لكل كتلة" مطبّق في الواجهة فقط.
7. صلاحيات الفعاليات تُفحص في الواجهة وداخل `mutate` بعد إعادة القراءة، لكن MockAPI بلا خادم، فمن يعرف الـ API يستطيع تجاوزها. مقبول لمشروع تدريبي.
8. فقرات الجدول الزمني بلا معرّف: الحذف يطابق كل الحقول ويحذف أول تطابق.
9. **لم يُجرَّب في المتصفح**: صفحات الشركة والمزوّد (المنتجات، المخزون، الخدمات، الباقات، RFQ ونافذة التحويل)، وتبويبات الفعالية على فعالية حقيقية. منطقها مغطى باختبارات، لكن الواجهة لم تُفحص بحساب شركة أو مزوّد.

---

## 9. مهام معلّقة خارج الكود

- [ ] **تغيير المفاتيح (عاجل):** الـ commit `1167a61` في الفرع `feature/phase-2-core-flow` على GitHub فيه `environment.local.ts` بمفاتيح حقيقية. الفرع الجديد `feature/phase-3` نظيف، لكن المفاتيح القديمة مكشوفة ويجب تغييرها (Face++ وغيرها) ثم وضع الجديدة في `environment.local.ts`.
- [ ] إعداد Cloudinary (Upload Preset من نوع Unsigned) وتعبئة `cloudName` و `uploadPreset`.
- [ ] فتح الـ PR من `feature/phase-3` إلى `FirstBranch` إن لم يُفتح، ثم مراجعته ودمجه.
- [ ] تجربة شاملة بالمتصفح لجهة الشركة والمزوّد (القسم 8، البند 9).
- [ ] بعد الدمج: الفرعان `feature/phase-3-completion` (محلي عند صاحب المشروع) و `feature/phase-2-core-flow` لم يعد لهما حاجة. حذفهما قرار صاحب المشروع.
- [ ] `README.md` يقول إن `main` هو الفرع المحمي، لكن الفرع الافتراضي الآن `FirstBranch`. حدّث الـ README حين يتفق الفريق.

---

## 10. ما التالي: Phase 4 (اللوحات والذكاء الاصطناعي)

من خطة الدليل: «الإحصائيات والتقارير والتصدير» + «ميزات الذكاء الاصطناعي، بدءاً بالخمس الأهم».

### 10.1 اللوحات والتقارير (كلها `soon()` حالياً)
| المسار | المكوّن في الدليل |
|---|---|
| `/company`, `/provider` (الرئيسية) | `CompanyHomePage`, `ProviderHomePage` |
| `/company/reports`, `/provider/reports` | `BusinessReportsPage` (مشتركة) |
| `/admin` (الرئيسية) | `AdminHomePage` |
| `/admin/reports` | `AdminReportsPage` |
| — | `StatsService`: درجة جودة المورّد = مزيج متوسط التقييم ونسبة المكتمل ونسبة الرفض (الميزة 29) |
| تصدير | PDF بـ `jspdf` + `jspdf-autotable`، Excel بـ `xlsx`، الرسوم بـ `ng2-charts` |

### 10.2 الذكاء الاصطناعي: الخمس الأهم أولاً
1. **مساعد التسوق**: زر عائم في كل الصفحات (`AiAssistantWidget`) ← تصنيفات وفلاتر ← بطاقات منتجات ← السلة.
2. **تحليل الدردشة**: Ollama يحلل رسالة العميل إلى `{ intent, params }` بالـ schema في الدليل، ويحفظها في `aiSuggestion`. الواجهة والتطبيق جاهزان (`BookingChangeService`)؛ المطلوب استبدال الاختيار اليدوي بالتحليل التلقائي.
3. **ماسح القاعة**: `/ai/room-scanner`، صورة ← نوع المكان + مواضع مقترحة، معاينة مرسومة على Canvas.
4. **مساعد البائع**: في نموذج المنتج، صورة ← اسم ووصف وتصنيف ومواصفات للمراجعة (السعر لا يقترحه).
5. **مخطط الميزانية**: `/ai/budget` + تبويب الميزانية في الفعالية ← نسب توزيع وبدائل أرخص، وحفظها في الفعالية.

البقية (الميزات 1–21 في جدول الدليل) بعد هذه الخمس. البنية المطلوبة أولاً: `AiService` (عميل Ollama مع JSON schema) و `/ai` (`AiHubPage`).

### 10.3 صفحات غير مسندة لمرحلة في الخطة (ما زالت `soon()` أو غير موجودة)
- العامة: `/businesses`, `/businesses/:id`, `/search`, `/about`, `/contact`, `/planner`.
- العميل: `/me` (الرئيسية)، `/me/wishlist`, `/me/profile`, `/me/addresses`, `/me/reviews`, `/me/notifications`, `/compare` (غير موجودة كمسارات بعد).
- الشركة والمزوّد: `profile`, `calendar`.
- الأدمن: `users`, `categories`, `products`, `services`, `orders`, `bookings`, `moderation`.

قرّروا كفريق متى تُبنى. الدليل يوزّعها على الأعضاء (جدول «توزيع العمل على الفريق»).

### 10.4 Phase 5 (للعلم)
مراجعة كل الصفحات بالعربية والإنجليزية، الوضعين المضيء والداكن، الهاتف، Validation كل نموذج، وسيناريو العرض.

---

## 11. سجل الـ commits على `feature/phase-3`

```
77310da feat(rfq): Add price requests with quotes, award and conversion
7e4597b feat(phase-3): Add rentals, chat, reviews, catalog, packages and events
9762c17 test                     (README + scripts/seed.mjs)
93c150b fix(flow): Harden cart, payment and suspension against partial failures
2ca5e64 Merge pull request #2 ... (FirstBranch)
```

صيغة رسائل الـ commit المتبعة: `type(scope): Subject` (أنواع: feat, fix, ref, test, docs, chore, style).
