import { AppEnvironment } from './environment.model';

// =====================================================================
// قيم وهمية فقط. هذا الملف يُرفع إلى GitHub.
// القيم الحقيقية في environment.local.ts (غير مرفوع)، ويستبدل هذا الملف عند ng serve و ng build.
// انسخ environment.local.example.ts إلى environment.local.ts ثم ضع المفاتيح.
// =====================================================================

const MOCKAPI = 'https://REPLACE_ME.mockapi.io/api/v1';

export const environment: AppEnvironment = {
  production: false,
  stripeTestPayments: false,
  api: {
    users: `${MOCKAPI}/users`,
    categories: `${MOCKAPI}/categories`,
    products: `${MOCKAPI}/products`,
    services: `${MOCKAPI}/services`,
    orders: `${MOCKAPI}/orders`,
    rentals: `${MOCKAPI}/rentals`,
    bookings: `${MOCKAPI}/bookings`,
    events: `${MOCKAPI}/events`,
    reviews: `${MOCKAPI}/reviews`,
    comments: `${MOCKAPI}/comments`,
    messages: `${MOCKAPI}/messages`,
    notifications: `${MOCKAPI}/notifications`,
    packages: `${MOCKAPI}/packages`,
    rfqs: `${MOCKAPI}/rfqs`,
    deliveries: `${MOCKAPI}/deliveries`,
  },
  firebase: {
    // يجب ألا يكون فارغاً، وإلا يرفض Firebase التهيئة.
    apiKey: 'REPLACE_ME',
    authDomain: 'REPLACE_ME.firebaseapp.com',
    projectId: 'REPLACE_ME',
    storageBucket: 'REPLACE_ME.appspot.com',
    messagingSenderId: '0',
    appId: 'REPLACE_ME',
  },
  facepp: {
    key: 'REPLACE_ME',
    secret: 'REPLACE_ME',
    baseUrl: '/facepp/facepp/v3',
    outerId: 'event-platform-users',
  },
  cloudinary: {
    cloudName: 'REPLACE_ME',
    uploadPreset: 'REPLACE_ME',
  },
  ollama: {
    url: 'http://localhost:11434/api/chat',
    textModel: 'qwen2.5',
    visionModel: 'qwen2.5vl',
  },
};
