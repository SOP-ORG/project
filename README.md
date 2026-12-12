# منصة الفعاليات الذكية (SmartEvents)

Angular 22 (standalone + signals) · Angular Material · MockAPI · Firebase Auth · Face++ · Cloudinary · Ollama.

المرجع: «دليل تنفيذ منصة تخطيط الفعاليات الذكية» + «ملحق حل التعارضات والنواقص» (الملحق يتقدّم عند التعارض).

## Stripe محليًا للفريق

[دليل Stripe العربي خطوة بخطوة](docs/stripe-local-ar.md) — نفس Sandbox محمد، مفاتيح اختبار فقط، وwebhook listener مستقل لكل عضو.
ابدأ بـ `npm run stripe:setup`؛ يحافظ على الملفات المحلية الموجودة. التشغيل الموحّد يستخدم قاعدة بيانات التطبيق المشتركة، لذلك خصّص طلبات ومنتجات تجريبية لكل عضو كما يوضح الدليل.

## التشغيل لأول مرة

```bash
npm ci
cp src/environments/environment.local.example.ts src/environments/environment.local.ts
```

عبّئ في `environment.local.ts` روابط MockAPI ومفاتيح Firebase وFace++ وCloudinary.
هذا الملف في `.gitignore` ولا يُرفع أبداً. `environment.ts` يبقى بقيم `REPLACE_ME` فقط.

```bash
npm start          # ng serve على http://localhost:4200 (مع proxy.conf.json لـ Face++)
npm test           # Vitest
npm run build
```

### بيانات تجريبية (MockAPI)

1. سجّل من `/register` حساب **شركة معدات** وحساب **مزوّد خدمة**، وخذ رقم كل منهما (`id`) من مورد `users`.
2. شغّل السكربت. يضيف 10 تصنيفات و6 منتجات للشركة و6 خدمات وقاعات وتموين للمزوّد:

```bash
node scripts/seed.mjs --company <id> --provider <id> --dry-run   # يعرض ما سيُضاف فقط
node scripts/seed.mjs --company <id> --provider <id>
```

آمن للتكرار: لا يضيف ما هو موجود بنفس الاسم، ولا يحذف شيئاً. العناصر لا تظهر حتى يعتمد الأدمن الحسابين من `/admin/businesses`.

### Ollama (المساعد الذكي)

```bash
ollama pull qwen2.5
ollama pull qwen2.5vl
# اسمح للمتصفح بالوصول من localhost:4200
setx OLLAMA_ORIGINS "http://localhost:4200"   # Windows، ثم أعد تشغيل Ollama
```

## بنية المجلدات

```
src/app/
  core/         models, utils, http, services (api + منطق), guards, interceptors
  shared/       components, pipes, directives, validators, routing (soon())
  layouts/      PublicLayout, DashboardLayout
  features/     public, auth, company, provider, admin  (كل عضو في مجلد ميزته)
public/i18n/    ar.json, en.json
src/styles/     styles.scss, _themes.scss (متغيرات الألوان للوضعين)
```

## قواعد الفريق المختصرة

- **النماذج** في `core/models/index.ts` فقط. أي حقل جديد يُضاف هناك بطلب للعضو 1.
- **API**: كل مورد يرث `BaseApiService`. التعديل الجزئي عبر `patch()` (اقرأ ← ادمج ← اكتب)، ولا PUT جزئي أبداً.
- **الحالات**: استخدم `holdsCapacity()` و`isOpen()` من `status.utils.ts`، لا قوائم حالات محلية.
- **التواريخ**: `todayLocal()` و`toLocalDateString()`، لا `toISOString().slice(0,10)`.
- **المال**: `roundMoney()` عند التخزين، و`| money` عند العرض (يحوّل العملة تلقائياً).
- **النصوص**: كل نص مرئي مفتاح ترجمة في `ar.json` و`en.json` معاً.
- **الألوان**: متغيرات CSS من `_themes.scss` فقط، والاتجاه بخصائص منطقية (`margin-inline-start`...).
- **Polling**: مرّر `silentContext()` حتى لا يظهر شريط التحميل ولا Toast الخطأ.
- **المسارات**: كل صفحة غير مبنية تظهر بـ `soon('path', رقم_العضو)`. صاحبها يستبدل السطر بمكوّنه.

## الفروع

`main` محمي. كل عضو يعمل على `feature/<الميزة>` ويفتح Pull Request للمراجعة.
