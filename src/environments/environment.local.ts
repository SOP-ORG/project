import { AppEnvironment } from './environment.model';

// =====================================================================
// قيم وهمية فقط. هذا الملف يُرفع إلى GitHub.
// القيم الحقيقية في environment.local.ts (غير مرفوع)، ويستبدل هذا الملف عند ng serve و ng build.
// انسخ environment.local.example.ts إلى environment.local.ts ثم ضع المفاتيح.
// =====================================================================

const MOCKAPI = 'https://REPLACE_ME.mockapi.io/api/v1';

export const environment: AppEnvironment = {
  production: false,
  api: {
    users: `https://6b182cc4130972d84bdd1670.mockapi.io/api/v1/users`,
    categories: `https://6b182cc4130972d84bdd1670.mockapi.io/api/v1/categories`,
    products: `https://6b182dde130972d84bdd17c8.mockapi.io/api/v1/products`,
    services: `https://6b182dde130972d84bdd17c8.mockapi.io/api/v1/services`,
    orders: `https://6b182e13130972d84bdd1843.mockapi.io/api/v1/orders`,
    rentals: `https://6b182e13130972d84bdd1843.mockapi.io/api/v1/rentals`,
    bookings: `https://6b182fda130972d84bdd1aeb.mockapi.io/api/v1/Bookings`,
    events: `https://6b182fda130972d84bdd1aeb.mockapi.io/api/v1/events`,
    reviews: `https://6b1836fe130972d84bdd24e2.mockapi.io/reviews`,
    comments: `https://6b1836fe130972d84bdd24e2.mockapi.io/comments`,
    messages: `https://6b183783130972d84bdd258d.mockapi.io/Messages`,
    notifications: `https://6b183783130972d84bdd258d.mockapi.io/Notifications`,
    packages: `https://6b1836b0130972d84bdd23f9.mockapi.io/api/v1/packages`,
    rfqs: `https://6b1836b0130972d84bdd23f9.mockapi.io/api/v1/rfqs`,
<<<<<<< HEAD
    deliveries: `https://6b1918d6024dcaf4a4c1d91e.mockapi.io/api/v1/deliveries`,
=======
>>>>>>> 897644ef0351ad98bffea5847b464d9686f39e0c
  },
  firebase: {
    // يجب ألا يكون فارغاً، وإلا يرفض Firebase التهيئة.
    apiKey: 'AIzaSyBBl3SMQwY5d48Fthopo9IyUEPBcOk3D7c',
    authDomain: 'smart-events-53f78.firebaseapp.com',
    projectId: 'smart-events-53f78',
    storageBucket: 'smart-events-53f78.firebasestorage.app',
    messagingSenderId: '203365096039',
    appId: '1:203365096039:web:c3867d55f6f05c97fe52c2',
  },
  facepp: {
    key: 'fQhbdRN-kEF7Ix5kIuqRCSuSXEmr4XQO',
    secret: 'wAJmP9zoW5ynPxSoOlgDoxHsC8Ffz8dj',
    baseUrl: '/facepp/facepp/v3',
    outerId: 'event-platform-users',
  },
  cloudinary: {
    cloudName: 'dhqlbbr3',
    uploadPreset: 'smart_events_unsigned',
  },
  ollama: {
    url: 'http://localhost:11434/api/chat',
    textModel: 'qwen2.5',
    visionModel: 'qwen2.5vl',
  },
};
