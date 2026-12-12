/** شكل ملفات البيئة. أي مفتاح جديد يُضاف هنا وفي الملفين environment.ts و environment.local.example.ts. */
export interface AppEnvironment {
  production: boolean;
  /** Opt in only with an isolated Stripe test dataset. */
  stripeTestPayments?: boolean;
  /** Explicit local opt-in for Stripe Test Mode on the primary dataset. */
  stripePrimaryPayments?: boolean;

  /** روابط الموارد الـ 15 على MockAPI (موردان لكل عضو). لا تُكتب الروابط داخل الـ Services. */
  api: {
    users: string;
    categories: string;
    products: string;
    services: string;
    orders: string;
    rentals: string;
    bookings: string;
    events: string;
    reviews: string;
    comments: string;
    messages: string;
    notifications: string;
    packages: string;
    rfqs: string;
    deliveries: string;
  };

  /** إعدادات مشروع Firebase للواجهة (ليست سرية). */
  firebase: {
    apiKey: string;
    authDomain: string;
    projectId: string;
    storageBucket: string;
    messagingSenderId: string;
    appId: string;
  };

  /** Face++: المفتاح السري هنا يبقى في الملف المحلي فقط، ولا يُرفع إلى GitHub. */
  facepp: {
    key: string;
    secret: string;
    /** عبر proxy.conf.json لتجاوز CORS. */
    baseUrl: string;
    outerId: string;
  };

  cloudinary: {
    cloudName: string;
    /** Upload Preset من نوع Unsigned. */
    uploadPreset: string;
  };

  ollama: {
    url: string;
    textModel: string;
    visionModel: string;
    /** أقصى انتظار لرد النموذج بالمللي ثانية (اختياري؛ الافتراضي 90 ثانية، والرؤية 150). */
    timeoutMs?: number;
  };
}
